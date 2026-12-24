/** The two numbers at the top of Today: what's safe to spend, and how long to study. */
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from './ui';
import { useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { colors, radius, space, type } from '@/lib/theme';
import { gbp, gbpp, landsOn, onDay } from '@/lib/money';
import { roundSafe, safePlan } from '@/lib/safe-spend';
import { hhmm } from '@/lib/classes';
import { gapNow, studyTime, type StudyPlan } from '@/lib/study-number';
import { byDay, minutesToday, planNow, startBlock } from '@/lib/study-now';

interface Look {
  value: string;
  line: string;
  /** Something's wrong: the number and label turn red. */
  bad?: boolean;
  faint?: boolean;
  button: string;
  onButton: () => void;
  open: () => void;
}

function Tile({ label, tint, look }: { label: string; tint: string; look: Look }) {
  const wide = useWindowDimensions().width;
  // The big number always fits on one line, whatever the phone.
  const narrow = wide < 360;
  const pad = narrow ? 12 : space.md;
  const room = (Math.min(wide, 640) - space.xl * 2 - space.sm) / 2 - pad * 2;
  const size = Math.min(38, Math.floor(room / (look.value.length * 0.6)));
  const tone = look.bad ? colors.danger : tint;
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: pad, justifyContent: 'space-between' }}>
      <Pressable onPress={look.open} accessibilityRole="button" accessibilityLabel={`${label}: ${look.value}. ${look.line}`}>
        <Text style={[type.micro, { color: tone, fontSize: narrow ? 11 : 12.5, letterSpacing: narrow ? 0.1 : 0.5 }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ fontSize: size, lineHeight: 46, fontWeight: '800', letterSpacing: size * -0.035, color: look.bad ? colors.danger : look.faint ? colors.textFaint : colors.text, fontVariant: ['tabular-nums'], marginTop: 2 }} numberOfLines={1}>
          {look.value}
        </Text>
        <Text style={[type.caption, { fontSize: 14, lineHeight: 19, minHeight: 38 }]} numberOfLines={3}>
          {look.line}
        </Text>
      </Pressable>
      <Button label={look.button} small variant="secondary" onPress={look.onButton} style={{ marginTop: space.md, alignSelf: 'stretch', paddingHorizontal: 6 }} />
    </View>
  );
}

function moneyLook(s: ReturnType<typeof useApp>, now: Date): Look {
  const p = safePlan(s.money, now);
  const open = () => router.push('/money');
  if (!p.ready) {
    const setup = () => router.push('/money/setup');
    return { value: '£?', faint: true, line: p.missing === 'end' ? 'Add when money next comes in' : 'What’s left after rent, bills and food', button: 'Set it up', onButton: setup, open: setup };
  }
  // An old balance makes the number a guess, so the tile says so and the button fixes it.
  const old = p.position.age >= 5;
  const base = { value: gbpp(roundSafe(p.left)), button: old ? 'Update' : 'Add spend', onButton: () => router.push((old ? '/money/balance' : '/money/spend') as never), open };
  if (p.short?.waiting) return { ...base, line: `Hold off until ${landsOn(p.short.waiting)}` };
  if (p.short) return { ...base, bad: true, line: `${gbp(Math.ceil(p.short.amount))} short for food and bills` };
  if (p.over) return { ...base, bad: true, line: `${gbpp(p.over)} over.${p.tomorrow === null ? '' : ` Tomorrow: ${gbpp(roundSafe(p.tomorrow))}`}` };
  if (old) return { ...base, faint: true, line: `Your balance is ${p.position.age} days old. Still right?` };
  if (p.spent) return { ...base, line: `of ${gbpp(roundSafe(p.allowance))} today` };
  return { ...base, line: `a day until ${onDay(p.pinch.bill ? p.pinch.day : (p.pinch.before?.day ?? p.pinch.day))}` };
}

function studyLook(s: ReturnType<typeof useApp>, p: StudyPlan | null, now: Date): Look {
  const hasWork = s.assignments.length + s.exams.length > 0;
  const open = () => router.push('/study-plan' as never);
  if (!p) {
    const add = () => router.push({ pathname: '/add', params: { type: 'assignment' } });
    return { value: hasWork ? 'Clear' : '?h', faint: !hasWork, line: hasWork ? 'Nothing due that needs work' : 'Add a deadline to get your number', button: 'Add one', onButton: add, open: hasWork ? open : add };
  }
  const left = minutesToday(p);
  const first = p.blocks[0];
  const plan = { button: 'See plan', onButton: open, open };
  if (left > 0) {
    const go = { value: studyTime(left), button: 'Start', onButton: () => startBlock(first), open };
    if (p.short) return { ...go, bad: true, line: `${p.short.item.title} won’t fit ${byDay(p.short.item.due, now)}` };
    const what = first.kind === 'cards' ? first.title : first.sub;
    // A free gap before the next class is the best time there is, so say so.
    const gap = gapNow(s, now);
    if (gap?.before && gap.end - gap.start >= 15) return { ...go, line: `Free until ${hhmm(gap.end)}: ${what}` };
    return { ...go, line: p.done ? `${studyTime(p.done)} done. Next: ${what}` : first.item ? `${what}, ${byDay(first.item.due, now)}` : `${what} first` };
  }
  if (p.done > 0 && p.target > 0) return { ...plan, value: 'Done', line: `${studyTime(p.done)} today. ${p.tomorrowIfDone ? `Tomorrow: ${studyTime(p.tomorrowIfDone)}` : 'Nothing tomorrow'}` };
  if (p.late) return { ...plan, value: 'Rest', line: `Tomorrow: ${studyTime(p.tomorrow)}` };
  if (p.dayOff) return { ...plan, value: 'Day off', line: 'Everything still fits' };
  return { ...plan, value: 'Free', line: `${p.items[0]?.title ?? 'Nothing'} can wait` };
}

export function TodayNumbers() {
  const s = useApp();
  const now = useNow();
  const p = planNow(s, now);
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'stretch' }}>
      <Tile label="Safe to spend" tint={colors.success} look={moneyLook(s, now)} />
      <Tile label="Study today" tint={colors.blue} look={studyLook(s, p, now)} />
    </View>
  );
}
