import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, Row, Section, SheetHeader } from '@/components/ui';
import { DayPicker, FlowList, MoneyInput, toPounds } from '@/components/money';
import { goBack } from '@/components/doc';
import { actions, useApp } from '@/store';
import { onDay } from '@/lib/money';
import { dayNoOf } from '@/lib/safe-spend';
import { colors, space, type } from '@/lib/theme';

/** Everything the number is worked out from, in one place. */
export default function MoneyPlan() {
  const m = useApp().money;
  const insets = useSafeAreaInsets();
  const [picking, setPicking] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Your plan" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <Section title="Money in">
          <FlowList kind="in" flows={m.flows || []} home={m.home} />
        </Section>
        <Section title="Rent and bills">
          <FlowList kind="out" flows={m.flows || []} />
        </Section>
        <Section title="Always kept back">
          <View style={{ paddingHorizontal: space.xl, gap: space.xl }}>
            <Amount title="Food each week" body="Kept back every week. Add your food shops and they come out of this." value={m.foodWeekly} onChange={(n) => actions.setPlan({ foodWeekly: n })} />
            <Amount title="Never go below" body="A cushion that’s never counted as spare." value={m.keep} onChange={(n) => actions.setPlan({ keep: n || undefined })} />
            <Amount title="Arranged overdraft" body="Your limit, if your bank has agreed one." value={m.overdraft} onChange={(n) => actions.setPlan({ overdraft: n || undefined, ...(n ? null : { useOverdraft: false }) })} />
            {m.overdraft ? (
              <Row gap={space.md}>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>Count my overdraft as money to spend</Text>
                  <Text style={type.caption}>It has to be paid back, so it’s off unless you need it.</Text>
                </View>
                <Switch value={!!m.useOverdraft} onValueChange={(v) => actions.setPlan({ useOverdraft: v })} accessibilityLabel="Count my overdraft as money to spend" />
              </Row>
            ) : null}
          </View>
        </Section>
        <Section title="Make it last longer">
          <View style={{ paddingHorizontal: space.xl }}>
            <Text style={type.caption}>We plan up to your last money in. Pick a later day if it has to stretch further, like the end of summer.</Text>
            <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.md, marginBottom: picking ? space.md : 0 }}>
              <Chip icon="calendar-outline" label={m.lastUntil ? `Until ${onDay(dayNoOf(m.lastUntil))}` : 'Pick a day'} active={!!m.lastUntil} onPress={() => setPicking((v) => !v)} />
              {m.lastUntil ? <Chip label="Clear" onPress={() => (setPicking(false), actions.setPlan({ lastUntil: undefined }))} /> : null}
            </Row>
            {picking ? <DayPicker value={m.lastUntil ?? null} onChange={(d) => (setPicking(false), actions.setPlan({ lastUntil: d }))} min={new Date()} /> : null}
          </View>
        </Section>
      </ScrollView>
    </View>
  );
}

function Amount({ title, body, value, onChange }: { title: string; body: string; value?: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <Row gap={space.md}>
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{title}</Text>
        <Text style={type.caption}>{body}</Text>
      </View>
      <MoneyInput value={text} onChange={(t) => (setText(t), onChange(toPounds(t)))} label={title} width={104} />
    </Row>
  );
}
