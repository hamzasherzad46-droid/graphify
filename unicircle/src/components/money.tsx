import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, chosen, Group, IconButton, IconTile, ListItem, PressableScale, Row } from './ui';
import { DAY_NAMES, DAY_SHORT, startOfWeek, weekday } from '@/lib/date';
import { EVERY_LABEL, FLOW_KINDS, flowIcon, gbpp, MONTH_NAMES, nextInstalment, onDay, paysMonthly } from '@/lib/money';
import { dateOf, dayNo, dayNoOf, nextOf, ymdOf } from '@/lib/safe-spend';
import { colors, radius, space, type } from '@/lib/theme';
import type { HomeNation, MoneyFlow } from '@/data/types';

/** Keeps only what an amount in pounds can be: digits, one dot, two decimal places. */
export const cleanAmount = (t: string) => t.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/(\.\d\d)\d+/, '$1');
export const toPounds = (t: string) => Math.round((Number(t) || 0) * 100) / 100;

/** A compact £ amount field. */
export function MoneyInput({ value, onChange, width = 110, label }: { value: string; onChange: (v: string) => void; width?: number; label?: string }) {
  return (
    <Row
      gap={2}
      style={{ width, height: 46, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
    >
      <Text style={[type.body, { color: colors.textMuted }]}>£</Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChange(cleanAmount(t))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={label}
        style={[type.bodyStrong, { flex: 1, minWidth: 0, width: width - 44, textAlign: 'right', paddingVertical: 0, outlineStyle: 'none' } as object]}
      />
    </Row>
  );
}

/** The one big amount a screen is about. */
export function BigAmount({ value, onChange, label, autoFocus, minus }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean; minus?: boolean }) {
  // Long balances get smaller digits, so £12,345.67 still fits a small phone.
  const size = value.length > 6 ? 40 : 52;
  return (
    <Row gap={4} style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.77, fontWeight: '700', color: minus ? colors.danger : colors.textMuted }}>{minus ? '−£' : '£'}</Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChange(cleanAmount(t).slice(0, 9))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        autoFocus={autoFocus}
        accessibilityLabel={label}
        style={[{ fontSize: size, fontWeight: '700', color: minus ? colors.danger : colors.text, width: Math.max(1, value.length) * size * 0.6 + 8, letterSpacing: -1.5, outlineStyle: 'none' } as object]}
      />
    </Row>
  );
}

/** Pick a day from a month. Days before `min` can't be picked. */
export function DayPicker({ value, onChange, min }: { value: string | null; onChange: (ymd: string) => void; min: Date }) {
  const today = dayNo(new Date());
  const from = dayNo(min);
  const at = value ? dateOf(dayNoOf(value)) : min;
  const [month, setMonth] = useState(() => new Date(at.getFullYear(), at.getMonth(), 1));
  const first = dayNo(startOfWeek(month));
  const last = dayNo(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const days = Array.from({ length: Math.ceil((last - first + 1) / 7) * 7 }, (_, i) => first + i);
  const go = (by: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1));
  const canGoBack = dayNo(month) > from;

  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={type.bodyStrong}>
          {MONTH_NAMES[month.getMonth()]} {month.getFullYear()}
        </Text>
        <Row gap={space.sm}>
          {canGoBack ? <IconButton icon="chevron-back" label="Previous month" size={40} onPress={() => go(-1)} /> : null}
          <IconButton icon="chevron-forward" label="Next month" size={40} onPress={() => go(1)} />
        </Row>
      </Row>
      <View style={{ flexDirection: 'row', marginTop: space.sm }} aria-hidden>
        {DAY_SHORT.map((d) => (
          <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: colors.textMuted }}>
            {d[0]}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
        {days.map((n) => {
          const d = dateOf(n);
          if (d.getMonth() !== month.getMonth()) return <View key={n} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const on = !!value && dayNoOf(value) === n;
          const off = n < from;
          return (
            <PressableScale
              key={n}
              disabled={off}
              onPress={() => onChange(ymdOf(n))}
              accessibilityRole="button"
              accessibilityLabel={`${DAY_NAMES[weekday(d)]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${n === today ? ', today' : ''}`}
              {...chosen(on)}
              style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1 }}
            >
              <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.blue : 'transparent', borderWidth: n === today && !on ? 1.5 : 0, borderColor: colors.blue }}>
                <Text style={{ fontSize: 16, fontWeight: on || n === today ? '700' : '500', color: on ? colors.white : colors.text }}>{d.getDate()}</Text>
              </View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const openFlow = (params: Record<string, string>) => router.push({ pathname: '/money/flow' as never, params } as never);

/** Money in, or bills: what's been added, and one tap to add another. */
export function FlowList({ kind, flows, home }: { kind: MoneyFlow['kind']; flows: MoneyFlow[]; home?: HomeNation }) {
  const now = new Date();
  const today = dayNo(now);
  const shown = flows
    .filter((f) => f.kind === kind)
    .map((f) => ({ f, next: nextOf(f, now) }))
    .filter((x) => x.next !== null)
    .sort((a, b) => a.next! - b.next!);
  const used = new Set(shown.map((x) => x.f.label));

  // A loan has to last until the one after it, so offer that one with most of it filled in.
  const loans = shown.filter((x) => x.f.label === 'Student loan' && x.f.every === 'once');
  const lastLoan = loans[loans.length - 1];
  const after = kind === 'in' && lastLoan && !paysMonthly(home) ? dayNo(nextInstalment(dateOf(lastLoan.next! + 30))) : null;
  const nextLoan = after !== null && after - today < 280 && loans.length < 3 ? after : null;

  return (
    <>
      {shown.length ? (
        <Group>
          {shown.map(({ f, next }) => (
            <ListItem
              key={f.id}
              title={f.label}
              subtitle={`${f.every === 'once' ? '' : `${EVERY_LABEL[f.every]} · next `}${onDay(next!)}${f.maybe ? ' · not certain' : ''}`}
              left={<IconTile icon={flowIcon(f) as never} color={kind === 'in' ? colors.success : colors.textMuted} bg={kind === 'in' ? colors.successSoft : colors.surfaceAlt} />}
              right={<Text style={type.bodyStrong}>{gbpp(f.amount)}</Text>}
              onPress={() => openFlow({ id: f.id })}
              accessibilityLabel={`${f.label}, ${gbpp(f.amount)}, ${EVERY_LABEL[f.every].toLowerCase()}, next ${onDay(next!)}. Edit`}
              chevron={false}
            />
          ))}
        </Group>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.xl, marginTop: shown.length ? space.md : 0 }}>
        {nextLoan ? <Chip icon="add" label={`Next loan, around ${onDay(nextLoan)}`} onPress={() => openFlow({ kind, label: 'Student loan', amount: String(lastLoan.f.amount), date: ymdOf(nextLoan) })} /> : null}
        {FLOW_KINDS[kind]
          .filter((k) => !used.has(k.label))
          .map((k) => (
            <Chip key={k.label} icon={k.icon as never} label={k.label} onPress={() => openFlow({ kind, label: k.label })} />
          ))}
        <Chip icon="add" label="Something else" onPress={() => openFlow({ kind })} />
      </View>
    </>
  );
}

/** A quiet line with an icon, for a hint or a promise. */
export function Note({ icon, children, color = colors.textMuted }: { icon: React.ComponentProps<typeof Ionicons>['name']; children: React.ReactNode; color?: string }) {
  return (
    <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={17} color={color} style={{ marginTop: 2 }} />
      <Text style={[type.caption, { flex: 1 }]}>{children}</Text>
    </Row>
  );
}
