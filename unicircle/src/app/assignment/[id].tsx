import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, FadeIn, IconButton, PressableScale, Ring, Row, SheetHeader, Tag } from '@/components/ui';
import { dueTone } from '@/components/items';
import { actions, assignmentProgress, moduleById, useApp } from '@/store';
import { ai, AI_WORDS } from '@/ai';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, fmtTime, relativeDay } from '@/lib/date';
import { uid } from '@/lib/id';

type Guidance = Awaited<ReturnType<typeof ai.assignment>>;

export default function AssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const a = s.assignments.find((x) => x.id === id);
  const [guidance, setGuidance] = useState<Guidance | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(a?.draft || '');
  const [newStep, setNewStep] = useState('');

  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Coursework" onClose={() => router.back()} closeIcon="chevron-back" />
        <Empty icon="document-text-outline" title="Not found" body="This assignment may have been removed." />
      </View>
    );
  }
  const m = moduleById(s, a.moduleId);
  const p = assignmentProgress(a);
  const tone = dueTone(a.due);
  const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  const getGuidance = async () => {
    setBusy(true);
    actions.updateAssignment(a.id, (x) => ({ ...x, draft }));
    setGuidance(await ai.assignment({ ...a, draft }, m.name));
    setBusy(false);
  };

  const usePlan = () => {
    if (!guidance) return;
    actions.updateAssignment(a.id, (x) => ({
      ...x,
      milestones: guidance.plan.map((st, i) => ({ id: uid('ms'), title: st.title, due: st.due, done: x.milestones[i]?.done ?? false })),
    }));
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={m.name}
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={
          <IconButton
            icon="trash-outline"
            size={40}
            label="Delete"
            onPress={() => {
              actions.removeAssignment(a.id);
              router.back();
            }}
          />
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <FadeIn>
          <Row gap={8}>
            <Tag label={a.kind} />
            <Tag label={a.submitted ? 'Submitted' : relativeDay(a.due)} color={a.submitted ? colors.success : tone.color} bg={a.submitted ? colors.successSoft : tone.bg} />
          </Row>
          <Text style={[type.title, { marginTop: space.md }]}>{a.title}</Text>
          {/* One fact per line, so nothing important hides in a long sentence. */}
          <View style={{ marginTop: space.lg, gap: 10 }}>
            {[
              { icon: 'book-outline' as const, text: m.name, color: m.color },
              { icon: 'calendar-outline' as const, text: `Due ${fmtDate(a.due)} at ${fmtTime(a.due)}` },
              { icon: 'pie-chart-outline' as const, text: `${a.weight}% of the module` },
              ...(a.wordCount ? [{ icon: 'document-text-outline' as const, text: `${a.wordCount.toLocaleString()} words` }] : []),
            ].map((f) => (
              <Row key={f.icon} gap={10}>
                <Ionicons name={f.icon} size={18} color={f.color || colors.textMuted} />
                <Text style={[type.body, { flex: 1, color: colors.textMuted, lineHeight: 22 }]}>{f.text}</Text>
              </Row>
            ))}
          </View>
        </FadeIn>

        <Card style={{ marginTop: space.xl }}>
          <Row gap={space.lg}>
            <Ring value={p} size={64} color={m.color} />
            <View style={{ flex: 1 }}>
              <Text style={type.subheading}>{a.submitted ? 'Submitted — well done' : p === 1 ? 'Ready to submit' : `${daysUntil(a.due)} days left`}</Text>
              <Text style={[type.caption, { marginTop: 2 }]}>
                {a.milestones.filter((x) => x.done).length} of {a.milestones.length} steps complete
              </Text>
            </View>
          </Row>
          <View style={{ marginTop: space.lg }}>
            {a.milestones.map((ms) => (
              <PressableScale
                key={ms.id}
                onPress={() => actions.toggleMilestone(a.id, ms.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 }}
              >
                <Ionicons name={ms.done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={ms.done ? m.color : colors.textFaint} />
                <Text style={[type.body, { flex: 1, color: ms.done ? colors.textMuted : colors.text, textDecorationLine: ms.done ? 'line-through' : 'none' }]}>{ms.title}</Text>
                {ms.due ? <Text style={type.caption}>{fmtDate(ms.due)}</Text> : null}
              </PressableScale>
            ))}
            <Row gap={space.sm} style={{ marginTop: space.sm }}>
              <TextInput
                value={newStep}
                onChangeText={setNewStep}
                placeholder="Add a step"
                placeholderTextColor={colors.textFaint}
                style={{ flex: 1, height: 48, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, paddingHorizontal: 18, color: colors.text, fontSize: 16 }}
                onSubmitEditing={() => {
                  if (!newStep.trim()) return;
                  actions.updateAssignment(a.id, (x) => ({ ...x, milestones: [...x.milestones, { id: uid('ms'), title: newStep.trim(), done: false }] }));
                  setNewStep('');
                }}
              />
            </Row>
          </View>
        </Card>

        <Card tone="lavender" style={{ marginTop: space.md }}>
          <Text style={[type.micro, { color: colors.lavenderInk }]}>Brief</Text>
          <Text style={[type.body, { marginTop: 6 }]}>{a.brief || 'No brief added.'}</Text>
        </Card>

        <View style={{ marginTop: space.xxl }}>
          <Text style={type.heading}>{AI_WORDS.guidance}</Text>
          <View style={{ alignItems: 'flex-start', marginTop: space.sm }}>
            <Tag label="Guidance, not ghost-writing" color={colors.textMuted} bg={colors.surfaceAlt} />
          </View>
          <Text style={[type.caption, { marginTop: space.sm, lineHeight: 21 }]}>
            Get a plan, research and writing tips, and feedback on your draft. UniCircle never writes your work for you.
          </Text>
          <Button
            label={guidance ? 'Refresh guidance' : 'Plan & review my work'}
            icon="sparkles"
            variant="primary"
            loading={busy}
            onPress={getGuidance}
            style={{ marginTop: space.md }}
          />
        </View>

        {guidance && (
          <FadeIn style={{ gap: space.md, marginTop: space.lg }}>
            <View style={{ alignItems: 'flex-start' }}>
              <Tag label={guidance.byAi ? 'From UniCircle AI · check it with your module guide' : 'Worked out on your phone from your deadline'} color={colors.textMuted} bg={colors.surfaceAlt} />
            </View>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={type.micro}>Suggested plan</Text>
                <PressableScale onPress={usePlan}>
                  <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Use as my steps</Text>
                </PressableScale>
              </Row>
              {guidance.plan.map((st, i) => (
                <Row key={i} gap={space.md} style={{ marginTop: space.md }}>
                  <View style={{ width: 52 }}>
                    <Text style={[type.caption, { fontWeight: '700', color: colors.ink }]}>{fmtDate(st.due).split(' ').slice(1).join(' ')}</Text>
                  </View>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.color }} />
                  <Text style={[type.body, { flex: 1 }]}>{st.title}</Text>
                </Row>
              ))}
            </Card>
            <Card>
              <Text style={type.micro}>Tips for this {a.kind.toLowerCase()}</Text>
              {guidance.tips.map((t, i) => (
                <Row key={i} gap={space.sm} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
                  <Ionicons name="bulb-outline" size={16} color={colors.warning} style={{ marginTop: 3 }} />
                  <Text style={[type.body, { flex: 1 }]}>{t}</Text>
                </Row>
              ))}
            </Card>
            <Card tone="blue">
              <Text style={[type.micro, { color: colors.blue }]}>Draft feedback</Text>
              {guidance.feedback.map((t, i) => (
                <Row key={i} gap={space.sm} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
                  <Ionicons name="chatbox-ellipses-outline" size={16} color={colors.blue} style={{ marginTop: 3 }} />
                  <Text style={[type.body, { flex: 1 }]}>{t}</Text>
                </Row>
              ))}
            </Card>
          </FadeIn>
        )}

        <View style={{ marginTop: space.xxl }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <Text style={type.heading}>Draft</Text>
            <Text style={type.caption}>
              {words.toLocaleString()}
              {a.wordCount ? ` / ${a.wordCount.toLocaleString()}` : ''} words
            </Text>
          </Row>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onBlur={() => actions.updateAssignment(a.id, (x) => ({ ...x, draft }))}
            multiline
            placeholder="Write or paste your draft here…"
            placeholderTextColor={colors.textFaint}
            style={{
              minHeight: 200,
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              padding: space.lg,
              fontSize: 16,
              lineHeight: 23,
              color: colors.text,
              textAlignVertical: 'top',
            }}
          />
        </View>

        <Button
          label={a.submitted ? 'Mark as not submitted' : 'Mark as submitted'}
          icon={a.submitted ? 'arrow-undo' : 'checkmark-done'}
          variant={a.submitted ? 'ghost' : 'accent'}
          style={{ marginTop: space.xl }}
          onPress={() => actions.updateAssignment(a.id, (x) => ({ ...x, draft, submitted: !x.submitted }))}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
