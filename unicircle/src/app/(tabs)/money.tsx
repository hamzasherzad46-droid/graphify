import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, CountUp, Group, IconButton, IconTile, ListItem, PressableScale, ProgressBar, Row, Screen, Section } from '@/components/ui';
import { Afford, ComingUp, FoodWeeks, paceLine, WhyThisNumber } from '@/components/money-ahead';
import { moneyFinds, SuggestionCard } from '@/components/smart-card';
import { actions, getState, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { fmtDate, relativeDay } from '@/lib/date';
import { catOf, flowIcon, gbp, gbpp, hasLanded, isDue, lands, landsOn, monthTotals, MONTH_NAMES, nextInstalment, onDay, paysMonthly, savedThisMonth, savedTotal, yourFlow } from '@/lib/money';
import { comingUp, nextOf, type Occurrence, pace, position, roundSafe, safePlan, type SafePlan } from '@/lib/safe-spend';
import { generalTip } from '@/lib/money-tips';
import { TOPICS, TOPIC_ORDER, type TopicKey } from '@/lib/money-links';
import type { Money } from '@/data/types';

const openSpend = (params?: Record<string, string>) => router.push({ pathname: '/money/spend', params });
const openBalance = () => router.push('/money/balance' as never);
const openTopic = (topic: TopicKey) => router.push({ pathname: '/money/links', params: { topic } });

export default function MoneyTab() {
  const s = useApp();
  const m = s.money;
  const now = useNow();
  const p = safePlan(m, now);
  const pos = position(m, now);

  return (
    <Screen title="Money" right={p.ready ? <IconButton icon="options-outline" label="Your plan" onPress={() => router.push('/money/plan' as never)} /> : undefined}>
      {p.ready ? <Hero m={m} p={p} /> : <Start m={m} missing={p.missing} />}
      {pos?.late.slice(0, 2).map((o) => <Landed key={o.key} m={m} o={o} today={pos.today} age={pos.age} />)}
      {p.ready && p.position.age >= 7 ? <OldBalance age={p.position.age} /> : null}
      {p.ready && p.short && !p.short.waiting ? <Fixes m={m} p={p} /> : null}
      {p.ready
        ? moneyFinds(s, now).map((x) => (
            <View key={x.key} style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
              <SuggestionCard x={x} />
            </View>
          ))
        : null}
      {p.ready ? <WhyThisNumber p={p} /> : null}
      {p.ready ? <PaceCard m={m} now={now} /> : null}
      {p.ready ? <Afford m={m} p={p} now={now} /> : null}
      {p.ready ? <FoodWeeks m={m} p={p} now={now} /> : null}
      {pos ? <ComingUp m={m} now={now} /> : null}
      <Spent m={m} now={now} />
      <Savings m={m} now={now} />
      <Section title="Save money">
        <Tip now={now} />
        <Group>
          {TOPIC_ORDER.map((k) => (
            <ListItem key={k} title={TOPICS[k].title} subtitle={topicSubtitle(k, m, now)} left={<IconTile icon={TOPICS[k].icon as never} />} onPress={() => openTopic(k)} />
          ))}
        </Group>
      </Section>
    </Screen>
  );
}

function topicSubtitle(k: TopicKey, m: Money, now: Date) {
  if (k === 'finance') {
    if (paysMonthly(m.home)) return 'SAAS pays your loan monthly · sign in';
    const loan = (m.flows || []).filter((f) => f.label === 'Student loan').map((f) => nextOf(f, now)).filter((d) => d !== null).sort((a, b) => a! - b!)[0];
    return loan ? `Your next payment is ${onDay(loan)} · sign in` : `Next payment around ${fmtDate(nextInstalment(now))} · sign in`;
  }
  if (k === 'travel') return '16–25 and 26–30 Railcards, coachcards';
  if (k === 'discounts') return 'UNiDAYS, Student Beans, TOTUM and more';
  return 'Hardship fund, Council Tax, TV Licence';
}

const BIG = { fontWeight: '800', letterSpacing: -3, marginTop: space.xs, fontVariant: ['tabular-nums'] } as const;

/** Nothing to work with yet: what it does, and one button. */
function Start({ m, missing }: { m: Money; missing: 'balance' | 'end' }) {
  const half = missing === 'end';
  return (
    <View style={{ paddingHorizontal: space.xl }}>
      <Text style={[type.micro, { color: colors.success }]}>Safe to spend today</Text>
      <Text style={[BIG, { fontSize: 68, lineHeight: 78, color: colors.textFaint }]} aria-hidden>
        £?
      </Text>
      <Text style={type.body}>
        {half
          ? 'When does money next come in? Your number depends on how long this has to last.'
          : 'One number: what you can spend today and still have money for rent, bills and food until your next loan or payday.'}
      </Text>
      <Button label={half ? 'Add your next money in' : 'Work out my number'} variant="accent" style={{ marginTop: space.xl }} onPress={() => router.push('/money/setup')} />
      {!half ? <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>Four quick questions. {m.lines.length || m.weekly ? 'We’ll use what we can from your old budget.' : 'It all stays on this phone.'}</Text> : null}
    </View>
  );
}

function reason(p: SafePlan): string {
  const { bill, before, day } = p.pinch;
  const daily = `${gbpp(roundSafe(p.allowance))} a day`;
  if (bill) return `${daily}, with enough kept for ${yourFlow(bill.flow)} on ${onDay(day)}. Food and other bills are already taken off.`;
  if (before?.late) return `That’s all until ${landsOn(before)}. It leaves enough for food and bills if that takes a few days.`;
  const until = before ? `until ${landsOn(before)}` : `until ${onDay(day)}`;
  return `${daily} ${until}. Food and bills are already taken off.`;
}

/** The one number that matters. */
function Hero({ m, p }: { m: Money; p: SafePlan }) {
  const narrow = useWindowDimensions().width < 360;
  const waiting = p.short?.waiting;
  const bad = (!!p.short && !waiting) || p.over > 0;
  const shown = roundSafe(p.left);
  const text = gbpp(shown);
  const size = text.length > 6 ? 52 : 68;
  let line: string;
  if (waiting) {
    line = `Hold off until ${landsOn(waiting)}. What you have now is needed for food and bills.`;
  } else if (p.short) {
    const next = p.short.next;
    line = `Food and bills come to ${gbp(Math.ceil(p.short.amount))} more than you have. The money runs out on ${onDay(p.short.day)}${next ? `, ${days(next.day - p.short.day)} before ${yourFlow(next.flow)} ${lands(next.flow)}` : ''}.`;
  } else if (p.over) {
    line = `You’ve gone ${gbpp(p.over)} over today.${p.tomorrow === null ? '' : ` Stop here and tomorrow is ${gbpp(roundSafe(p.tomorrow))}.`} Food and bills are still covered.`;
  } else line = reason(p);
  const { age, balance } = p.position;
  const typed = age === 0 ? 'typed today' : age === 1 ? 'typed yesterday' : `typed ${age} days ago`;

  return (
    <View style={{ paddingHorizontal: space.xl }}>
      <Text style={[type.micro, { color: bad ? colors.danger : colors.success }]}>Safe to spend today</Text>
      <CountUp value={shown} format={(n) => (shown >= 1 ? gbp(Math.floor(n + 1e-6)) : gbpp(Math.floor(n * 100 + 1e-6) / 100))} style={{ ...BIG, fontSize: size, lineHeight: size + 10, color: bad ? colors.danger : colors.text }} />
      <Text style={type.body}>{line}</Text>
      {p.spent > 0 && !p.short && !p.over ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={p.allowance ? Math.min(1, p.spent / p.allowance) : 1} color={colors.blue} track={colors.surfaceAlt} height={6} />
          <Text style={[type.caption, { marginTop: 6 }]}>
            {gbpp(p.spent)} of today’s {gbpp(roundSafe(p.allowance))} spent
          </Text>
        </View>
      ) : null}
      <View style={{ marginTop: space.xl, gap: space.sm, flexDirection: narrow ? 'column' : 'row' }}>
        <Button label="I spent something" variant="accent" style={narrow ? undefined : { flex: 1.35 }} onPress={() => openSpend()} />
        <Button label={narrow ? 'Update balance' : 'Balance'} icon="refresh" variant="secondary" style={narrow ? undefined : { flex: 1 }} onPress={openBalance} />
      </View>
      <Pressable onPress={openBalance} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${gbpp(balance)} in your account, ${typed}. Update your balance`} style={{ marginTop: space.md }}>
        <Text style={[type.caption, { textAlign: 'center', color: age >= 3 ? colors.warning : colors.textMuted }]}>
          {balance === m.checks![0].amount ? '' : 'About '}
          {gbpp(balance)} in your account · {typed}
        </Text>
      </Pressable>
    </View>
  );
}
const days = (n: number) => (n === 1 ? 'the day' : `${n} days`);

function Question({ icon, title, body, children }: { icon: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
      <Card>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <IconTile icon={icon as never} />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>{title}</Text>
            <Text style={type.caption}>{body}</Text>
          </View>
        </Row>
        {children}
      </Card>
    </View>
  );
}

/** Money that was due by now. It never counts until the student says it's there. */
function Landed({ m, o, today, age }: { m: Money; o: Occurrence; today: number; age: number }) {
  const f = o.flow;
  const late = today - o.day;
  const say = (amount: number, title = 'OK, we won’t count it') => {
    actions.landed(o.key, amount);
    const p = safePlan(getState().money, new Date());
    showToast({ title: amount ? `${gbpp(amount)} added` : title, body: p.ready ? `${gbpp(roundSafe(p.left))} safe to spend today.` : undefined, action: { label: 'Undo', onPress: () => actions.restoreMoney(m) } }, 4000);
  };
  return (
    <Question
      icon={flowIcon(f)}
      title={`${hasLanded(f)} ${yourFlow(f)} landed?`}
      body={`${gbpp(f.amount)} ${isDue(f)} ${late ? onDay(o.day) : 'today'}. ${late > 7 ? 'It’s more than a week late, so we’ve stopped counting on it.' : 'It isn’t counted as yours until it’s there.'}`}
    >
      <Button label={`Yes, all ${gbpp(f.amount)}`} small style={{ marginTop: space.lg }} onPress={() => say(f.amount)} />
      <Button label="It was a different amount" small variant="secondary" style={{ marginTop: space.sm }} onPress={openBalance} />
      {age === 0 ? <Button label="It’s in the balance I typed" small variant="ghost" style={{ marginTop: space.sm }} onPress={() => say(0, 'OK, nothing added')} /> : null}
      {late >= 3 || f.maybe ? <Button label="It’s not coming" small variant="ghost" style={{ marginTop: space.sm }} onPress={() => say(0)} /> : null}
    </Question>
  );
}

function OldBalance({ age }: { age: number }) {
  return (
    <Question icon="time-outline" title={`Your balance is ${age} days old`} body="Anything you’ve spent since and not added isn’t in this number. Check your bank app before you trust it.">
      <Button label="Update balance" small style={{ marginTop: space.lg }} onPress={openBalance} />
    </Question>
  );
}

/** Short for food or bills: what would actually fix it, one tap each where we can. */
function Fixes({ m, p }: { m: Money; p: SafePlan }) {
  const short = p.short!;
  const apply = (plan: Parameters<typeof actions.setPlan>[0], title: string) => {
    actions.setPlan(plan);
    const after = safePlan(getState().money, new Date());
    showToast({ title, body: after.ready ? `${gbpp(roundSafe(after.left))} safe to spend today.` : undefined, action: { label: 'Undo', onPress: () => actions.restoreMoney(m) } }, 4000);
  };
  return (
    <Section title="What would fix it">
      <Group>
        {short.foodThatWorks ? (
          <ListItem title={`Live on ${gbp(short.foodThatWorks)} of food a week`} subtitle={`Instead of ${gbpp(m.foodWeekly || 0)}. Tap to plan for it.`} left={<IconTile icon="basket-outline" />} onPress={() => apply({ foodWeekly: short.foodThatWorks }, `Food set to ${gbp(short.foodThatWorks!)} a week`)} />
        ) : null}
        <ListItem title={`Get ${gbp(Math.ceil(short.amount))} more by ${onDay(short.day)}`} subtitle="A shift, selling something, or family. Tap to add it." left={<IconTile icon="cash-outline" />} onPress={() => router.push({ pathname: '/money/flow' as never, params: { kind: 'in' } } as never)} />
        {short.overdraftCovers ? (
          <ListItem title="Use your overdraft" subtitle={`It would cover it, but you’d owe ${gbp(Math.ceil(short.amount))}. Tap to count it.`} left={<IconTile icon="card-outline" />} onPress={() => apply({ useOverdraft: true }, 'Overdraft counted')} />
        ) : null}
        <ListItem title="Ask your uni for help" subtitle="Hardship funds are for exactly this, and often don’t need paying back." left={<IconTile icon="heart-outline" />} onPress={() => openTopic('help')} />
      </Group>
    </Section>
  );
}

function PaceCard({ m, now }: { m: Money; now: Date }) {
  const pc = pace(m, now);
  const next = pc?.outOn ? comingUp(m, now).find((o) => o.flow.kind === 'in' && o.counted && o.day > pc.outOn!) : undefined;
  const line = paceLine(pc, next ? { day: next.day, label: `${yourFlow(next.flow)} ${lands(next.flow)}` } : null);
  if (!line) return null;
  const tint = line.good ? colors.success : colors.warning;
  return (
    <View style={{ marginHorizontal: space.xl, marginTop: space.lg, paddingLeft: space.md, borderLeftWidth: 3, borderLeftColor: tint }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={line.good ? 'checkmark-circle-outline' : 'trending-down-outline'} size={22} color={tint} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{line.title}</Text>
          <Text style={[type.caption, { marginTop: 3, color: colors.text }]}>{line.body}</Text>
        </View>
      </Row>
    </View>
  );
}

/** What's been added lately, to fix a mistake. */
function Spent({ m, now }: { m: Money; now: Date }) {
  if (!m.spends.length) return null;
  const recent = [...m.spends].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  return (
    <Section title="What you spent">
      <Group>
        {recent.map((x) => {
          const c = catOf(x.category);
          return (
            <ListItem
              key={x.id}
              title={x.note || c.label}
              subtitle={`${x.category === 'Food shop' && x.note ? 'Food shop · ' : ''}${relativeDay(x.at)}`}
              left={<IconTile icon={c.icon as never} color={colors.textMuted} bg={colors.surfaceAlt} />}
              right={<Text style={type.bodyStrong}>{gbpp(x.amount)}</Text>}
              onPress={() => openSpend({ id: x.id })}
              accessibilityLabel={`${gbpp(x.amount)} on ${x.note || c.label}, ${relativeDay(x.at)}. Edit`}
              chevron={false}
            />
          );
        })}
        <ListItem title="Month by month" subtitle={`${MONTH_NAMES[now.getMonth()]} so far: ${gbpp(monthTotals(m, now, 1)[0].total)}`} left={<IconTile icon="bar-chart-outline" />} onPress={() => router.push('/money/months' as never)} />
      </Group>
    </Section>
  );
}

function Tip({ now }: { now: Date }) {
  const [offset, setOffset] = useState(0);
  const tip = generalTip(now, offset);
  return (
    <View style={{ marginHorizontal: space.xl, marginBottom: space.xl, paddingLeft: space.md, borderLeftWidth: 3, borderLeftColor: colors.lavenderInk }}>
      <Text style={type.bodyStrong}>{tip.title}</Text>
      <Text style={[type.caption, { marginTop: 3, color: colors.text }]}>{tip.body}</Text>
      <Row gap={space.lg} style={{ marginTop: space.sm }}>
        {tip.link ? (
          <Pressable onPress={() => (tip.link!.topic ? openTopic(tip.link!.topic) : router.push(tip.link!.route as never))} hitSlop={8} accessibilityRole="link">
            <Text style={[type.caption, { color: colors.lavenderInk, fontWeight: '700' }]}>{tip.link.label} ›</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => setOffset((o) => o + 1)} hitSlop={12} accessibilityRole="button">
          <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Another tip</Text>
        </Pressable>
      </Row>
    </View>
  );
}

function SaveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      style={{ flex: 1, height: 44, borderRadius: radius.pill, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}
      accessibilityRole="button"
      accessibilityLabel={label.startsWith('+') ? `Save ${label.slice(1)}` : label}
    >
      <Text style={{ color: colors.success, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </PressableScale>
  );
}

function Savings({ m, now }: { m: Money; now: Date }) {
  const saved = savedTotal(m);
  const goal = m.goal;
  const month = savedThisMonth(m, now);

  // Pace over the last four weeks, for "you'll get there in N weeks".
  const since = now.getTime() - 28 * 86_400_000;
  const recent = (m.saves || []).filter((x) => new Date(x.at).getTime() >= since).reduce((a, x) => a + x.amount, 0);
  const perWeek = recent > 0 ? recent / 4 : 0;

  let line: string;
  if (goal && saved >= goal.amount) line = 'Goal reached. Well done!';
  else if (goal) {
    const togo = goal.amount - saved;
    line = perWeek >= 1 ? `${gbpp(togo)} to go · at your pace, about ${Math.ceil(togo / perWeek)} weeks` : `${gbpp(togo)} to go · £10 a week gets you there in ${Math.ceil(togo / 10)} weeks`;
  } else if (saved > 0) line = month > 0 ? `${gbpp(month)} added this month` : 'Add a little whenever you can.';
  else line = 'Even £5 a week is £260 a year.';

  const add = (v: number) => {
    const e = actions.addSaving(v);
    const total = saved + v;
    showToast(
      {
        title: `${gbp(v)} saved`,
        body: goal ? `${gbpp(total)} of ${gbp(goal.amount)} for ${goal.name}` : `${gbpp(total)} in your savings`,
        action: { label: 'Undo', onPress: () => actions.removeSaving(e.id) },
      },
      4000,
    );
  };

  return (
    <Section title="Savings" action={goal ? 'Edit goal' : 'Set a goal'} onAction={() => router.push({ pathname: '/money/save', params: { mode: 'goal' } })}>
      <View style={{ paddingHorizontal: space.xl }}>
        <Card>
          <Row gap={space.md} style={{ alignItems: 'center' }}>
            <IconTile icon="leaf-outline" color={colors.success} bg={colors.successSoft} />
            <View style={{ flex: 1 }}>
              <Text style={type.caption} numberOfLines={1}>
                {goal ? `Saving for ${goal.name}` : 'In your savings'}
              </Text>
              <Row gap={6} style={{ alignItems: 'baseline' }}>
                <CountUp value={saved} format={gbpp} style={{ fontSize: 28, fontWeight: '700', color: colors.text, letterSpacing: -0.8 }} />
                {goal ? <Text style={type.caption}>of {gbp(goal.amount)}</Text> : null}
              </Row>
            </View>
          </Row>
          {goal ? (
            <View style={{ marginTop: space.md }}>
              <ProgressBar value={Math.min(1, saved / goal.amount)} color={colors.success} height={8} />
            </View>
          ) : null}
          <Text style={[type.caption, { marginTop: space.sm }]}>{line}</Text>
          <Row gap={space.sm} style={{ marginTop: space.lg }}>
            <SaveButton label="+£5" onPress={() => add(5)} />
            <SaveButton label="+£10" onPress={() => add(10)} />
            <SaveButton label="+£20" onPress={() => add(20)} />
            <SaveButton label="Other" onPress={() => router.push({ pathname: '/money/save', params: { mode: 'add' } })} />
          </Row>
          {saved > 0 ? (
            <Pressable onPress={() => router.push({ pathname: '/money/save', params: { mode: 'out' } })} hitSlop={12} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: space.md }}>
              <Row gap={4}>
                <Ionicons name="arrow-undo-outline" size={14} color={colors.textMuted} />
                <Text style={[type.caption, { fontWeight: '600' }]}>Take money out</Text>
              </Row>
            </Pressable>
          ) : null}
        </Card>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>Move the money into a savings account too. Saving comes off what’s safe to spend, and taking it out puts it back.</Text>
      </View>
    </Section>
  );
}
