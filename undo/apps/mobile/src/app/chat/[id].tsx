import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { REACTIONS, VOICE_FIRST_MIN_MS, type ConversationSummaryDto, type MessageDto, type MessagesPageDto, type PlanDto, type Reaction } from '@undo/shared';
import { ApiError, del, errorMessage, get, post, put } from '../../lib/api';
import { applyPlan, keys, removeMessage, setReaction, upsertMessage } from '../../lib/cache';
import { mediaUrl } from '../../lib/config';
import { useRealtime, useRealtimeEvent } from '../../lib/realtime';
import { useMe, useSession } from '../../lib/session';
import { uuidv4 } from '../../lib/uuid';
import { Button, Chip, Field, IconButton, ListRow, Loading, Notice, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { ConfirmSheet, Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { goBack } from '../../features/navigation';
import { useVoiceRecorder } from '../../features/voice/recorder';
import { VoicePlayer } from '../../features/voice/VoicePlayer';
import { clock, MIN_VOICE_MS, RecorderError, spokenLength } from '../../features/voice/shared';
import { chosenIdea, formatWhen } from '../../features/planner/format';
import { SparkBar } from '../../features/spark/SparkBar';
import { MeetupBanner } from '../../features/meet/MeetupBanner';
import { Avatar } from '../../features/meet/Avatar';
import { fonts, radii, spacing, typeScale, useColors } from '../../ui/theme';

const TYPING_SEND_INTERVAL = 2500;

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const me = useMe();
  const qc = useQueryClient();
  const focused = useIsFocused();
  const { sendTyping } = useRealtime();
  const { capabilities } = useSession();
  const recorder = useVoiceRecorder();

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

  const planner = !!capabilities?.features.planner;
  const planQuery = useQuery({
    queryKey: keys.chatPlan(id),
    queryFn: () => get<{ plan: PlanDto | null }>(`/v1/conversations/${id}/plan`),
    enabled: planner && !ended,
  });
  const plan = planQuery.data?.plan ?? null;
  const [planSheet, setPlanSheet] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planError, setPlanError] = useState<string | null>(null);
  const [startingPlan, setStartingPlan] = useState(false);

  const [draft, setDraft] = useState('');
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [typingUntil, setTypingUntil] = useState(0);
  const [menu, setMenu] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirm, setConfirm] = useState<'unmatch' | 'block' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reactingTo, setReactingTo] = useState<MessageDto | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [viewing, setViewing] = useState<MessageDto | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  // Photos and recordings being sent, kept so a failed upload can be retried.
  const uploads = useRef(new Map<string, { form: FormData; path: 'images' | 'voice' }>());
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
    } catch (err) {
      if (err instanceof ApiError && err.code === 'voice_first') {
        // They turned on Voice First since this chat was loaded: give the words back, and switch
        // to the voice-note composer.
        removeMessage(qc, id, `pending-${clientId}`);
        setDraft((d) => d || body);
        setPhotoNotice(err.message);
        void qc.invalidateQueries({ queryKey: keys.messages(id) });
        return;
      }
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
      kind: 'text',
      body,
      hasLink: false,
      createdAt: new Date().toISOString(),
      reactions: [],
      image: null,
      voice: null,
    });
    setDraft('');
    setPhotoNotice(null);
    void deliver(clientId, body);
  }

  async function deliverMedia(clientId: string) {
    const upload = uploads.current.get(clientId);
    if (!upload) return;
    setFailed((f) => {
      const n = new Set(f);
      n.delete(clientId);
      return n;
    });
    try {
      const saved = await post<MessageDto>(`/v1/conversations/${id}/${upload.path}?clientId=${clientId}`, upload.form);
      uploads.current.delete(clientId);
      upsertMessage(qc, saved);
      void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch (err) {
      const permanent = err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
      if (permanent) {
        // Sending it again would not help (unreadable, too short, or not allowed): take it back out.
        uploads.current.delete(clientId);
        removeMessage(qc, id, `pending-${clientId}`);
        setPhotoNotice(errorMessage(err));
        // Their voice setting may have changed since the chat was loaded.
        if (['voice_off', 'voice_after_reply', 'photos_after_reply'].includes(err.code)) {
          void qc.invalidateQueries({ queryKey: keys.messages(id) });
        }
      } else {
        setFailed((f) => new Set(f).add(clientId));
      }
    }
  }

  async function pickPhoto() {
    setPhotoNotice(null);
    // The server has the final say; this saves picking a photo that cannot be sent yet.
    const theyWrote = list.some((m) => m.senderId === other?.userId) || messages.hasNextPage;
    if (!theyWrote) {
      setPhotoNotice(`You can send photos once ${other?.displayName ?? 'they'} has replied to you.`);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
      form.append('photo', blob, asset.fileName ?? 'photo.jpg');
    } else {
      form.append('photo', { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' } as unknown as Blob);
    }
    const clientId = uuidv4();
    uploads.current.set(clientId, { form, path: 'images' });
    upsertMessage(qc, {
      id: `pending-${clientId}`,
      conversationId: id,
      senderId: me.user.id,
      clientId,
      kind: 'image',
      body: '',
      hasLink: false,
      createdAt: new Date().toISOString(),
      reactions: [],
      image: { status: 'pending', url: asset.uri, previewUrl: null, width: asset.width || 4, height: asset.height || 5, rejectionReason: null },
      voice: null,
    });
    void deliverMedia(clientId);
  }

  const otherAcceptsVoice = messages.data?.pages[0]?.otherAcceptsVoice ?? true;
  // Voice First: until they write back, the only thing that can be sent to them is a voice note
  // of 5 to 60 seconds. Their reply arriving here unlocks the rest straight away.
  const otherId = summary?.other.userId;
  const voiceFirst =
    !!messages.data?.pages[0]?.voiceFirst && !list.some((m) => m.senderId === otherId) && !!capabilities?.features.voiceMessages;

  async function startVoice() {
    setPhotoNotice(null);
    // The server has the final say; this saves recording something that cannot be sent.
    const theyWrote = list.some((m) => m.senderId === other?.userId) || messages.hasNextPage;
    if (!theyWrote && !voiceFirst) {
      setPhotoNotice(`You can send voice messages once ${other?.displayName ?? 'they'} has replied to you.`);
      return;
    }
    if (!otherAcceptsVoice) {
      setPhotoNotice(`${other?.displayName ?? 'They'} has turned off voice messages.`);
      return;
    }
    try {
      await recorder.start();
    } catch (err) {
      setPhotoNotice(err instanceof RecorderError ? err.message : 'The microphone couldn’t be started.');
    }
  }

  async function sendVoice() {
    const clip = await recorder.finish();
    if (!clip) return;
    if (clip.durationMs < MIN_VOICE_MS) {
      setPhotoNotice('That was too short to send.');
      return;
    }
    if (voiceFirst && clip.durationMs < VOICE_FIRST_MIN_MS) {
      setPhotoNotice(`${other?.displayName ?? 'They'} uses Voice First, so your voice note needs to be at least 5 seconds long. Try a slightly longer one.`);
      return;
    }
    const clientId = uuidv4();
    uploads.current.set(clientId, { form: clip.form, path: 'voice' });
    upsertMessage(qc, {
      id: `pending-${clientId}`,
      conversationId: id,
      senderId: me.user.id,
      clientId,
      kind: 'voice',
      body: '',
      hasLink: false,
      createdAt: new Date().toISOString(),
      reactions: [],
      image: null,
      voice: { url: clip.uri, durationMs: clip.durationMs, peaks: clip.peaks },
    });
    void deliverMedia(clientId);
  }

  function openPhoto(message: MessageDto) {
    if (!message.image) return;
    const mine = message.senderId === me.user.id;
    if (!mine && message.image.status !== 'approved') return;
    if (mine && !message.image.url) return;
    setRevealed((r) => new Set(r).add(message.id));
    setViewing(message);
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

  function openPlan(planId: string) {
    router.push({ pathname: '/plan/[id]', params: { id: planId } });
  }

  async function startPlan() {
    setStartingPlan(true);
    setPlanError(null);
    try {
      const created = await post<PlanDto>(`/v1/conversations/${id}/plans`, { title: planTitle.trim() });
      applyPlan(qc, created);
      setPlanSheet(false);
      setPlanTitle('');
      openPlan(created.id);
    } catch (err) {
      setPlanError(errorMessage(err));
      // They may have started one at the same moment: show it.
      if (err instanceof ApiError && err.status === 409) void planQuery.refetch();
    } finally {
      setStartingPlan(false);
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
              <Avatar uri={other?.photos[0]?.thumbUrl} size={40} hidden={!!other?.photosHidden} />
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

          {!gone && summary && summary.origin !== 'swipe' ? <MeetupBanner conversationId={id} otherName={summary.other.displayName} /> : null}
          {!gone && summary && plan ? <PlanBanner plan={plan} onPress={() => openPlan(plan.id)} /> : null}
          {!gone && summary && capabilities?.features.spark ? <SparkBar conversationId={id} name={summary.other.displayName} /> : null}

          {gone ? (
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <Notice>This conversation has ended. It is no longer available to either of you.</Notice>
              <Button label="Back to matches" onPress={() => router.replace('/chats')} />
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
                    {voiceFirst
                      ? `${other?.displayName ?? 'They'} uses Voice First: say hi with a voice note.`
                      : other?.interests.length
                        ? 'Ask about something on their profile.'
                        : 'Say hello.'}{' '}
                    Keep personal details private until you trust someone, and meet in public places.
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
                  revealed={revealed.has(item.id)}
                  onOpen={() => openPhoto(item)}
                  onRetry={() => (item.kind === 'text' ? deliver(item.clientId, item.body) : deliverMedia(item.clientId))}
                  onLongPress={() => (item.id.startsWith('pending-') ? undefined : setReactingTo(item))}
                />
              )}
            />
          )}

          {!gone && summary && photoNotice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Dismiss"
              onPress={() => setPhotoNotice(null)}
              style={{ paddingHorizontal: spacing.sm }}
              testID="photo-notice"
            >
              <Notice>{photoNotice}</Notice>
            </Pressable>
          ) : null}

          {!gone && summary && recorder.state !== 'idle' ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                padding: spacing.sm,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              <IconButton icon="trash" label="Delete recording" tone="plain" onPress={recorder.cancel} testID="voice-cancel" />
              <View
                accessibilityLiveRegion="polite"
                style={{
                  flex: 1,
                  minHeight: 44,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  paddingHorizontal: spacing.md,
                  borderRadius: radii.input,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: c.danger,
                    transform: [{ scale: recorder.state === 'recording' ? 1 + recorder.level : 1 }],
                  }}
                />
                <Text style={{ fontVariant: ['tabular-nums'] }} testID="voice-timer">
                  {clock(Math.floor(recorder.elapsedMs / 1000) * 1000)}
                </Text>
                <Text variant="secondary" muted style={{ flex: 1 }} numberOfLines={1}>
                  {recorder.state === 'ready'
                    ? 'Limit reached'
                    : voiceFirst && recorder.elapsedMs < VOICE_FIRST_MIN_MS
                      ? 'Recording… at least 0:05'
                      : 'Recording… up to 1:00'}
                </Text>
              </View>
              <IconButton icon="send" label="Send voice message" tone="primary" onPress={() => void sendVoice()} testID="voice-send" />
            </View>
          ) : !gone && summary && voiceFirst ? (
            <View
              style={{ gap: spacing.sm, padding: spacing.sm, borderTopWidth: 1, borderTopColor: c.border }}
              testID="voice-first-composer"
            >
              <Text variant="secondary" muted>
                {other?.displayName ?? 'They'} uses Voice First. Say hi with a voice note of 5 to 60 seconds. Text, photos and plans
                unlock when {other?.displayName ?? 'they'} replies.
              </Text>
              <Button label="Record a voice note" icon="mic" onPress={() => void startVoice()} testID="record-voice" />
            </View>
          ) : !gone && summary ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-end',
                gap: spacing.xs,
                padding: spacing.sm,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              {/* A blind date stays blind: no photos until you've both revealed after the date. */}
              {other?.photosHidden ? null : (
                <IconButton icon="image" label="Send a photo" tone="plain" onPress={() => void pickPhoto()} testID="send-photo" />
              )}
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
              {!draft.trim() && capabilities?.features.voiceMessages ? (
                <IconButton icon="mic" label="Record a voice message" tone="primary" onPress={() => void startVoice()} testID="record-voice" />
              ) : (
                <IconButton icon="send" label="Send" tone="primary" onPress={send} />
              )}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      <Sheet visible={menu} onClose={() => setMenu(false)} title={other?.displayName}>
        <ListRow icon="user" label="View profile" onPress={() => { setMenu(false); setProfileOpen(true); }} />
        {planner && !gone && (plan || !voiceFirst) ? (
          plan ? (
            <ListRow icon="calendar" label="Open your plan" detail={plan.title} onPress={() => { setMenu(false); openPlan(plan.id); }} />
          ) : (
            <ListRow
              icon="calendar"
              label="Plan something"
              detail="Suggest what, where and when, and decide together"
              onPress={() => { setMenu(false); setPlanError(null); setPlanSheet(true); }}
            />
          )
        ) : null}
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

      <Sheet visible={planSheet} onClose={() => setPlanSheet(false)} title={`Plan something with ${other?.displayName ?? 'them'}`}>
        <Text muted style={{ marginBottom: spacing.md }}>
          Give the plan a name. Next, either of you can suggest ideas and vote on them.
        </Text>
        <Field
          label="Name"
          value={planTitle}
          onChangeText={setPlanTitle}
          placeholder="This weekend"
          maxLength={80}
          error={planError ?? undefined}
          testID="plan-title"
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.lg }}>
          {['This weekend', 'First date', 'Coffee', 'Dinner', 'Something outdoors'].map((s) => (
            <Chip key={s} label={s} selected={planTitle === s} onPress={() => setPlanTitle(s)} />
          ))}
        </View>
        <Button label="Start planning" onPress={() => void startPlan()} loading={startingPlan} disabled={!planTitle.trim()} testID="start-plan" />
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

      <PhotoViewer
        message={viewing}
        mine={viewing?.senderId === me.user.id}
        onClose={() => setViewing(null)}
        onReport={() => {
          setViewing(null);
          if (other) router.push({ pathname: '/report', params: { userId: other.userId, name: other.displayName, context: 'conversation' } });
        }}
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
                aria-selected={!!selected}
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

/** The plan at the top of the chat: what's being decided, or what's been agreed. */
function PlanBanner({ plan, onPress }: { plan: PlanDto; onPress: () => void }) {
  const c = useColors();
  const chosen = chosenIdea(plan);
  const confirmed = plan.status === 'confirmed' && chosen;
  const waiting = plan.ideas.filter((i) => !i.myVote && new Date(i.startsAt).getTime() > Date.now()).length;
  const line = confirmed
    ? [formatWhen(chosen.startsAt), chosen.place].filter(Boolean).join(' · ')
    : plan.ideas.length === 0
      ? 'No ideas yet. Suggest one.'
      : waiting
        ? `${waiting} ${waiting === 1 ? 'idea needs' : 'ideas need'} your vote`
        : `${plan.ideas.length} ${plan.ideas.length === 1 ? 'idea' : 'ideas'} · waiting to confirm`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${confirmed ? `Plan confirmed: ${chosen.title}` : `Planning: ${plan.title}`}. ${line}`}
      onPress={onPress}
      testID="plan-banner"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        backgroundColor: confirmed ? c.primary : c.surface,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icon name="calendar" size={20} color={confirmed ? c.onPrimary : c.primaryText} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color={confirmed ? c.onPrimary : c.textSecondary} numberOfLines={1}>
          {confirmed ? 'It’s a plan' : `Planning: ${plan.title}`}
        </Text>
        <Text variant="secondary" color={confirmed ? c.onPrimary : c.text} numberOfLines={1}>
          {confirmed ? `${chosen.title} · ${line}` : line}
        </Text>
      </View>
      <View style={{ transform: [{ rotate: '180deg' }] }}>
        <Icon name="back" size={16} color={confirmed ? c.onPrimary : c.textSecondary} />
      </View>
    </Pressable>
  );
}

function Bubble({
  message,
  mine,
  myId,
  failed,
  read,
  revealed,
  onOpen,
  onRetry,
  onLongPress,
}: {
  message: MessageDto;
  mine: boolean;
  myId: string;
  failed: boolean;
  read: boolean;
  revealed: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onLongPress: () => void;
}) {
  const c = useColors();
  const pending = message.id.startsWith('pending-');
  const counts = new Map<string, number>();
  for (const r of message.reactions) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const photo = message.kind === 'image' ? message.image : null;
  const voice = message.kind === 'voice' ? message.voice : null;
  const content = photo
    ? photoDescription(photo, mine, pending)
    : voice
      ? `voice message, ${spokenLength(voice.durationMs)}${pending ? ', sending' : ''}`
      : message.body;

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginVertical: 2 }}>
      <Pressable
        onLongPress={onLongPress}
        onPress={failed ? onRetry : photo ? onOpen : undefined}
        delayLongPress={300}
        // A voice message's play button must stay reachable by screen readers.
        accessible={voice && !failed ? false : undefined}
        accessibilityRole={failed || photo ? 'button' : 'text'}
        accessibilityLabel={`${mine ? 'You' : 'Them'}: ${content}. ${time}.${failed ? ' Not sent, tap to retry.' : ''}`}
        accessibilityHint="Long press to react"
        testID={photo ? 'photo-bubble' : voice ? 'voice-bubble' : undefined}
        style={{
          maxWidth: '82%',
          backgroundColor: mine ? c.primary : c.surface,
          borderRadius: 20,
          borderBottomRightRadius: mine ? 6 : 20,
          borderBottomLeftRadius: mine ? 20 : 6,
          paddingHorizontal: photo ? 4 : voice ? spacing.sm : spacing.md,
          paddingVertical: photo ? 4 : voice ? spacing.xs : spacing.sm,
          borderWidth: mine ? 0 : 1,
          borderColor: c.border,
          opacity: pending && !failed ? 0.7 : 1,
        }}
      >
        {photo ? (
          <PhotoContent photo={photo} mine={mine} revealed={revealed} />
        ) : voice ? (
          <VoicePlayer url={voice.url} durationMs={voice.durationMs} peaks={voice.peaks} onPrimary={mine} testID="voice-play" />
        ) : (
          <Text color={mine ? c.onPrimary : c.text} selectable>
            {message.body}
          </Text>
        )}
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
      ) : photo && mine && photo.status === 'pending' ? (
        <Text variant="caption" muted>
          Being checked before it’s delivered
        </Text>
      ) : read ? (
        <Text variant="caption" muted>
          Read
        </Text>
      ) : null}
    </View>
  );
}

type Photo = NonNullable<MessageDto['image']>;

function photoDescription(photo: Photo, mine: boolean, sending: boolean): string {
  if (sending) return 'photo, sending';
  if (photo.status === 'rejected') return mine ? `photo not delivered. ${photo.rejectionReason ?? ''}` : 'photo removed';
  if (photo.status === 'pending') return mine ? 'photo, being checked before it’s delivered' : 'a photo, being checked';
  return mine ? 'photo' : 'photo, tap to view';
}

/** Width and height for a photo in a bubble: at most 220 wide, and not absurdly tall or wide. */
function photoBox(photo: Photo): { width: number; height: number } {
  const ratio = Math.min(1.6, Math.max(0.6, photo.width / photo.height));
  const width = ratio >= 1 ? 220 : Math.round(200 * Math.max(ratio, 0.8));
  return { width, height: Math.round(width / ratio) };
}

function PhotoContent({ photo, mine, revealed }: { photo: Photo; mine: boolean; revealed: boolean }) {
  const c = useColors();
  const box = photoBox(photo);
  const fg = mine ? c.onPrimary : c.text;

  if (photo.status === 'rejected' || (!mine && photo.status === 'pending')) {
    const title = photo.status === 'pending' ? 'Photo on its way' : mine ? 'Photo not delivered' : 'Photo removed';
    const detail =
      photo.status === 'pending'
        ? 'Our team checks photos before they’re delivered.'
        : mine
          ? (photo.rejectionReason ?? 'It broke our rules.')
          : 'It broke our rules, so it wasn’t delivered.';
    return (
      <View style={{ width: 200, padding: spacing.sm, gap: 4, flexDirection: 'row', alignItems: 'flex-start' }}>
        <Icon name="image" size={20} color={fg} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="secondary" color={fg}>
            {title}
          </Text>
          <Text variant="caption" color={fg}>
            {detail}
          </Text>
        </View>
      </View>
    );
  }

  // Photos from the other person stay blurred until tapped.
  const showFull = mine || revealed;
  const uri = showFull ? photo.url : photo.previewUrl;
  return (
    <View style={{ width: box.width, height: box.height, borderRadius: 16, overflow: 'hidden', backgroundColor: c.surface }}>
      {uri ? (
        <Image
          source={{ uri: mediaUrl(uri) }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          blurRadius={showFull ? 0 : 24}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      {showFull ? null : (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: spacing.md,
          }}
        >
          <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="image" size={16} color="#FFFFFF" />
            <Text variant="secondary" color="#FFFFFF">
              Tap to view
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

function PhotoViewer({
  message,
  mine,
  onClose,
  onReport,
}: {
  message: MessageDto | null;
  mine: boolean;
  onClose: () => void;
  onReport: () => void;
}) {
  const url = message?.image?.url ?? null;
  return (
    <Modal visible={message !== null && url !== null} animationType="fade" onRequestClose={onClose} transparent={false}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#000000' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={onClose}
            hitSlop={8}
            testID="close-photo"
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="close" size={24} color="#FFFFFF" />
          </Pressable>
          {mine ? null : (
            <Pressable accessibilityRole="button" onPress={onReport} hitSlop={8} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', padding: spacing.sm }}>
              <Icon name="flag" size={18} color="#FFFFFF" />
              <Text color="#FFFFFF">Report</Text>
            </Pressable>
          )}
        </View>
        {url ? (
          <Image
            source={{ uri: mediaUrl(url) }}
            style={{ flex: 1 }}
            contentFit="contain"
            accessibilityLabel={mine ? 'Your photo' : 'Photo they sent'}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}
