import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Chip, CountUp, Group, HeroEyebrow, HeroText, IconButton, IconTile, ListItem, PressableScale, ProgressBar, Row, Screen, Section } from '@/components/ui';
import { actions, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { relativeDay } from '@/lib/date';
import { budget, budgetShort, catOf, gbp, gbpp, leftoverOffer, nextInstalment, paysMonthly, repeats, savedThisMonth, savedTotal, weekStats, type WeekStats } from '@/lib/money';
import { generalTip, smartTip, type MoneyTip } from '@/lib/money-tips';
import { TOPICS, TOPIC_ORDER, type TopicKey } from '@/lib/money-links';
import { fmtDate } from '@/lib/date';
import type { Money, Spend } from '@/data/types';

const openSpend = (params?: Record<string, string>) => router.push({ pathname: '/money/spend', params });
const openSetup = () => router.push('/money/setup');
const openTopic = (topic: TopicKey) => router.push({ pathname: '/money/links', params: { topic } });

export default function MoneyTab() {
  const s = useApp();
  const m = s.money;
  const now = useNow();
  const w = weekStats(m, now);
  const offer = leftoverOffer(m, now);
  const reps = repeats(m);

  return (
    <Screen title="Money" right={<IconButton icon="add" label="Add spending" onPress={() => openSpend()} />}>
      <Hero m={m} w={w} />

      {reps.length > 0 && (
        <View style={{ marginTop: space.lg }}>
          <Text style={[type.micro, { marginHorizontal: space.xl, marginBottom: space.sm }]}>Add again</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.sm }}>
            {reps.map((x) => (
              <Chip key={x.id} icon={catOf(x.category).icon as never} label={`${x.note || catOf(x.category).label} · ${gbpp(x.amount)}`} onPress={() => addAgain(x, w)} />
            ))}
          </ScrollView>
        </View>
      )}

      {offer && (
        <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
          <Card>
            <Row gap={space.md}>
              <IconTile icon="sparkles-outline" color={colors.success} bg={colors.successSoft} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>You had {gbp(offer.amount)} left last week</Text>
                <Text style={type.caption}>Put it in savings before it gets spent?</Text>
              </View>
            </Row>
            <Row gap={space.sm} style={{ marginTop: space.lg }}>
              <Button
                label={`Save ${gbp(offer.amount)}`}
                small
                style={{ flex: 1 }}
                onPress={() => {
                  const e = actions.addSaving(offer.amount);
                  actions.markSwept(offer.week);
                  showToast({ title: `${gbp(offer.amount)} saved`, body: `${gbpp(savedTotal(m) + offer.amount)} in your savings now.`, action: { label: 'Undo', onPress: () => actions.removeSaving(e.id) } });
                }}
              />
              <Button label="Not now" variant="ghost" small style={{ flex: 1 }} onPress={() => actions.markSwept(offer.week)} />
            </Row>
          </Card>
        </View>
      )}

      <TipCard m={m} w={w} now={now} />

      <ThisWeek w={w} />

      <Savings m={m} now={now} />

      <Section title="Save money">
        <Group>
          {TOPIC_ORDER.map((k) => (
            <ListItem
              key={k}
              title={TOPICS[k].title}
              subtitle={topicSubtitle(k, m, now)}
              left={<IconTile icon={TOPICS[k].icon as never} />}
              onPress={() => openTopic(k)}
            />
          ))}
        </Group>
      </Section>

      {(w.limit !== undefined || m.lines.length > 0) && (
        <Section title="Weekly budget">
          <Group>
            <ListItem
              title={`${gbp(w.limit ?? 0)} a week`}
              subtitle={m.weekly ? 'For food, travel and fun. You picked this.' : 'For food, travel and fun, after rent and bills.'}
              left={<IconTile icon="wallet-outline" color={colors.blue} bg={colors.blueSoft} />}
              onPress={openSetup}
            />
          </Group>
        </Section>
      )}
    </Screen>
  );
}

function topicSubtitle(k: TopicKey, m: Money, now: Date) {
  if (k === 'finance') {
    if (paysMonthly(m.home)) return 'SAAS pays your loan monthly · sign in';
    return `Next payment around ${fmtDate(nextInstalment(now))} · sign in`;
  }
  if (k === 'travel') return '16–25 and 26–30 Railcards, coachcards';
  if (k === 'discounts') return 'UNiDAYS, Student Beans, TOTUM and more';
  return 'Hardship fund, Council Tax, TV Licence';
}

function addAgain(x: Spend, w: WeekStats) {
  const sp = actions.logSpend({ amount: x.amount, category: x.category, note: x.note });
  const left = w.left !== undefined ? w.left - x.amount : undefined;
  showToast(
    {
      title: `${gbpp(x.amount)} added`,
      body: left === undefined ? `${x.note || catOf(x.category).label}, today` : left >= 0 ? `${gbpp(left)} left this week` : `${gbpp(-left)} over this week`,
      action: { label: 'Undo', onPress: () => actions.removeSpend(sp.id) },
    },
    4000,
  );
}

/** The one number that matters: what's left to spend this week. */
function Hero({ m, w }: { m: Money; w: WeekStats }) {
  const short = budgetShort(m);
  const has = w.limit !== undefined && !short;
  const left = w.left ?? 0;
  const over = has && left < 0;

  let eyebrow = 'Spent this week';
  let value = w.spent;
  let line = w.spent ? 'Set a weekly budget to see what’s left each day.' : 'Nothing added yet. Set a budget to see what’s left each day.';
  if (short) {
    eyebrow = 'Your budget doesn’t add up yet';
    line = `Your rent and bills are ${gbp(-budget(m).left)} a month more than what comes in. Tap Budget to change it, or see Extra money & help below.`;
  } else if (has) {
    eyebrow = over ? 'Over budget this week' : 'Left to spend this week';
    value = over ? -left : left;
    line = over
      ? `${gbpp(-left)} over your ${gbp(w.limit!)} · starts fresh on Monday`
      : w.daysLeft === 1
        ? `of ${gbp(w.limit!)} · last day, resets tomorrow`
        : `of ${gbp(w.limit!)} · about ${gbp(w.perDay ?? 0)} a day until Sunday`;
  }

  return (
    <View style={{ paddingHorizontal: space.xl }}>
      <Card tone="navy" style={{ padding: space.xl }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <HeroEyebrow color={over || short ? '#FFB4BF' : colors.lavender} style={{ flexShrink: 1 }}>
            {eyebrow}
          </HeroEyebrow>
          <Pressable onPress={openSetup} hitSlop={12} accessibilityRole="button" accessibilityLabel={has || short ? 'Change weekly budget' : 'Set a weekly budget'}>
            <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 14 }}>{has || short ? 'Budget ›' : 'Set budget ›'}</Text>
          </Pressable>
        </Row>
        {!short && (
          <CountUp
            value={Math.floor(value)}
            format={gbp}
            style={{ color: over ? '#FFB4BF' : colors.white, fontSize: 44, fontWeight: '700', letterSpacing: -1.4, marginTop: space.sm }}
          />
        )}
        <HeroText style={short ? { marginTop: space.md } : undefined}>{line}</HeroText>
        {has && (
          <View style={{ marginTop: space.lg }}>
            <ProgressBar value={w.limit ? Math.min(1, w.spent / w.limit) : 1} color={over ? colors.danger : colors.blue} track="rgba(255,255,255,0.12)" height={8} />
          </View>
        )}
        <Button label="Add spending" icon="add" variant="accent" small style={{ marginTop: space.xl }} onPress={() => openSpend()} />
      </Card>
    </View>
  );
}

function TipCard({ m, w, now }: { m: Money; w: WeekStats; now: Date }) {
  const [offset, setOffset] = useState(-1);
  const smart = smartTip(m, w, now);
  const idx = smart ? offset : offset + 1;
  const tip: MoneyTip = idx < 0 && smart ? smart : generalTip(now, Math.max(0, idx));
  const tint = tip.tone === 'warn' ? colors.warning : tip.tone === 'good' ? colors.success : colors.lavenderInk;
  const go = () => {
    if (tip.link?.topic) openTopic(tip.link.topic);
    else if (tip.link?.route) router.push(tip.link.route as never);
  };
  return (
    <Section
      title="Money tip"
      right={
        <Pressable onPress={() => setOffset((o) => o + 1)} hitSlop={12} accessibilityRole="button">
          <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Another tip</Text>
        </Pressable>
      }
    >
      <View style={{ paddingHorizontal: space.xl }}>
        <Card tone="lavender" style={{ minHeight: 128 }}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <IconTile icon={tip.icon as never} color={tint} bg={colors.surface} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{tip.title}</Text>
              <Text style={[type.caption, { marginTop: 3, color: colors.text }]}>{tip.body}</Text>
              {tip.link ? (
                <Pressable onPress={go} hitSlop={8} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} accessibilityRole="link">
                  <Text style={[type.caption, { color: colors.lavenderInk, fontWeight: '700' }]}>{tip.link.label} ›</Text>
                </Pressable>
              ) : null}
            </View>
          </Row>
        </Card>
      </View>
    </Section>
  );
}

function ThisWeek({ w }: { w: WeekStats }) {
  const [all, setAll] = useState(false);
  const shown = all ? w.list : w.list.slice(0, 5);
  return (
    <Section title="This week" right={w.spent ? <Text style={type.caption}>{gbpp(w.spent)} spent</Text> : undefined}>
      {w.list.length ? (
        <>
          <View style={{ paddingHorizontal: space.xl, marginBottom: space.lg }}>
            <View style={{ flexDirection: 'row', height: 10, borderRadius: radius.pill, overflow: 'hidden', gap: 2, backgroundColor: colors.surfaceAlt }}>
              {w.byCat.map((c) => (
                <View key={c.key} style={{ flex: c.amount, backgroundColor: catOf(c.key).color }} />
              ))}
            </View>
            <Row gap={space.md} style={{ flexWrap: 'wrap', marginTop: space.sm }}>
              {w.byCat.slice(0, 4).map((c) => (
                <Row key={c.key} gap={6}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: catOf(c.key).color }} />
                  <Text style={type.caption}>
                    {catOf(c.key).label} {gbp(c.amount)}
                  </Text>
                </Row>
              ))}
            </Row>
          </View>
          <Group>
            {shown.map((x) => {
              const c = catOf(x.category);
              return (
                <ListItem
                  key={x.id}
                  title={x.note || c.label}
                  subtitle={`${x.note && x.note !== c.label ? `${c.label} · ` : ''}${relativeDay(x.at)}`}
                  left={<IconTile icon={c.icon as never} color={c.color} bg={colors.surfaceAlt} />}
                  right={<Text style={type.bodyStrong}>{gbpp(x.amount)}</Text>}
                  onPress={() => openSpend({ id: x.id })}
                  accessibilityLabel={`${gbpp(x.amount)} on ${x.note || c.label}, ${relativeDay(x.at)}. Edit`}
                  chevron={false}
                />
              );
            })}
            {w.list.length > 5 && !all ? <ListItem title={`Show ${w.list.length - 5} more`} onPress={() => setAll(true)} /> : null}
          </Group>
        </>
      ) : (
        <View style={{ paddingHorizontal: space.xl }}>
          <Card>
            <Row gap={space.md}>
              <IconTile icon="receipt-outline" />
              <Text style={[type.caption, { flex: 1 }]}>Nothing yet this week. After a food shop, a coffee or a night out, tap Add spending. It takes two taps.</Text>
            </Row>
          </Card>
        </View>
      )}
    </Section>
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
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>Move the money into a savings account too. This keeps count so you can watch it grow.</Text>
      </View>
    </Section>
  );
}
