import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, FadeIn, PressableScale, Row, SheetHeader } from '@/components/ui';
import { actions, personById, useApp, photoOf } from '@/store';
import { openPerson } from '@/components/people';
import { colors, space, type } from '@/lib/theme';
import { fmtTime } from '@/lib/date';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const thread = s.threads.find((t) => t.id === id);
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (thread?.unread) actions.openThread(thread.id);
  }, [thread?.id, thread?.unread]);
  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [thread?.messages.length]);

  if (!thread) return null;
  const people = thread.participantIds.map((p) => personById(s, p));
  const title = thread.title || people[0]?.name;

  const send = () => {
    if (!text.trim()) return;
    actions.sendMessage(thread.id, text.trim());
    setText('');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={title}
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={
          thread.title ? (
            <Avatar name={title} color={colors.lavenderInk} size={34} />
          ) : (
            <PressableScale onPress={() => openPerson(people[0].id)} accessibilityLabel={`${title}'s profile`}>
              <Avatar name={title} color={people[0]?.color} size={34} photo={people[0] ? photoOf(s, people[0].id) : undefined} />
            </PressableScale>
          )
        }
      />
      <Text style={[type.caption, { textAlign: 'center', marginBottom: space.sm }]}>
        {thread.title ? people.map((p) => p.name.split(' ')[0]).join(', ') + ' & you' : `${people[0]?.course} · ${people[0]?.year}`}
      </Text>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, gap: 6 }}>
        {!thread.messages.length && (
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.xxl, paddingHorizontal: space.xl }]}>
            Say hi to {people[0]?.name.split(' ')[0]}. Messages are private between you{thread.title ? ' and the group' : ' two'}.
          </Text>
        )}
        {thread.messages.map((m, i) => {
          const mine = m.fromId === 'me';
          const prev = thread.messages[i - 1];
          const sender = personById(s, m.fromId);
          const showName = !mine && thread.title && prev?.fromId !== m.fromId;
          return (
            <FadeIn key={m.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: prev && prev.fromId !== m.fromId ? space.sm : 0 }}>
              {showName && (
                <Text style={[type.caption, { fontSize: 13, marginLeft: 12, marginBottom: 2, color: sender.color, fontWeight: '700' }]}>{sender.name.split(' ')[0]}</Text>
              )}
              <View
                style={{
                  maxWidth: '80%',
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 20,
                  backgroundColor: mine ? colors.navy : colors.surface,
                  borderBottomRightRadius: mine ? 6 : 20,
                  borderBottomLeftRadius: mine ? 20 : 6,
                }}
              >
                <Text style={[type.body, { color: mine ? colors.white : colors.text }]}>{m.text}</Text>
              </View>
              {(i === thread.messages.length - 1 || thread.messages[i + 1]?.fromId !== m.fromId) && (
                <Text style={[type.caption, { fontSize: 12, marginTop: 2, marginHorizontal: 8 }]}>{fmtTime(m.at)}</Text>
              )}
            </FadeIn>
          );
        })}
      </ScrollView>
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
          returnKeyType="send"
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
    </KeyboardAvoidingView>
  );
}
