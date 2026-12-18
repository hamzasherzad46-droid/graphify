import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, FadeIn, PressableScale, Pulse, Row, SheetHeader } from '@/components/ui';
import { actions, moduleById, useApp } from '@/store';
import { ai, aiReady, AI_WORDS } from '@/ai';
import { colors, radius, space, type } from '@/lib/theme';

const STARTERS = ['Summarise my latest lecture', 'Explain the phonological loop simply', 'What’s the difference between Type I and Type II errors?', 'Quiz me'];

/** Renders **bold** spans and bullet lines from assistant replies. */
function Rich({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ gap: 6 }}>
      {text.split('\n').map((line, i) =>
        line.trim() === '' ? null : (
          <Text key={i} style={[type.body, { color }]}>
            {line.split(/(\*\*[^*]+\*\*)/).map((part, j) =>
              part.startsWith('**') ? (
                <Text key={j} style={{ fontWeight: '800' }}>
                  {part.slice(2, -2)}
                </Text>
              ) : (
                part
              ),
            )}
          </Text>
        ),
      )}
    </View>
  );
}

export default function Ask() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ q?: string; lectureId?: string }>();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<string>(params.lectureId || 'all');
  const scroll = useRef<ScrollViewInstance>(null);
  const sentInitial = useRef(false);

  const material = s.lectures.filter((l) => scope === 'all' || l.id === scope).map((l) => ({ title: l.title, text: l.transcript }));

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    const history = s.assistant.map((m) => ({ role: m.role, text: m.text }));
    actions.addAssistantMessage('user', q);
    setBusy(true);
    let query = q;
    if (/latest lecture/i.test(q) && s.lectures[0]) {
      const l = s.lectures[0];
      const sum = l.summary;
      setBusy(false);
      actions.addAssistantMessage(
        'assistant',
        sum ? `**${l.title}**\n\n${sum.overview}\n\nKey points:\n${sum.keyPoints.map((k) => `• ${k}`).join('\n')}` : 'Open the lecture to generate a summary first.',
        [l.title],
      );
      return;
    }
    try {
      const res = await ai.ask(query, history, material, { course: s.profile.course, level: s.profile.level });
      actions.addAssistantMessage('assistant', res.text, res.sources, res.quotes);
    } catch {
      actions.addAssistantMessage('assistant', 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (params.q && !sentInitial.current) {
      sentInitial.current = true;
      send(params.q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
  }, [s.assistant.length, busy]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={AI_WORDS.assistant}
        onClose={() => router.back()}
        right={s.assistant.length ? <Ionicons name="refresh" size={20} color={colors.textMuted} onPress={() => actions.clearAssistant()} accessibilityLabel="New chat" /> : null}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, paddingBottom: space.md }}
      >
        <Chip label="All lectures" icon="library-outline" active={scope === 'all'} onPress={() => setScope('all')} />
        {s.lectures.map((l) => (
          <Chip
            key={l.id}
            label={l.title.length > 26 ? l.title.slice(0, 26) + '…' : l.title}
            color={moduleById(s, l.moduleId).color}
            active={scope === l.id}
            onPress={() => setScope(l.id)}
          />
        ))}
      </ScrollView>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.xl, gap: space.md, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {s.assistant.length === 0 && (
          <FadeIn style={{ flex: 1, justifyContent: 'center', paddingVertical: space.xxxl }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
              <Ionicons name="sparkles" size={28} color={colors.lavender} />
            </View>
            <Text style={[type.title, { textAlign: 'center', marginTop: space.lg }]}>Ask about your lectures</Text>
            <Text style={[type.body, { textAlign: 'center', color: colors.textMuted, marginTop: 6 }]}>
              Answers are grounded in your own lecture material, pitched for {s.profile.level.toLowerCase()} {s.profile.course || 'study'}.
            </Text>
            <View style={{ gap: space.sm, marginTop: space.xl }}>
              {STARTERS.map((st) => (
                <PressableScale
                  key={st}
                  onPress={() => send(st)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: space.md,
                    borderRadius: radius.md,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Ionicons name="sparkles-outline" size={16} color={colors.lavenderInk} />
                  <Text style={[type.body, { flex: 1 }]}>{st}</Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.textFaint} />
                </PressableScale>
              ))}
            </View>
          </FadeIn>
        )}
        {s.assistant.map((m) => (
          <FadeIn key={m.id} style={{ alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <View
              style={{
                maxWidth: '88%',
                padding: space.md,
                paddingHorizontal: space.lg,
                borderRadius: 20,
                borderBottomRightRadius: m.role === 'user' ? 6 : 20,
                borderBottomLeftRadius: m.role === 'user' ? 20 : 6,
                backgroundColor: m.role === 'user' ? colors.navy : colors.surface,
              }}
            >
              <Rich text={m.text} color={m.role === 'user' ? colors.white : colors.text} />
              {m.sources?.length ? (
                <Row gap={6} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
                  <Ionicons name="document-text-outline" size={12} color={colors.lavenderInk} />
                  {m.sources.map((src) => (
                    <Text key={src} style={[type.caption, { color: colors.lavenderInk }]}>
                      {src}
                    </Text>
                  ))}
                </Row>
              ) : null}
              {m.quotes?.length ? (
                <View style={{ marginTop: space.sm, gap: 6 }}>
                  {m.quotes.slice(0, 3).map((qt, i) => (
                    <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: colors.lavender, paddingLeft: space.sm }}>
                      <Text style={[type.caption, { color: colors.text, fontStyle: 'italic' }]}>“{qt.quote.length > 220 ? qt.quote.slice(0, 217).trimEnd() + '…' : qt.quote}”</Text>
                      <Text style={[type.caption, { fontSize: 12, color: colors.lavenderInk, marginTop: 2 }]}>{qt.title}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </FadeIn>
        ))}
        {busy && (
          <Row gap={6} style={{ padding: space.md }}>
            <Pulse />
            <Text style={type.caption}>Reading your lectures…</Text>
          </Row>
        )}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: space.lg,
          paddingTop: space.sm,
          paddingBottom: Math.max(insets.bottom, space.lg),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.bg,
        }}
      >
        <Row gap={space.sm}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask anything about your modules…"
            placeholderTextColor={colors.textFaint}
            multiline
            style={{
              flex: 1,
              minHeight: 46,
              maxHeight: 120,
              borderRadius: 23,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: space.lg,
              paddingTop: 13,
              paddingBottom: 12,
              fontSize: 16,
              color: colors.text,
            }}
            onSubmitEditing={() => send(input)}
            blurOnSubmit
            returnKeyType="send"
          />
          <PressableScale
            onPress={() => send(input)}
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: input.trim() ? colors.blue : colors.lavender, alignItems: 'center', justifyContent: 'center' }}
            accessibilityLabel="Send"
          >
            <Ionicons name="arrow-up" size={20} color={colors.white} />
          </PressableScale>
        </Row>
        <Text style={[type.caption, { fontSize: 13, textAlign: 'center', marginTop: 6 }]}>
          {aiReady() ? 'UniCircle AI can make mistakes. Check important details with your lecturer.' : 'Answers quote your lecture notes directly. This isn’t AI.'}
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}
