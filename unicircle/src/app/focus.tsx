import { useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, Empty, Group, IconTile, ListItem, Ring, Row, Segmented, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { useApp } from '@/store';
import { confirm } from '@/lib/confirm';
import { fmtTime, isSameDay, relativeDay } from '@/lib/date';
import { usePrefs } from '@/lib/push';
import { showToast } from '@/lib/toast';
import { LENGTHS, ROUNDS, clock, focusTotals, focusedMs, hoursAndMinutes, leftMs, pauseTimer, phaseLength, resumeTimer, skipBreak, startFocus, stopTimer, useSecond, type LengthLabel } from '@/lib/focus';
import { colors, radius, space, type } from '@/lib/theme';

const ANY = 'any';

/** The focus timer: rounds of focus with short breaks, and a longer break after every fourth. */
export default function Focus() {
  const s = useApp();
  const now = useSecond();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const scroll = useRef<ScrollViewInstance>(null);
  const ring = Math.min(248, useWindowDimensions().width - 96);
  const t = s.timer;
  const [length, setLength] = useState<LengthLabel>(() => LENGTHS.find((l) => l.focus === t?.focusMin)?.label ?? LENGTHS[0].label);
  const [moduleId, setModuleId] = useState<string>(t?.moduleId ?? ANY);
  const len = LENGTHS.find((l) => l.label === length) ?? LENGTHS[0];

  const running = !!t && t.phase !== 'ready';
  const paused = t?.pausedLeft != null;
  const left = t && running ? leftMs(t, now) : len.focus * 60_000;
  const progress = t && running ? 1 - left / phaseLength(t) : 0;
  const mod = s.modules.find((m) => m.id === (t ? t.moduleId : moduleId === ANY ? undefined : moduleId));
  // Started from the study plan: the coursework or exam it's for.
  const task = t?.taskId ? (s.assignments.find((a) => a.id === t.taskId) ?? s.exams.find((e) => e.id === t.taskId))?.title : undefined;
  const ringColor = !t || t.phase === 'focus' ? colors.blue : t.phase === 'ready' ? colors.lavender : colors.success;
  const phaseWords = !t
    ? 'Ready to focus'
    : t.phase === 'focus'
      ? `Focus · round ${t.round} of ${ROUNDS}`
      : t.phase === 'short'
        ? 'Short break'
        : t.phase === 'long'
          ? 'Long break'
          : `Round ${t.round} of ${ROUNDS} next`;
  // Rounds finished in this set of four.
  const done = !t ? 0 : t.phase === 'focus' ? t.round - 1 : t.phase === 'ready' ? (t.round - 1) % ROUNDS : t.round;

  const start = () => {
    // The next round carries on with the same piece of work.
    const same = t?.taskId && (moduleId === ANY || moduleId === t.moduleId) ? t : undefined;
    startFocus({ focusMin: len.focus, breakMin: len.short, longBreakMin: len.long, moduleId: same?.moduleId ?? (moduleId === ANY ? undefined : moduleId), taskId: same?.taskId });
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const end = () => {
    if (!t) return;
    if (t.phase !== 'focus') return stopTimer();
    const mins = Math.floor(focusedMs(t, Date.now()) / 60_000);
    confirm('End this round?', mins >= 1 ? `The ${mins} minute${mins === 1 ? '' : 's'} you’ve done will be saved.` : 'Less than a minute done, so nothing will be saved.', 'End round', () => {
      const saved = stopTimer();
      if (saved) showToast({ title: `${saved} minute${saved === 1 ? '' : 's'} saved`, body: 'Ended early, but it all counts.', icon: 'timer-outline', quiet: true });
    });
  };

  const totals = focusTotals(s, new Date(now));
  const recent = [...(s.focus || [])].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 6);
  const forWhat = (f: { moduleId?: string; taskId?: string }) => (f.taskId ? (s.assignments.find((a) => a.id === f.taskId) ?? s.exams.find((e) => e.id === f.taskId))?.title : undefined) ?? s.modules.find((m) => m.id === f.moduleId)?.name;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Focus timer" onClose={goBack} />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <Card tone="navy" style={{ alignItems: 'center', paddingVertical: space.xxl }}>
          <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
            <Ring value={progress} size={ring} label=" " color={ringColor} dark />
            <View style={{ position: 'absolute', alignItems: 'center', width: ring * 0.68 }} accessible accessibilityLabel={`${phaseWords}. ${Math.ceil(left / 60_000)} minutes left${paused ? ', paused' : ''}`}>
              <Text style={[type.micro, { color: 'rgba(255,255,255,0.7)', textAlign: 'center' }]} numberOfLines={2}>
                {phaseWords}
              </Text>
              <Text style={{ fontSize: ring < 230 ? 44 : 52, lineHeight: ring < 230 ? 52 : 60, fontWeight: '800', color: colors.white, fontVariant: ['tabular-nums'], letterSpacing: -1.5, marginTop: 2 }}>
                {t?.phase === 'ready' ? clock(t.focusMin * 60_000) : clock(left)}
              </Text>
              <Text style={[type.caption, { color: 'rgba(255,255,255,0.75)', textAlign: 'center' }]} numberOfLines={1}>
                {paused ? 'Paused' : (t?.phase === 'focus' || t?.phase === 'ready' ? task : undefined) ?? mod?.name ?? (t?.phase === 'short' || t?.phase === 'long' ? 'Stretch, drink some water' : ' ')}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }} accessible accessibilityLabel={`${done} of ${ROUNDS} rounds done`}>
            {Array.from({ length: ROUNDS }).map((_, i) => (
              <View key={i} style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: i < done ? colors.white : 'rgba(255,255,255,0.2)' }} />
            ))}
          </View>
          <Row gap={space.sm} style={{ marginTop: space.xl, flexWrap: 'wrap', justifyContent: 'center' }}>
            {!t ? (
              <Button label="Start focus" icon="play" variant="accent" onPress={start} />
            ) : t.phase === 'ready' ? (
              <>
                <Button label={`Start round ${t.round}`} icon="play" variant="accent" onPress={start} />
                <Button label="Finish" variant="light" onPress={() => stopTimer()} />
              </>
            ) : t.phase === 'focus' ? (
              <>
                {paused ? <Button label="Resume" icon="play" variant="accent" onPress={resumeTimer} /> : <Button label="Pause" icon="pause" variant="accent" onPress={pauseTimer} />}
                <Button label="End" variant="light" onPress={end} />
              </>
            ) : (
              <>
                <Button label="Skip break" icon="play-skip-forward" variant="accent" onPress={skipBreak} />
                <Button label="End" variant="light" onPress={end} />
              </>
            )}
          </Row>
        </Card>

        {!running ? (
          <>
            <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Round length</Text>
            <Segmented options={LENGTHS.map((l) => l.label)} value={length} onChange={setLength} />
            <Text style={[type.caption, { marginTop: space.sm }]}>
              {len.focus} minutes of focus, {len.short}-minute breaks, and {len.long} minutes off after {ROUNDS} rounds.
            </Text>
            {s.modules.length ? (
              <>
                <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Working on</Text>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  <Chip label="Anything" active={moduleId === ANY} onPress={() => setModuleId(ANY)} />
                  {s.modules.map((m) => (
                    <Chip key={m.id} label={m.name} color={m.color} active={moduleId === m.id} onPress={() => setModuleId(m.id)} />
                  ))}
                </Row>
              </>
            ) : null}
          </>
        ) : null}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Your focus</Text>
        <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
          {[
            ['Today', hoursAndMinutes(totals.todayMinutes)],
            ['Last 7 days', hoursAndMinutes(totals.weekMinutes)],
            ['Rounds today', String(totals.todaySessions)],
          ].map(([label, value]) => (
            <View key={label} style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md }} accessible accessibilityLabel={`${label}: ${value}`}>
              <Text style={[type.subheading, { fontVariant: ['tabular-nums'] }]} numberOfLines={1} adjustsFontSizeToFit>
                {value}
              </Text>
              <Text style={[type.caption, { marginTop: 2, fontSize: 14, lineHeight: 19 }]} numberOfLines={2}>
                {label}
              </Text>
            </View>
          ))}
        </Row>

        {recent.length ? (
          <Group style={{ marginHorizontal: 0, marginTop: space.lg }}>
            {recent.map((f) => {
              const at = new Date(f.endedAt);
              return (
                <ListItem
                  key={f.id}
                  title={forWhat(f) ?? 'Focus'}
                  subtitle={`${f.minutes} min · ${isSameDay(at, new Date(now)) ? fmtTime(at) : relativeDay(f.endedAt)}${f.completed ? '' : ' · ended early'}`}
                  left={<IconTile icon={f.completed ? 'checkmark-circle-outline' : 'timer-outline'} />}
                />
              );
            })}
          </Group>
        ) : (
          <View style={{ marginTop: space.lg }}>
            <Empty flush icon="timer-outline" title="No focus rounds yet" body="Each round you finish is saved here and counts towards your study streak." />
          </View>
        )}

        {!s.pushOn ? (
          <Group style={{ marginHorizontal: 0, marginTop: space.xl }}>
            <ListItem title="Get told when a round ends" subtitle="Even with UniCircle closed" left={<IconTile icon="notifications-outline" />} onPress={() => router.push('/notifications')} />
          </Group>
        ) : !prefs.focus ? (
          <Text style={[type.caption, { marginTop: space.xl }]}>Focus timer notifications are off. You can turn them on in Profile → Notifications.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
