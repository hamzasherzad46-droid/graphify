import { useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  CompanionMessageDto,
  CompanionMessagesPageDto,
  CompanionSendResultDto,
  CompanionSettingsDto,
  CompanionStateDto,
} from '@undo/shared';
import { ApiError, del, errorMessage, fieldErrors, get, post, put } from '../../lib/api';
import { keys, removeCompanionMessage, upsertCompanionMessages } from '../../lib/cache';
import { useRealtime, useRealtimeEvent } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { uuidv4 } from '../../lib/uuid';
import { Button, Checkbox, Chip, Header, IconButton, ListRow, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { ConfirmSheet, Sheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { CompanionForm, DEFAULT_CHOICES, type CompanionChoices } from '../../features/companion/CompanionForm';
import { SupportServices } from '../../features/companion/SupportServices';
import { CompanionAvatar } from '../../features/companion/CompanionAvatar';
import { fonts, radii, spacing, typeScale, useColors } from '../../ui/theme';

/** Starters that fill the message box; the person finishes the sentence. */
const STARTERS = [
  { label: 'Help me reply', text: 'Help me reply to this message: ' },
  { label: 'Date ideas', text: 'Give me some first date ideas for ' },
  { label: 'I need to vent', text: 'I need to vent about something. ' },
  { label: 'Confidence boost', text: 'I’m nervous about ' },
];

export default function Companion() {
  const { capabilities } = useSession();
  const on = !!capabilities?.features.aiBestFriend;
  const state = useQuery({
    queryKey: keys.companion,
    queryFn: () => get<CompanionStateDto>('/v1/companion'),
    enabled: on,
  });

  if (!on) {
    return (
      <Screen>
        <Header title="AI Best Friend" onBack={() => goBack('/chats')} />
        <Notice>AI Best Friend isn’t switched on for this copy of UNDO.</Notice>
      </Screen>
    );
  }
  if (state.isPending) return <Loading />;
  if (state.isError || !state.data) {
    return (
      <Screen>
        <Header title="AI Best Friend" onBack={() => goBack('/chats')} />
        <Notice tone="danger">{errorMessage(state.error)}</Notice>
        <Button label="Try again" kind="secondary" onPress={() => void state.refetch()} />
      </Screen>
    );
  }
  if (!state.data.settings) return <Setup state={state.data} />;
  return <ChatView state={state.data} settings={state.data.settings} />;
}

function Setup({ state }: { state: CompanionStateDto }) {
  const qc = useQueryClient();
  const [choices, setChoices] = useState<CompanionChoices>(DEFAULT_CHOICES);
  const [understood, setUnderstood] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function start() {
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      const settings = await put<CompanionSettingsDto>('/v1/companion/settings', { ...choices, understood: true });
      qc.setQueryData<CompanionStateDto>(keys.companion, (s) => (s ? { ...s, settings } : s));
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Header title="AI Best Friend" onBack={() => goBack('/chats')} />
      <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
        Meet your AI Best Friend
      </Text>
      <Text muted style={{ marginBottom: spacing.xl }}>
        A friend for the social side of life: talk things through, get ideas for a date, help writing a message, or a confidence boost
        before you go out.
      </Text>

      <Section title="Before you start">
        <View style={{ gap: spacing.sm }} testID="companion-disclosure">
          <Point icon="spark" text="It’s an AI, not a person. It can get things wrong, so check anything important." />
          <Point
            icon="shield"
            text={`To write each reply, what you send goes to ${state.provider}, the company whose AI writes it. UNDO keeps your chat encrypted, and our moderators can’t see it.`}
          />
          <Point
            icon="heart"
            text="It isn’t a therapist or an emergency service. If you might be in danger, call your local emergency number. It shows support services if it thinks you need them."
          />
          <Point
            icon="calendar"
            text={`Up to ${state.usage.limit} messages a day. You can clear the chat or start over at any time, and it’s all deleted with your account.`}
          />
        </View>
      </Section>

      <Section title="Make it yours">
        <CompanionForm value={choices} onChange={setChoices} errors={errors} />
      </Section>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Checkbox
        label="I understand AI Best Friend is an AI, not a person."
        checked={understood}
        onChange={setUnderstood}
        testID="companion-understood"
      />
      <Button
        label="Start chatting"
        onPress={() => void start()}
        loading={saving}
        disabled={!understood || !choices.nickname.trim()}
        style={{ marginTop: spacing.md, marginBottom: spacing.xl }}
        testID="companion-start"
      />
    </Screen>
  );
}

function Point({ icon, text }: { icon: 'spark' | 'shield' | 'heart' | 'calendar'; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
      <View style={{ marginTop: 2 }}>
        <Icon name={icon} size={20} color={c.primaryText} />
      </View>
      <Text variant="secondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function ChatView({ state, settings }: { state: CompanionStateDto; settings: CompanionSettingsDto }) {
  const c = useColors();
  const qc = useQueryClient();
  const { connected } = useRealtime();
  const input = useRef<TextInputInstance>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streams, setStreams] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState(false);
  const [support, setSupport] = useState(false);
  const [clearing, setClearing] = useState<'ask' | 'busy' | null>(null);
  // A send that may or may not have arrived (the connection dropped) is sent again with the same id.
  const unsure = useRef<{ body: string; clientId: string } | null>(null);

  const messages = useInfiniteQuery({
    queryKey: keys.companionMessages,
    queryFn: ({ pageParam }) => get<CompanionMessagesPageDto>(`/v1/companion/messages?limit=40${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.messages[0]?.id : undefined),
    // Replies arrive over the realtime connection; check now and then in case one is missed.
    refetchInterval: (q) => {
      const pending = q.state.data?.pages[0]?.messages.some((m) => m.status === 'pending');
      return pending ? (connected ? 15_000 : 2_500) : false;
    },
  });

  // Newest first, for an inverted list.
  const list = useMemo(() => (messages.data?.pages ?? []).flatMap((p) => [...p.messages].reverse()), [messages.data]);
  const writing = list.some((m) => m.status === 'pending');
  const lastId = list[0]?.id;
  const usage = state.usage;
  const outOfMessages = usage.left <= 0;
  const resetsAt = new Date(usage.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  useRealtimeEvent((event) => {
    if (event.type === 'companion.delta') setStreams((s) => ({ ...s, [event.replyId]: event.text }));
    if (event.type === 'companion.reply') {
      setStreams((s) => {
        const next = { ...s };
        delete next[event.message.id];
        return next;
      });
    }
  });

  async function send() {
    const body = draft.trim();
    if (!body || sending || writing || outOfMessages) return;
    const clientId = unsure.current?.body === body ? unsure.current.clientId : uuidv4();
    const local: CompanionMessageDto = {
      id: `local-${clientId}`,
      role: 'user',
      body,
      status: 'complete',
      flags: [],
      createdAt: new Date().toISOString(),
    };
    upsertCompanionMessages(qc, [local]);
    setDraft('');
    setError(null);
    setSending(true);
    try {
      const res = await post<CompanionSendResultDto>('/v1/companion/messages', { clientId, body });
      unsure.current = null;
      removeCompanionMessage(qc, local.id);
      upsertCompanionMessages(qc, res.reply ? [res.message, res.reply] : [res.message], { keepSettled: true });
      qc.setQueryData<CompanionStateDto>(keys.companion, (s) => (s ? { ...s, usage: res.usage } : s));
    } catch (err) {
      removeCompanionMessage(qc, local.id);
      setDraft(body);
      unsure.current = err instanceof ApiError && err.status === 0 ? { body, clientId } : null;
      if (err instanceof ApiError && err.code === 'companion_daily_limit') {
        // The notice above the box says so; fetch the up-to-date count and reset time.
        qc.setQueryData<CompanionStateDto>(keys.companion, (s) => (s ? { ...s, usage: { ...s.usage, left: 0 } } : s));
        void qc.invalidateQueries({ queryKey: keys.companion });
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setSending(false);
    }
  }

  async function retry(id: string) {
    setError(null);
    try {
      upsertCompanionMessages(qc, [await post<CompanionMessageDto>(`/v1/companion/messages/${id}/retry`)]);
    } catch (err) {
      setError(errorMessage(err));
      void messages.refetch();
    }
  }

  async function clearChat() {
    setClearing('busy');
    try {
      await del('/v1/companion/messages');
      await qc.resetQueries({ queryKey: keys.companionMessages });
      setClearing(null);
    } catch (err) {
      setError(errorMessage(err));
      setClearing(null);
    }
  }

  function fillStarter(text: string) {
    setDraft(text);
    input.current?.focus();
  }

  const placeholder = outOfMessages ? 'No messages left today' : writing ? `${settings.nickname} is replying…` : `Message ${settings.nickname}`;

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
            <CompanionAvatar size={40} />
            <View style={{ flex: 1 }}>
              <Text variant="title" numberOfLines={1}>
                {settings.nickname}
              </Text>
              <Text variant="caption" muted testID="companion-ai-label">
                {writing ? 'writing…' : 'AI · not a person'}
              </Text>
            </View>
            <IconButton icon="more" label="AI Best Friend options" tone="plain" onPress={() => setMenu(true)} testID="companion-menu" />
          </View>

          {messages.isPending ? (
            <Loading />
          ) : messages.isError ? (
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <Notice tone="danger">{errorMessage(messages.error)}</Notice>
              <Button label="Try again" kind="secondary" onPress={() => void messages.refetch()} />
            </View>
          ) : (
            <FlatList
              inverted
              data={list}
              keyExtractor={(m) => m.id}
              onEndReached={() => {
                if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
              }}
              onEndReachedThreshold={0.3}
              contentContainerStyle={{ padding: spacing.md, gap: spacing.xs }}
              ListEmptyComponent={
                <View style={{ padding: spacing.xl, alignItems: 'center', gap: spacing.sm }}>
                  <CompanionAvatar size={64} />
                  <Text variant="displayS" style={{ textAlign: 'center' }}>
                    Say hi to {settings.nickname}
                  </Text>
                  <Text muted style={{ textAlign: 'center' }}>
                    Ask for advice, ideas for a date or help with a reply, or just chat. It’s an AI, so it can get things wrong.
                  </Text>
                </View>
              }
              renderItem={({ item }) => (
                <CompanionBubble
                  message={item}
                  nickname={settings.nickname}
                  streaming={streams[item.id]}
                  canRetry={item.id === lastId}
                  resources={state.resources}
                  onRetry={() => void retry(item.id)}
                />
              )}
            />
          )}

          {error ? (
            <Pressable accessibilityRole="button" accessibilityHint="Dismiss" onPress={() => setError(null)} style={{ paddingHorizontal: spacing.sm }}>
              <Notice tone="danger">{error}</Notice>
            </Pressable>
          ) : null}

          {outOfMessages ? (
            <View style={{ paddingHorizontal: spacing.sm }}>
              <Notice>
                You’ve used today’s {usage.limit} messages. You can chat again at {resetsAt}.
              </Notice>
            </View>
          ) : !draft && !writing ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingTop: spacing.xs }}>
              {STARTERS.map((s) => (
                <Chip key={s.label} label={s.label} onPress={() => fillStarter(s.text)} testID={`starter-${s.label}`} />
              ))}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs, padding: spacing.sm }}>
            <TextInput
              ref={input}
              value={draft}
              onChangeText={setDraft}
              placeholder={placeholder}
              placeholderTextColor={c.textSecondary}
              accessibilityLabel={`Message ${settings.nickname}`}
              editable={!outOfMessages}
              multiline
              maxLength={2000}
              testID="companion-composer"
              onKeyPress={(e) => {
                // Enter sends on web; Shift+Enter adds a new line.
                const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                  (e as unknown as { preventDefault: () => void }).preventDefault();
                  void send();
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
            <IconButton
              icon="send"
              label="Send"
              tone="primary"
              onPress={() => void send()}
              disabled={!draft.trim() || sending || writing || outOfMessages}
              testID="companion-send"
            />
          </View>
          <Text variant="caption" muted style={{ textAlign: 'center', paddingBottom: spacing.xs }} testID="companion-left">
            {usage.left} of {usage.limit} messages left today · AI can make mistakes
          </Text>
        </View>
      </KeyboardAvoidingView>

      <Sheet visible={menu} onClose={() => setMenu(false)} title={settings.nickname}>
        <ListRow
          icon="user"
          label="Name and personality"
          detail="Change its name, tone, humour and memory"
          onPress={() => {
            setMenu(false);
            router.push('/companion/settings');
          }}
        />
        <ListRow
          icon="spark"
          label="What it remembers"
          detail={settings.memoryEnabled ? 'See, change or delete what it remembers' : 'Memory is off'}
          onPress={() => {
            setMenu(false);
            router.push('/companion/memories');
          }}
        />
        <ListRow
          icon="heart"
          label="Support services"
          detail="Free, confidential help if you’re struggling"
          onPress={() => {
            setMenu(false);
            setSupport(true);
          }}
        />
        <ListRow
          icon="trash"
          label="Clear chat"
          danger
          detail="Deletes every message in this chat"
          onPress={() => {
            setMenu(false);
            setClearing('ask');
          }}
        />
      </Sheet>

      <Sheet visible={support} onClose={() => setSupport(false)} title="Support services">
        <Text muted style={{ marginBottom: spacing.md }}>
          If you might act on thoughts of harming yourself, or you’re in danger, call your local emergency number now. These services are
          free and confidential.
        </Text>
        <SupportServices resources={state.resources} />
        <View style={{ height: spacing.xl }} />
      </Sheet>

      <ConfirmSheet
        visible={clearing !== null}
        title="Clear this chat?"
        message={`Every message between you and ${settings.nickname} is deleted. What it remembers about you stays (you can delete that separately). Today’s message count stays the same.`}
        confirmLabel="Clear chat"
        danger
        busy={clearing === 'busy'}
        onCancel={() => setClearing(null)}
        onConfirm={() => void clearChat()}
      />
    </SafeAreaView>
  );
}

function CompanionBubble({
  message,
  nickname,
  streaming,
  canRetry,
  resources,
  onRetry,
}: {
  message: CompanionMessageDto;
  nickname: string;
  streaming: string | undefined;
  canRetry: boolean;
  resources: CompanionStateDto['resources'];
  onRetry: () => void;
}) {
  const c = useColors();
  const mine = message.role === 'user';
  const sending = message.id.startsWith('local-');
  const failed = message.status === 'failed';
  const pending = message.status === 'pending';
  const text = pending ? (streaming ?? '') : message.body;
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const who = mine ? 'You' : nickname;

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginVertical: 2 }} testID={mine ? 'companion-mine' : `companion-reply-${message.status}`}>
      <Pressable
        onPress={failed && canRetry ? onRetry : undefined}
        accessibilityRole={failed && canRetry ? 'button' : 'text'}
        accessibilityLabel={
          failed
            ? `${nickname} couldn’t reply.${canRetry ? ' Tap to try again.' : ''}`
            : pending && !text
              ? `${nickname} is writing a reply`
              : `${who}: ${text}. ${time}.`
        }
        style={{
          maxWidth: '86%',
          backgroundColor: mine ? c.primary : c.surface,
          borderRadius: 20,
          borderBottomRightRadius: mine ? 6 : 20,
          borderBottomLeftRadius: mine ? 20 : 6,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderWidth: mine ? 0 : 1,
          borderColor: failed ? c.danger : c.border,
          opacity: sending ? 0.7 : 1,
        }}
      >
        {failed ? (
          <Text color={c.danger}>I couldn’t reply just then.</Text>
        ) : pending && !text ? (
          <Text muted>…</Text>
        ) : (
          <Text color={mine ? c.onPrimary : c.text} selectable>
            {text}
          </Text>
        )}
      </Pressable>
      {failed && canRetry ? (
        <Text variant="caption" color={c.danger}>
          Tap to try again
        </Text>
      ) : pending ? (
        <Text variant="caption" muted>
          Writing…
        </Text>
      ) : sending ? (
        <Text variant="caption" muted>
          Sending…
        </Text>
      ) : null}
      {message.flags.includes('crisis') ? (
        <View style={{ alignSelf: 'stretch', marginTop: spacing.xs, gap: spacing.xs }} testID="companion-crisis">
          <Text variant="secondary">
            You don’t have to go through this alone. If you might act on these thoughts or you’re in danger, call your local emergency
            number now. These services are free and confidential:
          </Text>
          <SupportServices resources={resources} compact />
        </View>
      ) : null}
      {message.flags.includes('break_reminder') ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }} testID="companion-break">
          <Icon name="info" size={14} color={c.textSecondary} />
          <Text variant="caption" muted>
            You’ve been chatting for over three hours. A break might feel good.
          </Text>
        </View>
      ) : null}
    </View>
  );
}
