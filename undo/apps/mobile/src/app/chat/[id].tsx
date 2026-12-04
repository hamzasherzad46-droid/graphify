import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { REACTIONS, type ConversationSummaryDto, type MessageDto, type MessagesPageDto, type Reaction } from '@undo/shared';
import { ApiError, del, errorMessage, get, post, put } from '../../lib/api';
import { keys, setReaction, upsertMessage } from '../../lib/cache';
import { mediaUrl } from '../../lib/config';
import { useRealtime, useRealtimeEvent } from '../../lib/realtime';
import { useMe } from '../../lib/session';
import { uuidv4 } from '../../lib/uuid';
import { Button, IconButton, ListRow, Loading, Notice, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { ConfirmSheet, Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { goBack } from '../../features/navigation';
import { fonts, radii, spacing, typeScale, useColors } from '../../ui/theme';

const TYPING_SEND_INTERVAL = 2500;

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const me = useMe();
  const qc = useQueryClient();
  const focused = useIsFocused();
  const { sendTyping } = useRealtime();

  // Always refetch on open: a conversation created moments ago may not be in a cached list yet.
  const convos = useQuery({
    queryKey: keys.conversations,
    queryFn: () => get<ConversationSummaryDto[]>('/v1/conversations'),
    refetchOnMount: 'always',
  });
  const summary = convos.data?.find((x) => x.conversationId === id);

  const [ended, setEnded] = useState(false);
  const messages = useInfiniteQuery({
    queryKey: keys.messages(id),
    // Once the match has ended there is nothing left to fetch.
    enabled: !ended,
    queryFn: ({ pageParam }) =>
      get<MessagesPageDto>(`/v1/conversations/${id}/messages?limit=40${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.messages[0]?.id : undefined),
  });

  const [draft, setDraft] = useState('');
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [typingUntil, setTypingUntil] = useState(0);
  const [menu, setMenu] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirm, setConfirm] = useState<'unmatch' | 'block' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reactingTo, setReactingTo] = useState<MessageDto | null>(null);
  const lastTypingSent = useRef(0);
  const lastMarked = useRef('0');

  // Newest first, for an inverted list.
  const list = useMemo(
    () => (messages.data?.pages ?? []).flatMap((p) => [...p.messages].reverse()),
    [messages.data],
  );
  const otherLastRead = messages.data?.pages[0]?.otherLastReadMessageId ?? null;
  const newestReal = list.find((m) => !m.id.startsWith('pending-'));

  useRealtimeEvent((event) => {
    if (event.type === 'typing' && event.conversationId === id) setTypingUntil(Date.now() + 4000);
    if (event.type === 'message.created' && event.message.conversationId === id && event.message.senderId !== me.user.id) {
      setTypingUntil(0);
    }
    if (event.type === 'match.removed' && event.conversationId === id) setEnded(true);
  });

  useEffect(() => {
    if (typingUntil === 0) return;
    const t = setTimeout(() => setTypingUntil(0), Math.max(0, typingUntil - Date.now()));
    return () => clearTimeout(t);
  }, [typingUntil]);

  // Mark as read while the conversation is on screen.
  useEffect(() => {
    if (!focused || !newestReal || ended) return;
    if (BigInt(newestReal.id) <= BigInt(lastMarked.current)) return;
    lastMarked.current = newestReal.id;
    void post(`/v1/conversations/${id}/read`, { upToMessageId: newestReal.id })
      .then(() => qc.invalidateQueries({ queryKey: keys.conversations }))
      .catch(() => undefined);
  }, [focused, newestReal, id, qc, ended]);

  async function deliver(clientId: string, body: string) {
    setFailed((f) => {
      const n = new Set(f);
      n.delete(clientId);
      return n;
    });
    try {
      const saved = await post<MessageDto>(`/v1/conversations/${id}/messages`, { clientId, body });
      upsertMessage(qc, saved);
      void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch {
      setFailed((f) => new Set(f).add(clientId));
    }
  }

  function send() {
    const body = draft.trim();
    if (!body) return;
    const clientId = uuidv4();
    upsertMessage(qc, {
      id: `pending-${clientId}`,
      conversationId: id,
      senderId: me.user.id,
      clientId,
      body,
      hasLink: false,
      createdAt: new Date().toISOString(),
      reactions: [],
    });
    setDraft('');
    void deliver(clientId, body);
  }

  function onDraftChange(text: string) {
    setDraft(text);
    const now = Date.now();
    if (text && now - lastTypingSent.current > TYPING_SEND_INTERVAL) {
      lastTypingSent.current = now;
      sendTyping(id);
    }
  }

  async function react(message: MessageDto, emoji: Reaction | null) {
    setReactingTo(null);
    const previous = message.reactions.find((r) => r.userId === me.user.id)?.emoji ?? null;
    setReaction(qc, id, message.id, me.user.id, emoji);
    try {
      await put(`/v1/conversations/${id}/messages/${message.id}/reaction`, { emoji });
    } catch {
      setReaction(qc, id, message.id, me.user.id, previous);
    }
  }

  async function runAction(kind: 'unmatch' | 'block') {
    if (!summary) return;
    setBusy(true);
    setActionError(null);
    try {
      if (kind === 'unmatch') await del(`/v1/matches/${summary.matchId}`);
      else await post('/v1/blocks', { userId: summary.other.userId });
      await qc.invalidateQueries({ queryKey: keys.conversations });
      qc.removeQueries({ queryKey: keys.messages(id) });
      setConfirm(null);
      // Works when the chat was opened from a link too, where there is nothing to go back to.
      goBack('/chats');
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const other = summary?.other;
  const gone =
    ended ||
    (messages.error instanceof ApiError && messages.error.status === 404) ||
    (convos.isFetchedAfterMount && !convos.isFetching && !summary);
  const typing = typingUntil > Date.now();
  const lastMine = list.find((m) => m.senderId === me.user.id && !m.id.startsWith('pending-'));

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            }}
          >
            <IconButton icon="back" label="Back" tone="plain" onPress={() => goBack('/chats')} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={other ? `View ${other.displayName}'s profile` : 'View profile'}
              onPress={() => setProfileOpen(true)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
            >
              <Image
                source={other?.photos[0] ? { uri: mediaUrl(other.photos[0].thumbUrl) } : undefined}
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface }}
              />
              <View style={{ flex: 1 }}>
                <Text variant="title" numberOfLines={1}>
                  {other?.displayName ?? ' '}
                </Text>
                <Text variant="caption" muted>
                  {typing ? 'typing…' : other?.activeRecently ? 'Active today' : ' '}
                </Text>
              </View>
            </Pressable>
            <IconButton icon="more" label="Conversation options" tone="plain" onPress={() => setMenu(true)} />
          </View>

          {gone ? (
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <Notice>This conversation has ended. It is no longer available to either of you.</Notice>
              <Button label="Back to chats" onPress={() => router.replace('/chats')} />
            </View>
          ) : convos.error && !summary ? (
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <Notice tone="danger">{errorMessage(convos.error)}</Notice>
              <Button label="Try again" kind="secondary" onPress={() => void convos.refetch()} />
            </View>
          ) : messages.isLoading || !summary ? (
            <Loading />
          ) : messages.error ? (
            <View style={{ padding: spacing.xl }}>
              <Notice tone="danger">{errorMessage(messages.error)}</Notice>
            </View>
          ) : (
            <FlatList
              inverted
              data={list}
              keyExtractor={(m) => m.clientId + (m.senderId ?? '')}
              onEndReached={() => {
                if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
              }}
              onEndReachedThreshold={0.3}
              contentContainerStyle={{ padding: spacing.md, gap: spacing.xs }}
              ListEmptyComponent={
                <View style={{ padding: spacing.xl, alignItems: 'center', gap: spacing.sm }}>
                  <Text variant="displayS" style={{ textAlign: 'center' }}>
                    You matched with {other?.displayName ?? 'someone new'}
                  </Text>
                  <Text muted style={{ textAlign: 'center' }}>
                    {other?.interests.length ? 'Ask about something on their profile.' : 'Say hello.'} Keep personal details private until
                    you trust someone, and meet in public places.
                  </Text>
                </View>
              }
              ListHeaderComponent={
                typing ? (
                  <Text variant="caption" muted style={{ paddingVertical: spacing.xs }}>
                    {other?.displayName} is typing…
                  </Text>
                ) : undefined
              }
              renderItem={({ item }) => (
                <Bubble
                  message={item}
                  mine={item.senderId === me.user.id}
                  myId={me.user.id}
                  failed={failed.has(item.clientId)}
                  read={item.id === lastMine?.id && otherLastRead !== null && BigInt(otherLastRead) >= BigInt(item.id)}
                  onRetry={() => deliver(item.clientId, item.body)}
                  onLongPress={() => (item.id.startsWith('pending-') ? undefined : setReactingTo(item))}
                />
              )}
            />
          )}

          {!gone && summary ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-end',
                gap: spacing.sm,
                padding: spacing.sm,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              <TextInput
                value={draft}
                onChangeText={onDraftChange}
                placeholder="Message"
                placeholderTextColor={c.textSecondary}
                accessibilityLabel="Message"
                multiline
                maxLength={2000}
                testID="composer"
                onKeyPress={(e) => {
                  // Enter sends on web; Shift+Enter adds a new line.
                  const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                    (e as unknown as { preventDefault: () => void }).preventDefault();
                    send();
                  }
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  maxHeight: 140,
                  borderRadius: radii.input,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: c.border,
                  paddingHorizontal: spacing.md,
                  paddingTop: 11,
                  paddingBottom: 11,
                  color: c.text,
                  fontFamily: fonts.text,
                  fontSize: typeScale.body,
                }}
              />
              <IconButton icon="send" label="Send" tone="primary" onPress={send} />
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      <Sheet visible={menu} onClose={() => setMenu(false)} title={other?.displayName}>
        <ListRow icon="user" label="View profile" onPress={() => { setMenu(false); setProfileOpen(true); }} />
        <ListRow icon="close" label="Unmatch" detail="Ends the conversation for both of you" onPress={() => { setMenu(false); setConfirm('unmatch'); }} />
        <ListRow icon="shield" label="Block" detail="They won’t be told, and you won’t see each other again" onPress={() => { setMenu(false); setConfirm('block'); }} />
        <ListRow
          icon="flag"
          label="Report"
          danger
          detail="Tell our safety team what happened"
          onPress={() => {
            setMenu(false);
            if (other) router.push({ pathname: '/report', params: { userId: other.userId, name: other.displayName, context: 'conversation' } });
          }}
        />
      </Sheet>

      <Sheet visible={profileOpen} onClose={() => setProfileOpen(false)}>
        {other ? <PersonCard person={other} /> : null}
      </Sheet>

      <ConfirmSheet
        visible={confirm !== null}
        title={confirm === 'block' ? `Block ${other?.displayName ?? ''}?` : `Unmatch ${other?.displayName ?? ''}?`}
        message={
          (actionError ? `${actionError}\n\n` : '') +
          (confirm === 'block'
            ? 'The conversation ends for both of you and neither of you will see the other again. They are not told that you blocked them. You can unblock from Settings.'
            : 'The conversation and its messages will be removed for both of you, and you won’t be shown to each other again.')
        }
        confirmLabel={confirm === 'block' ? 'Block' : 'Unmatch'}
        danger
        busy={busy}
        onCancel={() => {
          setConfirm(null);
          setActionError(null);
        }}
        onConfirm={() => confirm && runAction(confirm)}
      />

      <Sheet visible={reactingTo !== null} onClose={() => setReactingTo(null)} title="React">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.md }}>
          {REACTIONS.map((emoji) => {
            const selected = reactingTo?.reactions.some((r) => r.userId === me.user.id && r.emoji === emoji);
            return (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                accessibilityLabel={`React with ${emoji}`}
                accessibilityState={{ selected: !!selected }}
                onPress={() => reactingTo && react(reactingTo, selected ? null : emoji)}
                style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? c.primary : c.surface }}
              >
                <Text style={{ fontSize: 24, lineHeight: 30 }}>{emoji}</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

function Bubble({
  message,
  mine,
  myId,
  failed,
  read,
  onRetry,
  onLongPress,
}: {
  message: MessageDto;
  mine: boolean;
  myId: string;
  failed: boolean;
  read: boolean;
  onRetry: () => void;
  onLongPress: () => void;
}) {
  const c = useColors();
  const pending = message.id.startsWith('pending-');
  const counts = new Map<string, number>();
  for (const r of message.reactions) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginVertical: 2 }}>
      <Pressable
        onLongPress={onLongPress}
        onPress={failed ? onRetry : undefined}
        delayLongPress={300}
        accessibilityRole={failed ? 'button' : 'text'}
        accessibilityLabel={`${mine ? 'You' : 'Them'}: ${message.body}. ${time}.${failed ? ' Not sent, tap to retry.' : ''}`}
        accessibilityHint="Long press to react"
        style={{
          maxWidth: '82%',
          backgroundColor: mine ? c.primary : c.surface,
          borderRadius: 20,
          borderBottomRightRadius: mine ? 6 : 20,
          borderBottomLeftRadius: mine ? 20 : 6,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderWidth: mine ? 0 : 1,
          borderColor: c.border,
          opacity: pending && !failed ? 0.7 : 1,
        }}
      >
        <Text color={mine ? c.onPrimary : c.text} selectable>
          {message.body}
        </Text>
      </Pressable>
      {message.hasLink && !mine ? (
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', marginTop: 2 }}>
          <Icon name="shield" size={14} color={c.warning} />
          <Text variant="caption" color={c.warning}>
            Contains a link. Be careful with links from people you haven’t met.
          </Text>
        </View>
      ) : null}
      {counts.size ? (
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>
          {[...counts].map(([emoji, n]) => (
            <View
              key={emoji}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: radii.pill,
                backgroundColor: message.reactions.some((r) => r.emoji === emoji && r.userId === myId) ? c.primary : c.surface,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text variant="caption">{n > 1 ? `${emoji} ${n}` : emoji}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {failed ? (
        <Text variant="caption" color={c.danger}>
          Not sent · Tap to retry
        </Text>
      ) : pending ? (
        <Text variant="caption" muted>
          Sending…
        </Text>
      ) : read ? (
        <Text variant="caption" muted>
          Read
        </Text>
      ) : null}
    </View>
  );
}
