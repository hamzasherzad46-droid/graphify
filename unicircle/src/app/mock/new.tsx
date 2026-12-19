import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, Empty, IconTile, Row, Segmented, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { useApp } from '@/store';
import { aiLeft, aiReady } from '@/ai';
import { MOCK_LENGTHS, MockError, makeMock, materialFor, type MockLength } from '@/lib/mock';
import { colors, space, type } from '@/lib/theme';

/** Make a timed mock exam from a module's lecture notes. */
export default function NewMock() {
  const params = useLocalSearchParams<{ moduleId?: string; examId?: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const exam = s.exams.find((e) => e.id === params.examId);
  const [moduleId, setModuleId] = useState<string | undefined>(
    () => params.moduleId || exam?.moduleId || s.modules.find((m) => materialFor(s, m.id).enough)?.id || s.modules[0]?.id,
  );
  const [length, setLength] = useState<MockLength>('30 min');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!s.modules.length)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="New mock exam" onClose={goBack} />
        <Empty icon="school-outline" title="Add a module first" body="Mock exams are made from the lecture notes you keep for each module." action="Add a module" onAction={() => router.replace({ pathname: '/add', params: { type: 'module' } })} />
      </View>
    );

  const mod = s.modules.find((m) => m.id === moduleId);
  const material = moduleId ? materialFor(s, moduleId) : { lectures: 0, enough: false };
  const len = MOCK_LENGTHS.find((l) => l.label === length) ?? MOCK_LENGTHS[1];
  const ready = aiReady();
  const left = ready ? aiLeft('quizzes') : null;
  const lectures = `${material.lectures} lecture${material.lectures === 1 ? '' : 's'}`;

  const make = async () => {
    if (!moduleId) return;
    setBusy(true);
    setError(null);
    try {
      const m = await makeMock({ moduleId, examId: exam && exam.moduleId === moduleId ? exam.id : undefined, length });
      router.replace(`/mock/${m.id}` as never);
    } catch (e) {
      setError(e instanceof MockError ? e.message : 'Couldn’t make the mock exam. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="New mock exam" onClose={goBack} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <Text style={[type.heading, { marginBottom: space.md }]}>Module</Text>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {s.modules.map((m) => (
            <Chip key={m.id} label={m.name} color={m.color} active={moduleId === m.id} onPress={() => (setModuleId(m.id), setError(null))} />
          ))}
        </Row>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Length</Text>
        <Segmented options={MOCK_LENGTHS.map((l) => l.label)} value={length} onChange={setLength} />
        <Text style={[type.caption, { marginTop: space.sm }]}>
          {len.mcq} multiple choice and {len.written} written question{len.written === 1 ? '' : 's'}, against the clock.
        </Text>

        {material.enough ? (
          <Card style={{ marginTop: space.xxl }}>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconTile icon="document-text-outline" />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Made from your {lectures}</Text>
                <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>
                  {ready
                    ? 'UniCircle AI writes the paper from your notes. Written answers are marked against a mark scheme when you hand in.'
                    : 'Questions are picked from your notes on your phone. Written answers are checked for the key points from your notes.'}
                </Text>
              </View>
            </Row>
          </Card>
        ) : (
          <Card tone="lavender" style={{ marginTop: space.xxl }}>
            <Text style={type.bodyStrong}>No lecture notes for {mod?.name ?? 'this module'} yet</Text>
            <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>A mock exam is made from your notes. Record a lecture, or type or paste your notes.</Text>
            <Button label="Add lecture notes" icon="mic-outline" variant="secondary" small style={{ marginTop: space.lg, alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/record', params: { moduleId } })} />
          </Card>
        )}

        {error ? (
          <Text style={[type.caption, { color: colors.danger, marginTop: space.lg, lineHeight: 21 }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button label={busy ? 'Making your paper…' : 'Make mock exam'} icon="create-outline" style={{ marginTop: space.xl }} loading={busy} disabled={busy || !material.enough} onPress={make} />
        {left != null && material.enough ? (
          <Text style={[type.caption, { marginTop: space.md, textAlign: 'center' }]}>
            {left > 0 ? `Uses 1 of your ${left} AI quizzes left this month.` : 'No AI quizzes left this month: your phone will make this one.'}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
