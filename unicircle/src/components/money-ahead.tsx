/** The parts of Money that look ahead: can I afford it, food week by week, what's coming, and the sum. */
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, chosen, Group, IconTile, ListItem, PressableScale, Row, Section } from './ui';
import { MoneyInput, toPounds } from './money';
import { canAfford, comingUp, type Pace, roundSafe, type SafePlan, weeksAhead } from '@/lib/safe-spend';
import { flowIcon, gbp, gbpp, lands, landsOn, onDay, yourFlow } from '@/lib/money';
import { colors, space, type } from '@/lib/theme';
import type { Money } from '@/data/types';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** A daily amount or a limit, always rounded down. */
const safe = (n: number) => gbpp(roundSafe(n));

/** Type any price, get a straight answer. */
export function Afford({ m, p, now }: { m: Money; p: SafePlan; now: Date }) {
  const [text, setText] = useState('');
  const amount = toPounds(text);
  const a = amount ? canAfford(m, now, amount) : null;
  const daily = p.over ? (p.tomorrow ?? 0) : p.allowance;
  const wait = a?.wait ? ` Wait until ${landsOn(a.wait)} and you’re fine.` : '';
  let look: { icon: 'checkmark-circle' | 'alert-circle' | 'close-circle'; color: string; title: string; body: string } | null = null;
  if (a?.answer === 'yes') {
    look = { icon: 'checkmark-circle', color: colors.success, title: 'Yes', body: `It fits in today. You’ll have ${safe(p.left - amount)} left for the rest of the day.` };
  } else if (a?.answer === 'tight') {
    look = { icon: 'alert-circle', color: colors.warning, title: 'Yes, but you’ll feel it', body: a.then === null ? `It uses most of the ${safe(a.most)} you have left.` : `It takes you from ${safe(daily)} a day down to ${safe(a.then)}. Food and bills are still covered.${wait}` };
  } else if (a) {
    look = {
      icon: 'close-circle',
      color: colors.danger,
      title: p.short?.waiting ? 'Not yet' : 'No',
      body: p.short?.waiting ? `Hold off until ${landsOn(p.short.waiting)}.` : p.short ? `You’re already ${gbp(Math.ceil(p.short.amount))} short for food and bills.${wait}` : `You’d run out of money for food and bills on ${onDay(a.outOn!)}. ${a.most >= 1 ? `The very most you could spend is ${safe(a.most)}.` : ''}${wait}`,
    };
  }
  return (
    <Section title="Can I afford it?">
      <View style={{ paddingHorizontal: space.xl }}>
        <Card>
          <Row gap={space.md} style={{ justifyContent: 'space-between' }}>
            <Text style={[type.body, { flex: 1 }]}>It costs</Text>
            <MoneyInput value={text} onChange={setText} width={136} label="What does it cost, in pounds" />
          </Row>
          {look ? (
            <View accessibilityLiveRegion="polite" style={{ marginTop: space.lg }}>
              <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
                <Ionicons name={look.icon} size={24} color={look.color} />
                <View style={{ flex: 1 }}>
                  <Text style={type.subheading}>{look.title}</Text>
                  <Text style={[type.caption, { marginTop: 2, color: colors.text }]}>{look.body.trim()}</Text>
                </View>
              </Row>
              {a!.answer !== 'no' ? (
                <Button label="I bought it" small variant="secondary" style={{ marginTop: space.lg }} onPress={() => (setText(''), router.push({ pathname: '/money/spend', params: { amount: String(amount) } }))} />
              ) : null}
            </View>
          ) : null}
        </Card>
      </View>
    </Section>
  );
}

const H = 96;
/** Is there still money for food in week 10? The least in the account each week, living on the number. */
export function FoodWeeks({ m, p, now }: { m: Money; p: SafePlan; now: Date }) {
  const weeks = weeksAhead(m, now);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  // On payday, before the money's confirmed, there's nothing useful to say about the weeks after it.
  if (weeks.length < 2 || p.short?.waiting) return null;
  const floor = p.why.keep - p.why.overdraft;
  const bad = weeks.findIndex((w) => !w.covered);
  const tightest = weeks.reduce((lo, w, i) => (w.low < weeks[lo].low ? i : lo), 0);
  const at = picked !== null && picked < weeks.length ? picked : bad >= 0 ? bad : tightest;
  const cur = weeks[at];
  const max = Math.max(1, ...weeks.map((w) => w.low - floor));
  const say = (i: number) => {
    const w = weeks[i];
    if (!w.covered) return 'not enough for food and bills';
    return `${gbp(Math.floor(w.low + 0.02))} left at the lowest point`;
  };
  const wide = weeks.length > 13;
  const bars = (
    <View style={wide ? { width: weeks.length * 30 } : { flex: 1 }}>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {weeks.map((w, i) => (
          <Pressable key={w.no} onPress={() => setPicked(i)} accessibilityRole="button" accessibilityLabel={`Week ${w.no}: ${say(i)}`} {...chosen(i === at)} style={{ flex: 1, height: H, alignItems: 'center', justifyContent: 'flex-end' }}>
            {w.covered ? (
              <View style={{ width: '56%', maxWidth: 24, height: Math.max(4, ((w.low - floor) / max) * (H - 8)), backgroundColor: colors.blue, opacity: i === at ? 1 : 0.45, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            ) : (
              <Ionicons name="close" size={16} color={colors.danger} style={{ marginBottom: 2 }} />
            )}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 6 }} aria-hidden>
        {weeks.map((w, i) => (
          <Text key={w.no} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: i === at ? colors.text : colors.textMuted, fontWeight: i === at ? '700' : '500' }}>
            {w.no}
          </Text>
        ))}
      </View>
    </View>
  );
  return (
    <Section title={bad >= 0 ? `Food runs out in week ${bad + 1}` : `Food is covered for all ${weeks.length} weeks`}>
      <View style={{ paddingHorizontal: space.xl }}>
        <Card>
          <Text style={type.bodyStrong}>
            Week {cur.no}
            {cur.no === 1 ? ', starting today' : ''}
          </Text>
          <Text style={[type.caption, { marginBottom: space.md }]}>
            {onDay(cur.from)} to {onDay(cur.to)} · {say(at)}
          </Text>
          {wide ? (
            // A long plan scrolls sideways, and opens where the highlighted week is.
            <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroller.current?.scrollTo({ x: Math.max(0, at * 30 - 130), animated: false })}>
              {bars}
            </ScrollView>
          ) : (
            bars
          )}
          <Text style={[type.caption, { marginTop: space.md }]}>The least you’d have in your account each week, if you {p.short ? 'only buy food and pay bills' : 'spend your number every day'}.</Text>
        </Card>
        <PressableScale onPress={() => setTable((v) => !v)} accessibilityRole="button" aria-expanded={table} style={{ alignSelf: 'flex-start', paddingVertical: 10, marginTop: space.sm }}>
          <Row gap={6}>
            <Ionicons name={table ? 'chevron-up' : 'list-outline'} size={16} color={colors.blue} />
            <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{table ? 'Hide the numbers' : 'Show the numbers'}</Text>
          </Row>
        </PressableScale>
        {table
          ? weeks.map((w, i) => (
              <Row key={w.no} style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Text style={type.caption}>
                  Week {w.no}, from {onDay(w.from)}
                </Text>
                <Text style={[type.caption, { color: w.covered ? colors.text : colors.danger, flexShrink: 1, textAlign: 'right' }]}>{cap(say(i))}</Text>
              </Row>
            ))
          : null}
      </View>
    </Section>
  );
}

/** Loans, wages, rent and bills ahead, and what each one leaves. */
export function ComingUp({ m, now }: { m: Money; now: Date }) {
  const [all, setAll] = useState(false);
  const list = comingUp(m, now);
  const shown = all ? list : list.slice(0, 4);
  return (
    <Section title="Coming up" action="Change ›" onAction={() => router.push('/money/plan' as never)}>
      {list.length ? (
        <Group>
          {shown.map((o) => {
            const isIn = o.flow.kind === 'in';
            return (
              <ListItem
                key={o.key}
                title={o.flow.label}
                subtitle={`${onDay(o.day)}${!o.counted ? ' · not counted until it lands' : o.leaves === null ? '' : ` · leaves ${gbp(Math.floor(o.leaves + 0.02))}`}`}
                left={<IconTile icon={flowIcon(o.flow) as never} color={isIn ? colors.success : colors.textMuted} bg={isIn ? colors.successSoft : colors.surfaceAlt} />}
                right={
                  <Text style={[type.bodyStrong, isIn && { color: colors.success }]}>
                    {isIn ? '+' : '−'}
                    {gbpp(o.flow.amount)}
                  </Text>
                }
                onPress={() => router.push({ pathname: '/money/flow' as never, params: { id: o.flow.id } } as never)}
                accessibilityLabel={`${o.flow.label}, ${isIn ? 'money in' : 'going out'}, ${gbpp(o.flow.amount)}, ${onDay(o.day)}. Edit`}
                chevron={false}
              />
            );
          })}
          {list.length > 4 ? <ListItem title={all ? 'Show fewer' : `Show ${list.length - 4} more`} onPress={() => setAll((v) => !v)} chevron={false} /> : null}
        </Group>
      ) : (
        <Text style={[type.caption, { paddingHorizontal: space.xl }]}>No bills or money in with a date yet. Tap Change to add them.</Text>
      )}
    </Section>
  );
}

/** The whole sum, line by line. */
export function WhyThisNumber({ p }: { p: SafePlan }) {
  const [open, setOpen] = useState(false);
  const w = p.why;
  const { bill, before, day } = p.pinch;
  const line = (label: string, value: string, strong = false) => (
    <Row key={label} style={{ justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: strong ? 1 : 0, borderTopColor: colors.border }}>
      <Text style={[strong ? type.bodyStrong : type.body, { flex: 1 }]}>{label}</Text>
      <Text style={[strong ? type.bodyStrong : type.body, { fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </Row>
  );
  return (
    <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
      <PressableScale onPress={() => setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open} style={{ alignSelf: 'flex-start', paddingVertical: 10 }}>
        <Row gap={6}>
          <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Why this number?</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.blue} />
        </Row>
      </PressableScale>
      {open ? (
        <Card style={{ marginTop: space.sm }}>
          <Text style={type.caption}>
            The tightest day is {onDay(day)}
            {bill ? `, when ${yourFlow(bill.flow)} comes out` : before && !before.late ? `, the day before ${yourFlow(before.flow)} ${lands(before.flow)}` : before ? `, in case ${yourFlow(before.flow)} takes a few days` : ''}. Up to then:
          </Text>
          <View style={{ marginTop: space.sm }}>
            {line(p.spent ? 'In your account this morning' : 'In your account', gbpp(w.start))}
            {w.income ? line('Money coming in', `+${gbpp(w.income)}`) : null}
            {w.bills ? line(w.billCount === 1 ? 'Rent or bill' : `Rent and bills (${w.billCount})`, `−${gbpp(w.bills)}`) : null}
            {w.food ? line(`Food for ${Math.ceil(w.foodDays)} ${Math.ceil(w.foodDays) === 1 ? 'day' : 'days'}`, `−${gbpp(w.food)}`) : null}
            {w.keep ? line('Never go below', `−${gbpp(w.keep)}`) : null}
            {w.overdraft ? line('Your overdraft', `+${gbpp(w.overdraft)}`) : null}
            {line(w.spare < 0 ? 'Short by' : 'Spare', gbpp(Math.abs(w.spare)), true)}
            {w.spare > 0 && !p.short ? line(`Shared over ${w.days} ${w.days === 1 ? 'day' : 'days'}`, `${gbpp(p.allowance)} a day`) : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

/** What the balances say about real spending: only worth saying when it differs from the plan. */
export function paceLine(pace: Pace | null, nextIn: { day: number; label: string } | null): { good: boolean; title: string; body: string } | null {
  if (!pace) return null;
  const rate = gbp(Math.round(pace.perDay));
  if (pace.outOn) {
    const gap = nextIn ? nextIn.day - pace.outOn : 0;
    return {
      good: false,
      title: `At this rate you run out on ${onDay(pace.outOn)}`,
      body: `You’ve really been spending ${rate} a day, food included.${gap > 0 ? ` That’s ${gap} ${gap === 1 ? 'day' : 'days'} before ${nextIn!.label}.` : ''} Sticking to your number fixes it.`,
    };
  }
  if (pace.perDay <= pace.plan) return { good: true, title: 'You’re on track', body: `You’ve been spending ${rate} a day, food included. Your plan allows ${safe(pace.plan)}.` };
  return null;
}
