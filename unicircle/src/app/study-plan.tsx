import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, chosen, Empty, Group, IconButton, IconTile, ListItem, ProgressBar, Row, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { actions, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { DAY_NAMES, DAY_SHORT, fmtDate, weekday } from '@/lib/date';
import { DEFAULT_MAX, studyTime, type StudyItem, type StudyPlan } from '@/lib/study-number';
import { byDay, minutesToday, planNow, startBlock } from '@/lib/study-now';

const H = 92;
const MAXES = [120, 180, 240, 360, 480];

/** How the study number is made up: today in blocks, the week ahead, and the work behind it, all of it changeable. */
export default function StudyPlanScreen() {
  const s = useApp();
  const now = useNow();
  const insets = useSafeAreaInsets();
  const p = planNow(s, now);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Study plan" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 64, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        {p ? (
          <>
            <Hero p={p} now={now} />
            {p.blocks.length ? <Blocks p={p} /> : null}
            {p.items.length ? <Week p={p} now={now} /> : null}
            {p.items.length ? <Work p={p} now={now} /> : null}
          </>
        ) : (
          <Empty flush icon="document-text-outline" title="Nothing to plan yet" body="Add a deadline or an exam. You’ll get one number: how long to study today so nothing gets crammed." action="Add a deadline" onAction={() => router.push({ pathname: '/add', params: { type: 'assignment' } })} />
        )}
        <Habits />
      </ScrollView>
    </View>
  );
}

const Head = ({ children, right }: { children: string; right?: string }) => (
  <Row style={{ marginTop: space.xxl, marginBottom: space.md, justifyContent: 'space-between' }}>
    <Text style={type.heading} accessibilityRole="header">
      {children}
    </Text>
    {right ? <Text style={type.caption}>{right}</Text> : null}
  </Row>
);

function words(p: StudyPlan, now: Date): string {
  const left = minutesToday(p);
  if (p.short) {
    const { item, minutes, max } = p.short;
    return `${item.title} needs ${studyTime(minutes)} more than there’s time for ${byDay(item.due, now)}. ${max ? `Up to ${studyTime(max)} a day would do it.` : 'Check its hours below, cut it down, or ask for an extension now.'}`;
  }
  if (p.dayOff && !left) return `It’s your day off, and everything still fits.${p.tomorrow ? ` ${studyTime(p.tomorrow)} tomorrow.` : ''}`;
  if (!left && p.done) return `That’s today done. ${p.tomorrowIfDone ? `Tomorrow is ${studyTime(p.tomorrowIfDone)}.` : 'Nothing needed tomorrow.'}`;
  if (!left && p.late) return `It’s late. Rest, and it’s ${studyTime(p.tomorrow)} tomorrow.`;
  if (!left) return 'Nothing is close enough to need work today.';
  if (!p.left) return 'Just your flashcards today. Nothing else is close enough to need work.';
  const x = p.pinch!;
  const days = p.tomorrow > p.steady ? ` Skip today and it’s ${studyTime(p.tomorrow)} a day from tomorrow.` : '';
  return `Do this each day and everything’s ready in time, starting with ${x.title} ${byDay(x.due, now)}.${days}${p.usesDaysOff ? ' It needs one of your days off.' : ''}`;
}

function Hero({ p, now }: { p: StudyPlan; now: Date }) {
  const left = minutesToday(p);
  const value = left ? studyTime(left) : p.done ? 'Done' : p.dayOff ? 'Day off' : p.late ? 'Rest' : 'Free';
  const size = value.length > 6 ? 54 : 64;
  return (
    <View>
      <Text style={[type.micro, { color: p.short ? colors.danger : colors.blue }]}>Study today</Text>
      <Text style={{ fontSize: size, lineHeight: size + 10, fontWeight: '800', letterSpacing: -2.5, color: p.short ? colors.danger : colors.text, fontVariant: ['tabular-nums'], marginTop: space.xs }}>{value}</Text>
      <Text style={type.body}>{words(p, now)}</Text>
      {p.done > 0 && p.target > 0 ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={Math.min(1, p.done / p.target)} color={colors.blue} track={colors.surfaceAlt} height={6} />
          <Text style={[type.caption, { marginTop: 6 }]}>
            {studyTime(p.done)} of today’s {studyTime(p.target)} done
          </Text>
        </View>
      ) : null}
      {left ? <Button label={`Start ${p.blocks[0].kind === 'cards' ? 'your flashcards' : p.blocks[0].sub}`} icon="play" variant="accent" style={{ marginTop: space.xl }} onPress={() => startBlock(p.blocks[0])} /> : null}
    </View>
  );
}

function Blocks({ p }: { p: StudyPlan }) {
  const s = useApp();
  return (
    <>
      <Head>Today</Head>
      <Group style={{ marginHorizontal: 0 }}>
        {p.blocks.map((b) => {
          const color = s.modules.find((m) => m.id === b.item?.moduleId)?.color;
          return (
            <ListItem
              key={b.key}
              eyebrow={`${b.from ? `${b.from} · ` : ''}${studyTime(b.minutes)}`}
              eyebrowColor={colors.blue}
              title={b.title}
              subtitle={b.sub}
              left={<IconTile icon={b.kind === 'cards' ? 'layers-outline' : b.item?.kind === 'exam' ? 'school-outline' : 'document-text-outline'} color={color} bg={color ? `${color}1A` : undefined} />}
              right={<IconTile icon="play" size={36} color={colors.blue} bg={colors.blueSoft} />}
              chevron={false}
              onPress={() => startBlock(b)}
              accessibilityLabel={`Start ${b.title}, ${b.sub}, ${studyTime(b.minutes)}`}
            />
          );
        })}
      </Group>
    </>
  );
}

/** The next seven days, if each one's amount gets done. Tap a day to read it. */
function Week({ p, now }: { p: StudyPlan; now: Date }) {
  const [picked, setPicked] = useState(0);
  const top = Math.max(60, ...p.week.map((d) => d.minutes));
  const day = p.week[picked];
  const due = p.items.filter((x) => x.days === picked);
  const name = picked === 0 ? 'Today' : picked === 1 ? 'Tomorrow' : DAY_NAMES[weekday(day.date)];
  return (
    <>
      <Head>The week ahead</Head>
      <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md }}>
        <Text style={type.bodyStrong} accessibilityLiveRegion="polite">
          {name}: {day.minutes ? studyTime(day.minutes) : day.off ? 'day off' : 'nothing needed'}
        </Text>
        <Text style={type.caption} numberOfLines={2}>
          {due.length ? due.map((x) => `${x.title} ${x.kind === 'exam' ? 'on the day' : 'due'}`).join(', ') : 'Nothing due'}
        </Text>
        <View style={{ flexDirection: 'row', height: H + 20, marginTop: space.md, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          {p.week.map((d, i) => {
            const on = i === picked;
            const h = d.minutes ? Math.max(4, Math.round((d.minutes / top) * H)) : 0;
            return (
              <Pressable
                key={i}
                onPress={() => setPicked(i)}
                accessibilityRole="button"
                {...chosen(on)}
                accessibilityLabel={`${i === 0 ? 'Today' : DAY_NAMES[weekday(d.date)]}: ${d.minutes ? studyTime(d.minutes) : d.off ? 'day off' : 'nothing needed'}${p.items.some((x) => x.days === i) ? ', something due' : ''}`}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}
              >
                {p.items.some((x) => x.days === i) ? <Ionicons name="flag" size={13} color={colors.textMuted} style={{ marginBottom: 4 }} /> : null}
                <View style={{ width: 22, height: h, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.blue, opacity: on ? 1 : 0.45 }} />
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 6 }} aria-hidden>
          {p.week.map((d, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 13, fontWeight: i === picked ? '700' : '400', color: i === picked ? colors.text : colors.textMuted }}>
              {DAY_SHORT[weekday(d.date)]}
            </Text>
          ))}
        </View>
      </View>
      <Row gap={6} style={{ marginTop: space.sm }}>
        <Ionicons name="flag" size={13} color={colors.textMuted} />
        <Text style={type.caption}>Something’s due that day</Text>
      </Row>
    </>
  );
}

const hours = (min: number) => (min < 60 ? `${Math.max(5, Math.round(min / 5) * 5)} min` : `${Math.round(min / 30) / 2}h`);

/** Everything behind the number. Tap one to say how much is really left. */
function Work({ p, now }: { p: StudyPlan; now: Date }) {
  const [open, setOpen] = useState<string | null>(null);
  const total = p.items.reduce((t, x) => t + x.left, 0);
  return (
    <>
      <Head right={`About ${hours(total)}`}>What’s left to do</Head>
      <Group style={{ marginHorizontal: 0 }}>
        {p.items.map((x) => (
          <View key={x.id}>
            <ListItem
              eyebrow={x.days < 0 ? 'Overdue' : x.days === 0 ? 'Due today' : x.days === 1 ? 'Due tomorrow' : `${x.kind === 'exam' ? 'On' : 'Due'} ${fmtDate(x.due)}`}
              eyebrowColor={x.days <= 1 ? colors.danger : x.days <= 7 ? colors.warning : colors.textMuted}
              title={x.title}
              subtitle={`About ${hours(x.left)} left · ${x.guess ? 'our guess' : 'you said'}`}
              right={<Ionicons name={open === x.id ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textFaint} />}
              chevron={false}
              onPress={() => setOpen(open === x.id ? null : x.id)}
              accessibilityLabel={`${x.title}, about ${hours(x.left)} left. ${open === x.id ? 'Close' : 'Change it'}`}
            />
            {open === x.id ? <Change x={x} now={now} /> : null}
          </View>
        ))}
      </Group>
      <Text style={[type.caption, { marginTop: space.sm }]}>Time on the focus timer comes off by itself, and so do steps you tick off.</Text>
    </>
  );
}

function Change({ x }: { x: StudyItem; now: Date }) {
  const step = x.left >= 600 ? 120 : x.left > 120 ? 60 : 30;
  const set = (min: number) => actions.setWorkLeft(x.kind, x.id, Math.max(30, Math.round(min / 30) * 30));
  return (
    <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
      <Row style={{ justifyContent: 'space-between' }} gap={space.md}>
        <Text style={[type.caption, { flex: 1 }]}>How much is left?</Text>
        <Row gap={space.sm}>
          <IconButton icon="remove" label={`Less time for ${x.title}`} size={44} onPress={() => set(x.left - step)} />
          <Text style={[type.subheading, { minWidth: 58, textAlign: 'center', fontVariant: ['tabular-nums'] }]} accessibilityLiveRegion="polite">
            {hours(x.left)}
          </Text>
          <IconButton icon="add" label={`More time for ${x.title}`} size={44} onPress={() => set(x.left + step)} />
        </Row>
      </Row>
      <Row gap={8} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
        <Button label="Open it" small variant="secondary" onPress={() => router.push(x.url as never)} />
        {x.kind === 'coursework' ? (
          <Button
            label="I’ve handed it in"
            small
            variant="ghost"
            onPress={() => {
              actions.updateAssignment(x.id, (a) => ({ ...a, submitted: true }));
              showToast({ title: 'Handed in', body: `${x.title} is off your plan.`, action: { label: 'Undo', onPress: () => actions.updateAssignment(x.id, (a) => ({ ...a, submitted: false })) } }, 4500);
            }}
          />
        ) : null}
        {!x.guess ? <Button label="Use our guess" small variant="ghost" onPress={() => actions.setWorkLeft(x.kind, x.id)} /> : null}
      </Row>
    </View>
  );
}

/** The most in a day, days off and holidays. */
function Habits() {
  const s = useApp();
  const max = s.studyPrefs?.max || DEFAULT_MAX;
  const off = s.studyPrefs?.off || [];
  const options = MAXES.includes(max) ? MAXES : [...MAXES, max].sort((a, b) => a - b);
  const pill = (on: boolean) => ({ flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: on ? colors.navy : colors.surface, borderWidth: 1, borderColor: on ? colors.navy : colors.border });
  return (
    <>
      <Head>How you like to study</Head>
      <Text style={[type.caption, { marginBottom: space.sm, fontWeight: '600' }]}>The most in a day</Text>
      <Row gap={6}>
        {options.map((m) => (
          <Pressable key={m} onPress={() => actions.setStudyPrefs({ max: m })} accessibilityRole="radio" {...chosen(m === max, 'radio')} accessibilityLabel={`Up to ${m / 60} hours a day`} style={pill(m === max)}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: m === max ? colors.white : colors.text }}>{studyTime(m)}</Text>
          </Pressable>
        ))}
      </Row>
      <Text style={[type.caption, { marginTop: space.lg, marginBottom: space.sm, fontWeight: '600' }]}>Days off</Text>
      <Row gap={6}>
        {DAY_SHORT.map((d, i) => {
          const on = off.includes(i);
          return (
            <Pressable
              key={d}
              onPress={() => {
                if (!on && off.length >= 5) return showToast({ title: 'Keep at least two days for studying', icon: 'information-circle-outline', quiet: true });
                actions.setStudyPrefs({ off: on ? off.filter((x) => x !== i) : [...off, i].sort() });
              }}
              accessibilityRole="checkbox"
              {...chosen(on, 'checkbox')}
              accessibilityLabel={`${DAY_NAMES[i]} off`}
              style={pill(on)}
            >
              <Text style={{ fontSize: 14, fontWeight: '600', color: on ? colors.white : colors.text }}>{d}</Text>
            </Pressable>
          );
        })}
      </Row>
      <Group style={{ marginHorizontal: 0, marginTop: space.lg }}>
        <ListItem title="Holidays" subtitle="Pause your weekly classes" left={<IconTile icon="airplane-outline" />} onPress={() => router.push('/breaks' as never)} />
        <ListItem title="Study reminders" subtitle="At most one a day, when you’re free" left={<IconTile icon="notifications-outline" />} onPress={() => router.push('/notifications')} />
      </Group>
    </>
  );
}
