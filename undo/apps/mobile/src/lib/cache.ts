import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type {
  CompanionMessageDto,
  CompanionMessagesPageDto,
  GroupMessageDto,
  GroupMessagesPageDto,
  MessageDto,
  MessagesPageDto,
  PlanDto,
  Reaction,
  SparkDto,
} from '@undo/shared';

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
  companion: ['companion'] as const,
  companionMessages: ['companion-messages'] as const,
  companionMemories: ['companion-memories'] as const,
  premium: ['premium'] as const,
  likes: ['likes'] as const,
  /** Spark in one conversation: the question, the answers and the chemistry bar. */
  spark: (conversationId: string) => ['spark', conversationId] as const,
  coach: ['coach'] as const,
  /** Meeting in person. */
  intros: ['intros'] as const,
  blindDate: ['blind-date'] as const,
  rightNow: ['right-now'] as const,
  safety: ['safety'] as const,
  /** The blind date or Right Now meet in one conversation. */
  meetup: (conversationId: string) => ['meetup', conversationId] as const,
  events: (scope: string) => ['irl-events', scope] as const,
  whosGoing: (eventId: string) => ['irl-going', eventId] as const,
  groupPlans: ['group-plans'] as const,
  groupPlan: (planId: string) => ['group-plan', planId] as const,
  groupMessages: (planId: string) => ['group-messages', planId] as const,
};

type GroupPages = InfiniteData<GroupMessagesPageDto, string | undefined>;

/** Adds a group chat message (from a send or a live update) unless it's already there. */
export function addGroupMessage(qc: QueryClient, message: GroupMessageDto): void {
  qc.setQueryData<GroupPages>(keys.groupMessages(message.planId), (data) => {
    if (!data || !data.pages[0]) return data;
    if (data.pages.some((p) => p.messages.some((m) => m.id === message.id))) return data;
    const [first, ...rest] = data.pages;
    const messages = [...first!.messages, message].sort((a, b) => Number(a.id) - Number(b.id));
    return { ...data, pages: [{ ...first!, messages }, ...rest] };
  });
}

/**
 * Spark is paused while Voice First applies, which a message can end. Refreshes it then (and only
 * then, so ordinary messages don't each fetch Spark again).
 */
export function refreshPausedSpark(qc: QueryClient, conversationId: string): void {
  const spark = qc.getQueryData<SparkDto>(keys.spark(conversationId));
  if (spark?.lock) void qc.invalidateQueries({ queryKey: keys.spark(conversationId) });
}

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

type CompanionPages = InfiniteData<CompanionMessagesPageDto, string | undefined>;

/** Messages the app is still sending have ids like "local-<clientId>" and sort last. */
function companionOrder(a: CompanionMessageDto, b: CompanionMessageDto): number {
  const la = a.id.startsWith('local-');
  const lb = b.id.startsWith('local-');
  if (la !== lb) return la ? 1 : -1;
  const t = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (t) return t;
  // A message and the reply started for it share a timestamp.
  return a.role === b.role ? 0 : a.role === 'user' ? -1 : 1;
}

/**
 * Adds or replaces AI Best Friend messages. With `keepSettled`, a finished reply already in the
 * cache isn't put back to "writing" by an older copy (a send's response arriving after the reply).
 */
export function upsertCompanionMessages(qc: QueryClient, messages: CompanionMessageDto[], opts: { keepSettled?: boolean } = {}): void {
  qc.setQueryData<CompanionPages>(keys.companionMessages, (data) => {
    if (!data || !data.pages[0]) return data;
    const pages = data.pages.map((p) => ({ ...p, messages: [...p.messages] }));
    for (const message of messages) {
      let found = false;
      for (const page of pages) {
        const i = page.messages.findIndex((m) => m.id === message.id);
        if (i < 0) continue;
        found = true;
        if (!(opts.keepSettled && message.status === 'pending' && page.messages[i]!.status !== 'pending')) page.messages[i] = message;
        break;
      }
      if (!found) pages[0]!.messages.push(message);
    }
    pages[0]!.messages.sort(companionOrder);
    return { ...data, pages };
  });
}

/** Whether a message is in the cache (a live reply for one that isn't means the cache is behind). */
export function hasCompanionMessage(qc: QueryClient, id: string): boolean {
  const data = qc.getQueryData<CompanionPages>(keys.companionMessages);
  return !!data?.pages.some((p) => p.messages.some((m) => m.id === id));
}

export function removeCompanionMessage(qc: QueryClient, id: string): void {
  qc.setQueryData<CompanionPages>(keys.companionMessages, (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, messages: p.messages.filter((m) => m.id !== id) })) } : data,
  );
}
