import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, FadeIn, PressableScale, Row, SheetHeader } from '@/components/ui';
import { FriendButton, openPerson } from '@/components/people';
import { ConnectionHint } from '@/components/connection';
import { actions, canMessage, personById, useApp, photoOf } from '@/store';
import { setActiveThread } from '@/lib/social';
import { colors, space, type } from '@/lib/theme';
import { fmtTime } from '@/lib/date';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const thread = s.threads.find((t) => t.id === id);
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);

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
  const allowed = canMessage(s, other.id);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    actions.sendMessage(thread.id, t);
    setText('');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={other.name}
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={
          <PressableScale onPress={() => openPerson(other.id)} accessibilityLabel={`${other.name}'s profile`}>
            <Avatar name={other.name} color={other.color} size={34} photo={photoOf(s, other.id)} />
          </PressableScale>
        }
      />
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
                <Text style={[type.body, { color: mine ? colors.white : colors.text }]}>{m.text}</Text>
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
      {allowed ? (
        <Row
          gap={space.sm}
          style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.lg), borderTopWidth: 1, borderTopColor: colors.border }}
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message"
            placeholderTextColor={colors.textFaint}
            onSubmitEditing={send}
            submitBehavior="submit"
            returnKeyType="send"
            maxLength={2000}
            accessibilityLabel={`Message ${first}`}
            style={{
              flex: 1,
              height: 46,
              borderRadius: 23,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: space.lg,
              fontSize: 16,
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
      ) : (
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) + 4, borderTopWidth: 1, borderTopColor: colors.border, gap: space.md }}>
          <Text style={[type.caption, { textAlign: 'center' }]}>You can message {first} once you’re friends.</Text>
          <FriendButton id={other.id} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
