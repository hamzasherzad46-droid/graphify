import { useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, FadeIn, Group, IconButton, IconTile, ListItem, ProgressBar, Row, Screen, Section, Segmented, CountUp } from '@/components/ui';
import { actions, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { budget, FREQ_LABEL, gbp, inPeriod, monthly, nextInstalment, SPEND_ICON, spentThisWeek, type Period } from '@/lib/money';
import { daysUntil, fmtDate, relativeDay } from '@/lib/date';
import type { MoneyLine } from '@/data/types';

const PERIODS: Period[] = ['Week', 'Month', 'Term'];
const per = (p: Period) => (p === 'Week' ? 'a week' : p === 'Month' ? 'a month' : 'a term');

export default function MoneyTab() {
  const s = useApp();
  const m = s.money;
  const [period, setPeriod] = useState<Period>('Week');

  if (!m.lines.length) {
    return (
      <Screen title="Money">
        <FadeIn style={{ paddingHorizontal: space.xl }}>
          <Card tone="navy" style={{ padding: space.xl }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="wallet" size={22} color={colors.lavender} />
            </View>
            <Text style={{ color: colors.white, fontSize: 22, fontWeight: '700', letterSpacing: -0.4, marginTop: space.lg }}>See what you can actually spend</Text>
            <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 15, lineHeight: 22, marginTop: space.sm }}>
              Add what comes in and what has to go out. We’ll work out what you can save, and what’s left each week for eating out and going out.
            </Text>
            <Button label="Work out my budget" icon="arrow-forward" variant="accent" style={{ alignSelf: 'flex-start', marginTop: space.xl }} onPress={() => router.push('/money/setup')} />
          </Card>
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg }]}>Takes about a minute. Your numbers stay on this phone.</Text>
        </FadeIn>
      </Screen>
    );
  }

  const b = budget(m);
  const week = spentThisWeek(m.spends);
  const spent = week.reduce((a, x) => a + x.amount, 0);
  const allowance = Math.max(0, b.leftWeekly);
  const remaining = allowance - spent;
  const short = b.left < 0;
  const income = m.lines.filter((l) => l.kind === 'income');
  const costs = m.lines.filter((l) => l.kind === 'cost').sort((a, z) => monthly(z) - monthly(a));
  const hasLoan = income.some((l) => l.freq === 'term');
  const payday = nextInstalment();

  const removeSpend = (id: string) => {
    if (Platform.OS === 'web') return actions.removeSpend(id);
    Alert.alert('Remove this?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => actions.removeSpend(id) },
    ]);
  };

  return (
    <Screen title="Money" right={<IconButton icon="add" label="Log spending" onPress={() => router.push('/money/spend')} />}>
      {/* The number that matters: what's left for fun this week */}
      <FadeIn style={{ paddingHorizontal: space.xl }}>
        <Card tone="navy" style={{ padding: space.xl }}>
          {short ? (
            <>
              <Text style={{ color: colors.lavender, fontWeight: '600', fontSize: 14 }}>Your budget doesn’t add up yet</Text>
              <Text style={{ color: colors.white, fontSize: 34, fontWeight: '700', letterSpacing: -1, marginTop: space.md }}>{gbp(Math.abs(b.left))} short</Text>
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, lineHeight: 20, marginTop: 6 }}>
                each month after your costs{b.save ? ' and saving' : ''}. Try lowering a cost or your saving, or see the tips below.
              </Text>
            </>
          ) : (
            <>
              <Text style={{ color: colors.lavender, fontWeight: '600', fontSize: 14 }}>Left for eating and going out this week</Text>
              <CountUp value={Math.max(0, remaining)} format={gbp} style={{ color: colors.white, fontSize: 40, fontWeight: '700', letterSpacing: -1.2, marginTop: space.md }} />
              <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, marginTop: 4 }}>
                {remaining < 0 ? `${gbp(-remaining)} over this week` : `of ${gbp(allowance)} · resets Monday`}
              </Text>
              <View style={{ marginTop: space.lg }}>
                <ProgressBar value={allowance ? Math.min(1, spent / allowance) : 1} color={remaining < 0 ? colors.danger : colors.blue} track="rgba(255,255,255,0.12)" height={8} />
              </View>
            </>
          )}
          <Button label="Log spending" icon="add" variant="accent" small style={{ alignSelf: 'flex-start', marginTop: space.xl }} onPress={() => router.push('/money/spend')} />
        </Card>
      </FadeIn>

      {/* Breakdown */}
      <Section title="Your budget">
        <View style={{ paddingHorizontal: space.xl }}>
          <Segmented options={PERIODS} value={period} onChange={setPeriod} />
          <Card style={{ marginTop: space.md, padding: space.xl }}>
            <SplitBar income={b.income} costs={b.costs} save={b.save} />
            <View style={{ gap: space.md, marginTop: space.lg }}>
              <Line label="Coming in" value={gbp(inPeriod(b.income, period))} />
              <Line label="Costs" value={`− ${gbp(inPeriod(b.costs, period))}`} dot={colors.navy} />
              <Line label="Saving" value={`− ${gbp(inPeriod(b.save, period))}`} dot={colors.success} />
              <View style={{ height: 1, backgroundColor: colors.border }} />
              <Line label="Left to spend" value={gbp(inPeriod(b.left, period))} dot={short ? colors.danger : colors.blue} strong tone={short ? colors.danger : colors.ink} />
            </View>
            <Text style={[type.caption, { marginTop: space.md }]}>Amounts are {per(period)}. A term is four months, the length one Student Finance payment covers.</Text>
          </Card>
        </View>
      </Section>

      {hasLoan && (
        <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
          <Card tone="lavender" style={{ padding: space.lg }}>
            <Row gap={space.md}>
              <Ionicons name="calendar-outline" size={20} color={colors.lavenderInk} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Next Student Finance payment</Text>
                <Text style={type.caption}>
                  Around {fmtDate(payday)} · {daysUntil(payday.toISOString())} days. Check the exact date in your Student Finance account.
                </Text>
              </View>
            </Row>
          </Card>
        </View>
      )}

      <Section title="Coming in" action="Add" onAction={() => router.push({ pathname: '/money/edit', params: { kind: 'income' } })}>
        <Group>
          {income.map((l) => (
            <MoneyRow key={l.id} line={l} period={period} />
          ))}
        </Group>
      </Section>

      <Section title="Costs" action="Add" onAction={() => router.push({ pathname: '/money/edit', params: { kind: 'cost' } })}>
        <Group>
          {costs.map((l) => (
            <MoneyRow key={l.id} line={l} period={period} />
          ))}
        </Group>
      </Section>

      <Section title="Saving">
        <Group>
          <ListItem
            title={m.saveMonthly ? `${gbp(m.saveMonthly)} a month` : 'Not saving yet'}
            subtitle={m.saveMonthly ? `${gbp(m.saveMonthly * 12)} by this time next year` : 'Even £20 a month adds up to £240 a year'}
            left={<IconTile icon="leaf-outline" color={colors.success} bg={colors.successSoft} />}
            onPress={() => router.push({ pathname: '/money/edit', params: { kind: 'saving' } })}
          />
        </Group>
      </Section>

      <Section title="Spent this week">
        {week.length ? (
          <Group>
            {week.map((x) => (
              <ListItem
                key={x.id}
                title={x.note || x.category}
                subtitle={`${x.category} · ${relativeDay(x.at)}`}
                left={<IconTile icon={SPEND_ICON[x.category] as never} color={colors.blue} bg={colors.blueSoft} />}
                right={<Text style={type.bodyStrong}>{gbp(x.amount, x.amount % 1 !== 0)}</Text>}
                onPress={() => removeSpend(x.id)}
                chevron={false}
              />
            ))}
          </Group>
        ) : (
          <Text style={[type.caption, { marginHorizontal: space.xl }]}>Nothing logged this week. Tap “Log spending” after a meal or a night out.</Text>
        )}
      </Section>

      <Section title="Make it go further">
        <Group>
          <ListItem title="16–25 Railcard" subtitle="A third off most rail fares" left={<IconTile icon="train-outline" />} />
          <ListItem title="Student discounts" subtitle="Check UNiDAYS, Student Beans or TOTUM before you pay" left={<IconTile icon="pricetag-outline" />} />
          <ListItem title="Your uni’s hardship fund" subtitle="Grants you don’t pay back if you’re struggling" left={<IconTile icon="heart-outline" />} />
          <ListItem title="Student bank account" subtitle="Most come with an interest-free overdraft" left={<IconTile icon="card-outline" />} />
        </Group>
      </Section>
    </Screen>
  );
}

function MoneyRow({ line: l, period }: { line: MoneyLine; period: Period }) {
  const income = l.kind === 'income';
  return (
    <ListItem
      title={l.label}
      subtitle={`${gbp(l.amount)} ${FREQ_LABEL[l.freq]}`}
      left={<IconTile icon={l.icon as never} color={income ? colors.success : colors.ink} bg={income ? colors.successSoft : colors.surfaceAlt} />}
      right={<Text style={[type.bodyStrong, { color: income ? colors.success : colors.ink }]}>{gbp(inPeriod(monthly(l), period))}</Text>}
      onPress={() => router.push({ pathname: '/money/edit', params: { id: l.id } })}
    />
  );
}

function Line({ label, value, dot, strong, tone }: { label: string; value: string; dot?: string; strong?: boolean; tone?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Row gap={space.sm}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot ?? colors.success }} />
        <Text style={strong ? type.bodyStrong : type.body}>{label}</Text>
      </Row>
      <Text style={[strong ? type.heading : type.bodyStrong, tone ? { color: tone } : null]}>{value}</Text>
    </Row>
  );
}

/** Where the money goes, as one bar: costs, saving, then what's left to spend. */
function SplitBar({ income, costs, save }: { income: number; costs: number; save: number }) {
  const total = Math.max(income, costs + save, 1);
  const parts = [
    { v: costs, c: colors.navy },
    { v: save, c: colors.success },
    { v: Math.max(0, income - costs - save), c: colors.blue },
  ];
  return (
    <View style={{ flexDirection: 'row', height: 12, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.dangerSoft, gap: 2 }}>
      {parts.map((p, i) => (p.v > 0 ? <View key={i} style={{ flex: p.v / total, backgroundColor: p.c }} /> : null))}
    </View>
  );
}
