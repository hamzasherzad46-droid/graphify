/**
 * One suggestion on Today, the most useful one right now, or none at all. Everything here can be
 * done, or waved away, in a tap.
 */
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, IconTile, Row } from './ui';
import { actions, dayKey, getState, sampleIds, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { showToast } from '@/lib/toast';
import { space, type } from '@/lib/theme';
import { askAboutBreak } from '@/lib/smart';
import { studyTime } from '@/lib/study-number';
import { byDay, planNow } from '@/lib/study-now';
import { flowIcon, gbpp, hasLanded, isDue, onDay, yourFlow } from '@/lib/money';
import { dayNoOf, position, roundSafe, safePlan } from '@/lib/safe-spend';
import { foodLearned, likelyBill } from '@/lib/spend-habits';
import type { AppState, Money } from '@/data/types';

export interface Suggestion {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
  yes: { label: string; go: () => void };
  no?: { label: string; go: () => void };
}

const until = (s: AppState, key: string, now: Date) => (s.hush?.[key] ?? '') > dayKey(now);

/** Says what a change to Money did to the number, with a way back. */
function said(title: string, before: Money) {
  const p = safePlan(getState().money, new Date());
  showToast({ title, body: p.ready ? `${gbpp(roundSafe(p.left))} safe to spend today.` : undefined, action: { label: 'Undo', onPress: () => actions.restoreMoney(before) } }, 4500);
}

/** Things Money has noticed: a bill that isn't counted, and what food really costs. */
export function moneyFinds(s: AppState, now: Date): Suggestion[] {
  const m = s.money;
  const out: Suggestion[] = [];
  if (!m.checks?.length) return out;
  const bill = likelyBill(m, now);
  if (bill && !until(s, `bill:${bill.key}`, now)) {
    out.push({
      key: `bill:${bill.key}`,
      icon: 'repeat-outline',
      title: `${bill.label} goes out every ${bill.every}`,
      body: `${gbpp(bill.amount)} again around ${onDay(dayNoOf(bill.next))}. Count it, so it can’t catch you out.`,
      yes: {
        label: 'Count it',
        go: () => {
          actions.saveFlow({ kind: 'out', label: bill.label, amount: bill.amount, date: bill.next, every: bill.every });
          said(`${bill.label} counted`, m);
        },
      },
      no: { label: 'It’s not a bill', go: () => actions.hush(`bill:${bill.key}`, 365) },
    });
  }
  const food = foodLearned(m, now);
  if (food && !until(s, 'food', now)) {
    out.push({
      key: 'food',
      icon: 'basket-outline',
      title: `Food really costs you about £${food.weekly} a week`,
      body: food.more ? `You planned ${gbpp(m.foodWeekly!)}. Use the real amount and your number stays true.` : `You planned ${gbpp(m.foodWeekly!)}, so there’s more to spend than it says.`,
      yes: {
        label: `Plan for £${food.weekly}`,
        go: () => {
          actions.setPlan({ foodWeekly: food.weekly });
          said(`Food set to £${food.weekly} a week`, m);
        },
      },
      no: { label: `Keep ${gbpp(m.foodWeekly!)}`, go: () => actions.hush('food', 28) },
    });
  }
  return out;
}

let samples: Set<string> | null = null;

/** The one thing worth saying now, most pressing first. */
export function suggestion(s: AppState, now: Date): Suggestion | null {
  const m = s.money;
  samples ??= sampleIds();

  // Money that was due: the number is wrong until this is answered.
  const pos = position(m, now);
  const late = pos?.late[0];
  if (late) {
    const f = late.flow;
    return {
      key: `landed:${late.key}`,
      icon: flowIcon(f) as never,
      title: `${hasLanded(f)} ${yourFlow(f)} landed?`,
      body: `${gbpp(f.amount)} ${isDue(f)} ${late.day === pos!.today ? 'today' : onDay(late.day)}. It isn’t counted until it’s there.`,
      yes: {
        label: `Yes, all ${gbpp(f.amount)}`,
        go: () => {
          actions.landed(late.key, f.amount);
          said(`${gbpp(f.amount)} added`, m);
        },
      },
      no: { label: 'Something else', go: () => router.push('/money') },
    };
  }

  const holiday = until(s, 'break', now) ? null : askAboutBreak({ sessions: s.sessions.filter((c) => !samples!.has(c.id)), breaks: s.breaks }, now);
  if (holiday) {
    return {
      key: 'break',
      icon: 'snow-outline',
      title: `Are classes off for ${holiday.name}?`,
      body: 'Pause your weekly classes, and you won’t be reminded about ones that aren’t on.',
      yes: { label: 'Pause classes', go: () => router.push('/breaks' as never) },
      no: { label: 'Still on', go: () => actions.hush('break', 21) },
    };
  }

  const p = planNow(s, now);
  if (p?.short && !until(s, `short:${p.short.item.id}`, now)) {
    const { item, minutes, max } = p.short;
    return {
      key: `short:${item.id}`,
      icon: 'hourglass-outline',
      title: `${item.title} needs ${studyTime(minutes)} more than you’ve got`,
      body: max ? `It would fit ${byDay(item.due, now)} if you studied up to ${studyTime(max)} a day.` : 'Even long days won’t cover it. Check the hours are right, cut it down, or ask for an extension now, not on the day.',
      yes: max
        ? {
            label: `Up to ${studyTime(max)} a day`,
            go: () => {
              const before = s.studyPrefs;
              actions.setStudyPrefs({ max });
              showToast({ title: `Up to ${studyTime(max)} a day`, body: 'It fits now. Today’s number has changed.', action: { label: 'Undo', onPress: () => actions.setStudyPrefs({ max: before?.max }) } }, 4500);
            },
          }
        : { label: 'See the plan', go: () => router.push('/study-plan' as never) },
      no: { label: 'Not now', go: () => actions.hush(`short:${item.id}`, 1) },
    };
  }

  return moneyFinds(s, now)[0] ?? null;
}

export function SuggestionCard({ x }: { x: Suggestion }) {
  return (
    <Card>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <IconTile icon={x.icon} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{x.title}</Text>
          <Text style={[type.caption, { marginTop: 1 }]}>{x.body}</Text>
        </View>
      </Row>
      <Row gap={8} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
        <Button label={x.yes.label} small onPress={x.yes.go} />
        {x.no ? <Button label={x.no.label} small variant="ghost" onPress={x.no.go} style={{ paddingHorizontal: space.md }} /> : null}
      </Row>
    </Card>
  );
}

export function SmartCard() {
  const s = useApp();
  const now = useNow();
  const x = suggestion(s, now);
  if (!x) return null;
  return (
    <View style={{ marginTop: space.md }}>
      <SuggestionCard key={x.key} x={x} />
    </View>
  );
}
