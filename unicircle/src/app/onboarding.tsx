import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, FadeIn, Input, PressableScale, Row } from '@/components/ui';
import { actions } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { ALSO_KNOWN_AS, UK_UNIVERSITIES } from '@/data/universities';
import type { StudyLevel } from '@/data/types';
import { NOT_ALLOWED, notAllowed } from '@/lib/moderation';

const LEVELS: StudyLevel[] = ['Foundation', 'Undergraduate', 'Postgraduate taught', 'Postgraduate research'];
const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Final year', 'Placement year'];

const PILLARS = [
  { icon: 'calendar-clear' as const, title: 'Your timetable, synced', body: 'Classes, rooms, deadlines and reminders in one calm view.' },
  { icon: 'sparkles' as const, title: 'Lectures that study themselves', body: 'Record, transcribe and summarise — then turn notes into flashcards and quizzes.' },
  { icon: 'chatbubbles' as const, title: 'Your circle, not an audience', body: 'Message your friends and find flatmates. No feeds, no follower counts.' },
];

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [uni, setUni] = useState('');
  const [query, setQuery] = useState('');
  const [course, setCourse] = useState('');
  const [level, setLevel] = useState<StudyLevel>('Undergraduate');
  const [year, setYear] = useState('Year 1');
  const [sample, setSample] = useState(false);

  const matches = useMemo(() => {
    // "kings", "king's" and "King’s" all find King’s College London.
    const flat = (s: string) => s.toLowerCase().replace(/[’'`.,]/g, '').replace(/\s+/g, ' ');
    const q = flat(query.trim());
    if (!q) return UK_UNIVERSITIES.slice(0, 6);
    return UK_UNIVERSITIES.filter((u) => [u, ...(ALSO_KNOWN_AS[u] ?? [])].some((n) => flat(n).includes(q))).slice(0, 6);
  }, [query]);

  const finish = () => {
    actions.completeOnboarding({ name: name.trim() || 'Student', university: uni || query.trim() || 'My University', course: course.trim() || 'My course', year, level }, sample);
    router.replace('/');
  };

  if (step === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.navy, paddingTop: insets.top + space.xxxl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl }}>
        <FadeIn>
          <Row>
            <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: colors.lavender, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.blue }} />
            </View>
            <Text style={{ color: colors.white, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 }}>UniCircle</Text>
          </Row>
        </FadeIn>
        <FadeIn delay={120} style={{ marginTop: space.xxxl }}>
          <Text style={{ color: colors.white, fontSize: 40, fontWeight: '800', letterSpacing: -1.4, lineHeight: 44 }}>
            University life,{'\n'}
            <Text style={{ color: colors.lavender }}>all in one circle.</Text>
          </Text>
        </FadeIn>
        <View style={{ marginTop: space.xxxl, gap: space.lg, flex: 1 }}>
          {PILLARS.map((p, i) => (
            <FadeIn key={p.title} delay={260 + i * 110}>
              <Row gap={space.lg} style={{ alignItems: 'flex-start' }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(201,194,242,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={p.icon} size={20} color={colors.lavender} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.white, fontSize: 16, fontWeight: '700' }}>{p.title}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.62)', fontSize: 14, lineHeight: 20, marginTop: 2 }}>{p.body}</Text>
                </View>
              </Row>
            </FadeIn>
          ))}
        </View>
        <FadeIn delay={650}>
          <PressableScale
            onPress={() => setStep(1)}
            style={{ height: 56, borderRadius: radius.pill, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}
          >
            <Text style={{ color: colors.navy, fontSize: 16, fontWeight: '800' }}>Get started</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.navy} />
          </PressableScale>
          <Text style={{ color: 'rgba(255,255,255,0.68)', fontSize: 13, textAlign: 'center', marginTop: space.md }}>
            Built for every UK university student, any subject, any level.
          </Text>
        </FadeIn>
      </View>
    );
  }

  const canNext =
    step === 1 ? name.trim().length > 1 && !notAllowed(name) : step === 2 ? !!(uni || query.trim()) : step === 3 ? course.trim().length > 1 && !notAllowed(course) : true;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingHorizontal: space.xl, paddingBottom: 40, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => setStep(step - 1)} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={colors.ink} />
          </Pressable>
          <Row gap={6}>
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i <= step ? colors.navy : colors.border }} />
            ))}
          </Row>
          <View style={{ width: 24 }} />
        </Row>

        <FadeIn key={step} style={{ marginTop: space.xxxl, flex: 1 }}>
          {step === 1 && (
            <>
              <Text style={type.title}>What should we call you?</Text>
              <Text style={[type.body, { color: colors.textMuted, marginTop: 6, marginBottom: space.xl }]}>Your friends and classmates will see this name.</Text>
              <Input
                placeholder="First and last name"
                value={name}
                onChangeText={setName}
                autoFocus
                autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={() => canNext && setStep(2)}
              />
              {notAllowed(name) ? <NotAllowed /> : null}
            </>
          )}
          {step === 2 && (
            <>
              <Text style={type.title}>Where do you study?</Text>
              <Text style={[type.body, { color: colors.textMuted, marginTop: 6, marginBottom: space.xl }]}>We’ll connect you with your university community.</Text>
              <Input
                placeholder="Search UK universities"
                value={query}
                onChangeText={(t) => {
                  setQuery(t);
                  setUni('');
                }}
                autoFocus
              />
              <View style={{ gap: space.sm }}>
                {matches.map((u) => (
                  <PressableScale
                    key={u}
                    onPress={() => {
                      setUni(u);
                      setQuery(u);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.lg,
                      borderRadius: radius.md,
                      backgroundColor: uni === u ? colors.navy : colors.surface,
                      borderWidth: 1,
                      borderColor: uni === u ? colors.navy : colors.border,
                    }}
                  >
                    <Ionicons name="school-outline" size={18} color={uni === u ? colors.white : colors.lavenderInk} />
                    <Text style={[type.bodyStrong, { flex: 1, color: uni === u ? colors.white : colors.text }]}>{u}</Text>
                    {uni === u && <Ionicons name="checkmark-circle" size={20} color={colors.lavender} />}
                  </PressableScale>
                ))}
                {!matches.length && query.trim() ? <Text style={type.caption}>Not listed? Continue with “{query.trim()}”.</Text> : null}
              </View>
            </>
          )}
          {step === 3 && (
            <>
              <Text style={type.title}>Your course</Text>
              <Text style={[type.body, { color: colors.textMuted, marginTop: 6, marginBottom: space.xl }]}>Helps classmates on your course find you.</Text>
              <Input label="Course" placeholder="e.g. BSc Psychology, MA History, PhD Chemistry" value={course} onChangeText={setCourse} autoFocus />
              {notAllowed(course) ? <NotAllowed /> : null}
              <Text style={[type.micro, { marginBottom: 8, marginTop: space.sm }]}>Level</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.xl }}>
                {LEVELS.map((l) => (
                  <Chip key={l} label={l} active={level === l} onPress={() => setLevel(l)} />
                ))}
              </View>
              <Text style={[type.micro, { marginBottom: 8 }]}>Year</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {YEARS.map((y) => (
                  <Chip key={y} label={y} active={year === y} onPress={() => setYear(y)} />
                ))}
              </View>
            </>
          )}
          {step === 4 && (
            <>
              <Text style={type.title}>How would you like to start?</Text>
              <Text style={[type.body, { color: colors.textMuted, marginTop: 6, marginBottom: space.xl }]}>You can sync your real timetable from Plan at any time.</Text>
              {[
                { v: false, icon: 'leaf-outline' as const, title: 'Start fresh', body: 'An empty timetable. Add modules, sync your calendar and record your first lecture.' },
                {
                  v: true,
                  icon: 'albums-outline' as const,
                  title: 'Look around with a made-up semester',
                  body: 'Example modules, lectures and deadlines that aren’t real, so you can try everything first. Clear them any time in Profile.',
                },
              ].map((o) => (
                <PressableScale
                  key={o.title}
                  onPress={() => setSample(o.v)}
                  style={{
                    flexDirection: 'row',
                    gap: space.lg,
                    padding: space.lg,
                    borderRadius: radius.lg,
                    marginBottom: space.md,
                    backgroundColor: sample === o.v ? colors.lavenderSoft : colors.surface,
                    borderWidth: 1.5,
                    borderColor: sample === o.v ? colors.lavenderInk : colors.border,
                  }}
                >
                  <Ionicons name={o.icon} size={22} color={colors.lavenderInk} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.subheading}>{o.title}</Text>
                    <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>{o.body}</Text>
                  </View>
                  <Ionicons name={sample === o.v ? 'radio-button-on' : 'radio-button-off'} size={20} color={colors.lavenderInk} />
                </PressableScale>
              ))}
            </>
          )}
        </FadeIn>

        <Button
          label={step === 4 ? 'Enter UniCircle' : 'Continue'}
          icon={step === 4 ? 'sparkles' : undefined}
          disabled={!canNext}
          onPress={() => (step === 4 ? finish() : setStep(step + 1))}
          style={{ marginTop: space.xl }}
        />
        {step === 4 ? (
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.md, fontSize: 13, lineHeight: 19 }]}>
            By continuing you confirm you’re 16 or over and agree to the{' '}
            <Text style={{ color: colors.blue, fontWeight: '600' }} onPress={() => router.push('/terms')} accessibilityRole="link">
              Community rules
            </Text>{' '}
            and{' '}
            <Text style={{ color: colors.blue, fontWeight: '600' }} onPress={() => router.push('/privacy')} accessibilityRole="link">
              Privacy policy
            </Text>
            .
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function NotAllowed() {
  return (
    <Text style={[type.caption, { color: colors.danger, marginTop: -space.md, marginBottom: space.md }]} accessibilityRole="alert">
      {NOT_ALLOWED}
    </Text>
  );
}
