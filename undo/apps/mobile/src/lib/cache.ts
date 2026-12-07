import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { MessageDto, MessagesPageDto, PlanDto, Reaction } from '@undo/shared';

export const keys = {
  conversations: ['conversations'] as const,
  messages: (conversationId: string) => ['messages', conversationId] as const,
  discovery: (mode: string) => ['discovery', mode] as const,
  blocks: ['blocks'] as const,
  connections: ['connections'] as const,
  mutuals: ['mutuals'] as const,
  plans: ['plans'] as const,
  plan: (planId: string) => ['plan', planId] as const,
  /** The plan shown at the top of a chat: one being planned, or confirmed and still to come. */
  chatPlan: (conversationId: string) => ['chat-plan', conversationId] as const,
  notificationSettings: ['notification-settings'] as const,
};

/** Puts a plan the server sent (in a response or a live update) everywhere it's shown. */
export function applyPlan(qc: QueryClient, plan: PlanDto): void {
  qc.setQueryData(keys.plan(plan.id), plan);
  const current = plan.status === 'planning' || plan.status === 'confirmed';
  qc.setQueryData<{ plan: PlanDto | null }>(keys.chatPlan(plan.conversationId), (old) =>
    current ? { plan } : old?.plan && old.plan.id !== plan.id ? old : { plan: null },
  );
  void qc.invalidateQueries({ queryKey: keys.plans });
}

type Pages = InfiniteData<MessagesPageDto, string | undefined>;

/** Adds or replaces a message (matched by id, or by clientId for an optimistic copy). */
export function upsertMessage(qc: QueryClient, message: MessageDto): void {
  qc.setQueryData<Pages>(keys.messages(message.conversationId), (data) => {
    if (!data) return data;
    const pages = data.pages.map((p) => ({ ...p, messages: [...p.messages] }));
    for (const page of pages) {
      const i = page.messages.findIndex(
        (m) => m.id === message.id || (m.clientId === message.clientId && m.senderId === message.senderId),
      );
      if (i >= 0) {
        page.messages[i] = message;
        return { ...data, pages };
      }
    }
    const newest = pages[0];
    if (!newest) return data;
    newest.messages.push(message);
    newest.messages.sort((a, b) => sortKey(a) - sortKey(b));
    return { ...data, pages };
  });
}

/** Replaces a message already in the cache (a photo that was approved or removed). */
export function replaceMessage(qc: QueryClient, message: MessageDto): void {
  qc.setQueryData<Pages>(keys.messages(message.conversationId), (data) =>
    data
      ? { ...data, pages: data.pages.map((p) => ({ ...p, messages: p.messages.map((m) => (m.id === message.id ? message : m)) })) }
      : data,
  );
}

/** Pending messages have ids like "pending-<clientId>" and sort after every real message. */
function sortKey(m: MessageDto): number {
  return m.id.startsWith('pending-') ? Number.MAX_SAFE_INTEGER : Number(m.id);
}

export function removeMessage(qc: QueryClient, conversationId: string, id: string): void {
  qc.setQueryData<Pages>(keys.messages(conversationId), (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, messages: p.messages.filter((m) => m.id !== id) })) } : data,
  );
}

export function setReaction(
  qc: QueryClient,
  conversationId: string,
  messageId: string,
  userId: string,
  emoji: Reaction | null,
): void {
  qc.setQueryData<Pages>(keys.messages(conversationId), (data) => {
    if (!data) return data;
    return {
      ...data,
      pages: data.pages.map((p) => ({
        ...p,
        messages: p.messages.map((m) => {
          if (m.id !== messageId) return m;
          const others = m.reactions.filter((r) => r.userId !== userId);
          return { ...m, reactions: emoji ? [...others, { userId, emoji }] : others };
        }),
      })),
    };
  });
}

export function setOtherLastRead(qc: QueryClient, conversationId: string, upTo: string): void {
  qc.setQueryData<Pages>(keys.messages(conversationId), (data) => {
    if (!data || !data.pages[0]) return data;
    const [first, ...rest] = data.pages;
    return { ...data, pages: [{ ...first, otherLastReadMessageId: upTo }, ...rest] };
  });
}
