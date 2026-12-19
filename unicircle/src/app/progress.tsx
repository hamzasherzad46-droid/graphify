import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Group, ListItem, PressableScale, Row, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { dueCards, sampleIds, useApp } from '@/store';
import { averageScore, cardLevels, focusByDay, focusWeeks, hm, niceTop, results, streakNow, type CardLevels, type DayMinutes, type Result } from '@/lib/progress';
import { useNow } from '@/lib/useNow';
import { colors, mode, radius, space, type } from '@/lib/theme';
import { DAY_NAMES, DAY_SHORT, fmtDate, isSameDay, weekday } from '@/lib/date';

/**
 * Progress: how studying is going, from what UniCircle already keeps. Headline numbers, focus time
 * over the last two weeks, recent quiz and mock exam scores, and how well flashcards are known.
 * Every chart's numbers can also be read as a list.
 */
export default function Progress() {
  const s = useApp();
  const now = useNow();
  const insets = useSafeAreaInsets();
  const skip = useMemo(() => sampleIds(), []);

  const days = focusByDay(s, now, 14);
  const weeks = focusWeeks(s, now);
  const list = results(s, skip);
  const avg = averageScore(list, now, 30);
  const avgBefore = averageScore(list, now, 60, 30);
  const cards = cardLevels(s, skip);
  const due = s.decks.filter((d) => !skip.has(d.id)).reduce((n, d) => n + dueCards(d), 0);
  const streak = streakNow(s, now);
  const nothing = !days.some((d) => d.minutes) && !list.length && !cards.total && !streak.days;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Progress" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingTop: space.md, paddingBottom: insets.bottom + 48 }}>
        {nothing ? (
          <Card style={{ marginHorizontal: space.xl, marginBottom: space.xl }}>
            <Text style={type.bodyStrong}>Your progress shows up here</Text>
            <Text style={[type.caption, { marginTop: 6, lineHeight: 21 }]}>
              Run a focus round, take a quiz or a mock exam, or review some flashcards, and you’ll see how it’s going over time.
            </Text>
            <Button label="Start a focus round" icon="timer-outline" small style={{ marginTop: space.lg, alignSelf: 'flex-start' }} onPress={() => router.push('/focus' as never)} />
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.xl }}>
          <Stat label="Study streak" value={`${streak.days} day${streak.days === 1 ? '' : 's'}`} note={streak.days && !streak.todayDone ? 'Study today to keep it going' : streak.todayDone ? 'You’ve studied today' : 'Study today to start one'} />
          <Stat label="Focus, last 7 days" value={hm(weeks.cur)} delta={weeks.cur || weeks.prev ? { by: weeks.cur - weeks.prev, words: (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${hm(Math.abs(n))} on the week before` } : undefined} />
          <Stat
            label="Average score, 30 days"
            value={avg == null ? '–' : `${avg}%`}
            note={avg == null ? 'No quizzes or mock exams yet' : undefined}
            delta={avg != null && avgBefore != null ? { by: avg - avgBefore, words: (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} points on the 30 days before` } : undefined}
          />
          <Stat label="Cards you know well" value={cards.total ? `${cards.known} of ${cards.total}` : '–'} note={cards.total ? (due ? `${due} due for review today` : 'None due for review today') : 'No flashcards yet'} />
        </View>

        <Block title="Focus time" sub="Minutes each day, last 14 days">
          <FocusChart days={days} now={now} />
        </Block>

        <Block title="Recent scores" sub="Quizzes and mock exams, newest first">
          <Scores list={list.slice(0, 6)} />
        </Block>

        <Block title="Flashcards" sub="How well you know your cards">
          <CardSplit c={cards} />
        </Block>
      </ScrollView>
    </View>
  );
}

function Block({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: space.xxl }}>
      <View style={{ paddingHorizontal: space.xl, marginBottom: space.md }}>
        <Text style={type.heading} accessibilityRole="header">
          {title}
        </Text>
        <Text style={[type.caption, { marginTop: 2 }]}>{sub}</Text>
      </View>
      {children}
    </View>
  );
}

/** A stat tile: label, value, and optionally how it compares with the period before. */
function Stat({ label, value, note, delta }: { label: string; value: string; note?: string; delta?: { by: number; words: (n: number) => string } }) {
  const up = delta && delta.by > 0;
  const down = delta && delta.by < 0;
  return (
    <View
      style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, minHeight: 112 }}
      accessible
      accessibilityLabel={`${label}: ${value}${delta ? `, ${delta.words(delta.by)}` : ''}${note ? `. ${note}` : ''}`}
    >
      <Text style={[type.caption, { fontSize: 14 }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={{ fontSize: 26, fontWeight: '700', color: colors.text, marginTop: 6, letterSpacing: -0.5 }}>{value}</Text>
      {delta ? (
        <Row gap={4} style={{ marginTop: 6, alignItems: 'flex-start' }}>
          <Ionicons name={up ? 'arrow-up' : down ? 'arrow-down' : 'remove'} size={14} color={up ? colors.success : down ? colors.warning : colors.textMuted} style={{ marginTop: 2 }} />
          <Text style={[type.caption, { fontSize: 13, lineHeight: 18, flex: 1 }]}>{delta.words(delta.by)}</Text>
        </Row>
      ) : note ? (
        <Text style={[type.caption, { fontSize: 13, lineHeight: 18, marginTop: 6 }]}>{note}</Text>
      ) : null}
    </View>
  );
}

/** "Show the numbers": the chart's values as a plain list. */
function NumbersToggle({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ alignSelf: 'flex-start', paddingVertical: 10, marginTop: space.sm }}>
      <Row gap={6}>
        <Ionicons name={open ? 'chevron-up' : 'list-outline'} size={16} color={colors.blue} />
        <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{open ? 'Hide the numbers' : 'Show the numbers'}</Text>
      </Row>
    </PressableScale>
  );
}

/** Focus minutes per day as thin columns on one baseline. Tap a day to read it. */
function FocusChart({ days, now }: { days: DayMinutes[]; now: Date }) {
  const max = Math.max(...days.map((d) => d.minutes));
  const [picked, setPicked] = useState(days.length - 1);
  const [table, setTable] = useState(false);
  if (!max) {
    return (
      <View style={{ paddingHorizontal: space.xl }}>
        <Text style={[type.caption, { lineHeight: 21 }]}>No focus rounds in the last 2 weeks.</Text>
        <Button label="Start a focus round" icon="timer-outline" small variant="secondary" style={{ marginTop: space.md, alignSelf: 'flex-start' }} onPress={() => router.push('/focus' as never)} />
      </View>
    );
  }
  const { top, step } = niceTop(max);
  const H = 150;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const d = days[picked];
  const dayWords = (x: Date) => (isSameDay(x, now) ? 'Today' : `${DAY_SHORT[weekday(x)]} ${x.getDate()}`);
  return (
    <View style={{ paddingHorizontal: space.xl }}>
      <Card style={{ paddingTop: space.md, paddingBottom: space.sm }}>
        <Text style={[type.caption, { marginBottom: space.sm }]} accessibilityLiveRegion="polite">
          <Text style={{ color: colors.text, fontWeight: '700' }}>{dayWords(d.date)}</Text> · {d.minutes ? `${hm(d.minutes)} focused` : 'no focus rounds'}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          {/* The plot, with hairline gridlines at clean steps. */}
          <View style={{ flex: 1, height: H }}>
            {ticks.map((t) => (
              <View key={t} style={{ position: 'absolute', left: 0, right: 0, bottom: (t / top) * H, height: 1, backgroundColor: colors.border }} />
            ))}
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
              {days.map((x, i) => {
                const h = x.minutes ? Math.max(3, (x.minutes / top) * H) : 0;
                const on = i === picked;
                return (
                  <Pressable
                    key={i}
                    onPress={() => setPicked(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`${DAY_NAMES[weekday(x.date)]} ${x.date.getDate()}: ${x.minutes ? hm(x.minutes) : 'no focus'}`}
                    accessibilityState={{ selected: on }}
                    style={{ flex: 1, height: H, justifyContent: 'flex-end', alignItems: 'center' }}
                  >
                    <View
                      style={{
                        width: '58%',
                        maxWidth: 16,
                        height: h,
                        backgroundColor: colors.blue,
                        opacity: on || picked < 0 ? 1 : 0.55,
                        borderTopLeftRadius: 4,
                        borderTopRightRadius: 4,
                      }}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
          {/* Minutes up the right-hand side. */}
          <View style={{ width: 34, height: H, marginLeft: 6 }} importantForAccessibility="no-hide-descendants">
            {ticks.map((t) => (
              <Text key={t} style={{ position: 'absolute', right: 0, bottom: (t / top) * H - 7, fontSize: 11, color: colors.textFaint, fontVariant: ['tabular-nums'] }}>
                {t === 0 ? '0' : step % 60 === 0 ? `${t / 60}h` : `${t}m`}
              </Text>
            ))}
          </View>
        </View>
        {/* Day letters along the bottom; today in bold. */}
        <View style={{ flexDirection: 'row', marginTop: 6, marginRight: 40 }} importantForAccessibility="no-hide-descendants">
          {days.map((x, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: isSameDay(x.date, now) ? colors.text : colors.textFaint, fontWeight: isSameDay(x.date, now) ? '700' : '500' }}>
              {DAY_SHORT[weekday(x.date)][0]}
            </Text>
          ))}
        </View>
      </Card>
      <NumbersToggle open={table} onPress={() => setTable((v) => !v)} />
      {table ? (
        <View style={{ marginTop: space.xs }}>
          {[...days].reverse().map((x) => (
            <Row key={x.date.toISOString()} style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={type.caption}>{isSameDay(x.date, now) ? 'Today' : fmtDate(x.date)}</Text>
              <Text style={[type.caption, { color: colors.text, fontVariant: ['tabular-nums'] }]}>{x.minutes ? hm(x.minutes) : '–'}</Text>
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Recent results as a meter list: name, a bar against 100%, and the figure. */
function Scores({ list }: { list: Result[] }) {
  if (!list.length)
    return (
      <View style={{ paddingHorizontal: space.xl }}>
        <Text style={[type.caption, { lineHeight: 21 }]}>No quiz or mock exam results yet. Take a quiz from a lecture, or sit a mock exam from Study.</Text>
      </View>
    );
  return (
    <Group>
      {list.map((r) => (
        <ListItem
          key={r.key}
          title={r.title}
          subtitle={`${r.kind === 'quiz' ? 'Quiz' : 'Mock exam'} · ${fmtDate(r.date)} · ${r.score} of ${r.total}`}
          onPress={() => router.push(r.url as never)}
          accessibilityLabel={`${r.kind === 'quiz' ? 'Quiz' : 'Mock exam'}: ${r.title}, ${fmtDate(r.date)}, ${r.score} of ${r.total}, ${r.pct} percent`}
          right={<Text style={[type.bodyStrong, { fontVariant: ['tabular-nums'], marginLeft: space.sm }]}>{r.pct}%</Text>}
          chevron={false}
          below={
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.blueSoft, marginTop: 8, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(0, Math.min(100, r.pct))}%`, height: 6, borderRadius: 3, backgroundColor: colors.blue }} />
            </View>
          }
        />
      ))}
    </Group>
  );
}

// One hue in three steps, validated for each mode: the least known sits nearest the background.
const RAMP = { light: ['#9AABFF', '#6A82FF', '#3D5BFF'], dark: ['#4F69F0', '#8B9DFF', '#C3CCFF'] };
const INK_DARK = '#0E1A3A';
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
/** White or near-black on a fill, whichever reads better. */
const inkOn = (hex: string) => ((1.05) / (lum(hex) + 0.05) >= (lum(hex) + 0.05) / (lum(INK_DARK) + 0.05) ? '#FFFFFF' : INK_DARK);

/** How well the cards are known, as one tall bar split into three, with a key. */
function CardSplit({ c }: { c: CardLevels }) {
  const [w, setW] = useState(0);
  if (!c.total)
    return (
      <View style={{ paddingHorizontal: space.xl }}>
        <Text style={[type.caption, { lineHeight: 21 }]}>No flashcards yet. Save a lecture’s notes and UniCircle makes a deck from them.</Text>
      </View>
    );
  const ramp = RAMP[mode === 'dark' ? 'dark' : 'light'];
  const parts = [
    { name: 'Still learning', n: c.learning, fill: ramp[0] },
    { name: 'Getting there', n: c.getting, fill: ramp[1] },
    { name: 'Know well', n: c.known, fill: ramp[2] },
  ];
  const shown = parts.filter((p) => p.n > 0);
  const gaps = (shown.length - 1) * 2;
  return (
    <View style={{ paddingHorizontal: space.xl }}>
      <View
        style={{ flexDirection: 'row', gap: 2, height: 28 }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={`${c.total} cards: ${parts.map((p) => `${p.name} ${p.n}, ${Math.round((p.n / c.total) * 100)} percent`).join('; ')}`}
      >
        {shown.map((p) => {
          const share = p.n / c.total;
          const label = `${Math.round(share * 100)}%`;
          // Only print the share where it fits with room to spare.
          const fits = w > 0 && (w - gaps) * share >= label.length * 8 + 14;
          return (
            <View key={p.name} style={{ flex: p.n, backgroundColor: p.fill, borderRadius: 4, justifyContent: 'center', paddingLeft: 7 }}>
              {fits ? <Text style={{ fontSize: 12, fontWeight: '700', color: inkOn(p.fill) }}>{label}</Text> : null}
            </View>
          );
        })}
      </View>
      <View style={{ marginTop: space.md, gap: 8 }} importantForAccessibility="no-hide-descendants">
        {parts.map((p) => (
          <Row key={p.name} gap={10}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: p.fill }} />
            <Text style={[type.caption, { flex: 1 }]}>{p.name}</Text>
            <Text style={[type.caption, { color: colors.text, fontVariant: ['tabular-nums'] }]}>
              {p.n} card{p.n === 1 ? '' : 's'}
            </Text>
          </Row>
        ))}
      </View>
    </View>
  );
}
