import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, FadeIn, IconButton, PressableScale, Row, SheetHeader } from '@/components/ui';
import { FriendButton, openPerson } from '@/components/people';
import { ChatMenu, openChatMenu, unblockPerson } from '@/components/safety';
import { ConnectionHint } from '@/components/connection';
import { actions, canMessage, personById, useApp, photoOf } from '@/store';
import { setActiveThread } from '@/lib/social';
import { colors, space, type } from '@/lib/theme';
import { fmtTime } from '@/lib/date';

/** Longest message the server accepts. */
const LIMIT = 2000;
/** The message box grows with what you write, from one line up to about five, then scrolls. */
const BOX_MIN = 46;
const BOX_MAX = 136;
/** On a computer Enter sends (Shift+Enter for a new line). On a phone Return starts a new line, like iMessage. */
const enterSends =
  Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

/** Cut to the limit without splitting an emoji in half. */
function cutToLimit(t: string) {
  const s = t.slice(0, LIMIT);
  return /[\uD800-\uDBFF]$/.test(s) ? s.slice(0, -1) : s;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const thread = s.threads.find((t) => t.id === id);
  const [text, setText] = useState('');
  const [wasCut, setWasCut] = useState(false);
  const [menu, setMenu] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const box = useRef<TextInputInstance>(null);

  // On the web the box is a textarea: size it to its text, so it grows while you write and shrinks after sending.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLTextAreaElement | null;
    if (!el?.style) return;
    el.style.height = '0px';
    const full = el.scrollHeight;
    el.style.height = `${Math.min(Math.max(full, BOX_MIN), BOX_MAX)}px`;
    el.style.overflowY = full > BOX_MAX ? 'auto' : 'hidden';
  }, [text]);

  // Opened from a link or a banner before the conversation existed on this phone.
  useEffect(() => {
    if (!thread && id?.startsWith('dm_')) actions.threadWith(id.slice(3));
  }, [id, thread]);
  // While this chat is open, new messages count as read and don't pop up a banner.
  useEffect(() => {
    setActiveThread(id ?? null);
    return () => setActiveThread(null);
  }, [id]);
  useEffect(() => {
    if (thread?.unread) actions.openThread(thread.id);
  }, [thread?.id, thread?.unread]);
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [thread?.messages.length]);

  if (!thread) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  const other = personById(s, thread.participantIds[0]);
  const first = other.name.split(' ')[0];
  const blocked = !!s.blocked?.includes(other.id);
  const allowed = canMessage(s, other.id);

  const send = () => {
    const t = text.replace(/\n{3,}/g, '\n\n').trim();
    if (!t) return;
    actions.sendMessage(thread.id, t);
    setText('');
    setWasCut(false);
  };
  const change = (t: string) => {
    if (t.length > LIMIT) {
      setText(cutToLimit(t));
      setWasCut(true);
    } else {
      setText(t);
      if (t.length < LIMIT) setWasCut(false);
    }
  };
  const near = text.length >= LIMIT - 200;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={other.name}
        onClose={() => (router.canGoBack() ? router.back() : router.replace('/circle'))}
        closeIcon="chevron-back"
        right={
          <Row gap={2}>
            <IconButton icon="ellipsis-horizontal" tone="clear" label="More: report or block" onPress={() => openChatMenu(other.id, other.name, blocked) || setMenu(!menu)} />
            <PressableScale onPress={() => openPerson(other.id)} accessibilityLabel={`${other.name}'s profile`} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Avatar name={other.name} color={other.color} size={34} photo={photoOf(s, other.id)} />
            </PressableScale>
          </Row>
        }
      />
      {menu ? <ChatMenu id={other.id} name={other.name} blocked={blocked} onClose={() => setMenu(false)} /> : null}
      <Row gap={6} style={{ justifyContent: 'center', marginBottom: space.sm }}>
        {other.online && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }} />}
        <Text style={type.caption} numberOfLines={1}>
          {other.online ? 'Online now' : [other.course, other.year].filter(Boolean).join(' · ')}
        </Text>
      </Row>
      <ConnectionHint />
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, gap: 6 }} keyboardShouldPersistTaps="handled">
        {!thread.messages.length && (
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.xxl, paddingHorizontal: space.xl }]}>
            Say hi to {first}. Messages are private between you two.
          </Text>
        )}
        {thread.messages.map((m, i) => {
          const mine = m.fromId === 'me';
          const prev = thread.messages[i - 1];
          const next = thread.messages[i + 1];
          const lastOfRun = !next || next.fromId !== m.fromId || !!m.failed;
          return (
            <FadeIn key={m.clientId || m.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: prev && prev.fromId !== m.fromId ? space.sm : 0 }}>
              <Pressable
                disabled={!m.failed}
                onPress={() => m.clientId && actions.retryMessage(thread.id, m.clientId)}
                accessibilityRole={m.failed ? 'button' : undefined}
                accessibilityLabel={m.failed ? 'Not sent. Tap to try again' : undefined}
                style={{
                  maxWidth: '80%',
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 20,
                  backgroundColor: mine ? colors.navy : colors.surface,
                  borderBottomRightRadius: mine ? 6 : 20,
                  borderBottomLeftRadius: mine ? 20 : 6,
                  opacity: m.pending ? 0.7 : 1,
                  borderWidth: m.failed ? 1.5 : 0,
                  borderColor: colors.danger,
                }}
              >
                <Text selectable style={[type.body, { color: mine ? colors.white : colors.text }]}>
                  {m.text}
                </Text>
              </Pressable>
              {m.failed ? (
                <Row gap={4} style={{ marginTop: 3, marginHorizontal: 8, maxWidth: '85%' }}>
                  <Ionicons name="alert-circle" size={14} color={colors.danger} />
                  <Text style={[type.caption, { fontSize: 13, color: colors.danger, flexShrink: 1 }]}>
                    {m.error && m.error !== 'Not sent.' ? m.error : 'Not sent · tap to try again'}
                  </Text>
                </Row>
              ) : lastOfRun ? (
                <Text style={[type.caption, { fontSize: 13, marginTop: 2, marginHorizontal: 8 }]}>{m.pending ? 'Sending…' : fmtTime(m.at)}</Text>
              ) : null}
            </FadeIn>
          );
        })}
      </ScrollView>
      {blocked ? (
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) + 4, borderTopWidth: 1, borderTopColor: colors.border, gap: space.md, alignItems: 'center' }}>
          <Text style={[type.caption, { textAlign: 'center' }]}>You blocked {first}. You can’t message each other.</Text>
          <Button label="Unblock" small variant="secondary" onPress={() => unblockPerson(other.id, other.name)} />
        </View>
      ) : allowed ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.lg), borderTopWidth: 1, borderTopColor: colors.border }}>
          {(near || wasCut) && (
            <Text
              accessibilityLiveRegion="polite"
              style={[type.caption, { fontSize: 13, marginBottom: 6, marginHorizontal: 8, textAlign: wasCut ? 'left' : 'right', color: wasCut || text.length >= LIMIT ? colors.danger : colors.textFaint }]}
            >
              {wasCut
                ? `Messages can be up to ${LIMIT.toLocaleString('en-GB')} characters, so the end was cut off.`
                : `${text.length.toLocaleString('en-GB')} / ${LIMIT.toLocaleString('en-GB')}`}
            </Text>
          )}
          <Row gap={space.sm} style={{ alignItems: 'flex-end' }}>
            <TextInput
              ref={box}
              value={text}
              onChangeText={change}
              placeholder="Message"
              placeholderTextColor={colors.textFaint}
              multiline
              {...(Platform.OS === 'web' ? ({ rows: 1 } as object) : null)}
              blurOnSubmit={false}
              onKeyPress={(e) => {
                const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
                if (enterSends && k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              accessibilityLabel={`Message ${first}`}
              style={{
                flex: 1,
                minHeight: BOX_MIN,
                maxHeight: BOX_MAX,
                borderRadius: 23,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                paddingHorizontal: space.lg,
                paddingTop: 11,
                paddingBottom: 11,
                fontSize: 16,
                lineHeight: 22,
                textAlignVertical: 'top',
                color: colors.text,
              }}
            />
            <PressableScale
              onPress={send}
              style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: text.trim() ? colors.blue : colors.lavender, alignItems: 'center', justifyContent: 'center' }}
              accessibilityLabel="Send"
            >
              <Ionicons name="arrow-up" size={20} color={colors.white} />
            </PressableScale>
          </Row>
        </View>
      ) : (
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) + 4, borderTopWidth: 1, borderTopColor: colors.border, gap: space.md }}>
          <Text style={[type.caption, { textAlign: 'center' }]}>You can message {first} once you’re friends.</Text>
          <FriendButton id={other.id} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
