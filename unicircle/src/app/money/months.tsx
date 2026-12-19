import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, chosen, Group, IconTile, ListItem, PressableScale, Row, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { useApp } from '@/store';
import { catOf, gbpp, monthByCategory, monthTotals, MONTH_NAMES as MONTHS } from '@/lib/money';
import { useNow } from '@/lib/useNow';
import { colors, radius, space, type } from '@/lib/theme';
import { fmtDate } from '@/lib/date';


/**
 * Money, month by month: what was spent in each of the last six months, and where a month's money
 * went, category by category, biggest first.
 */
export default function MonthByMonth() {
  const s = useApp();
  const now = useNow();
  const insets = useSafeAreaInsets();
  const months = monthTotals(s.money, now, 6);
  const [picked, setPicked] = useState(months.length - 1);
  const [open, setOpen] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const cur = months[picked];
  const before = picked > 0 ? months[picked - 1] : null;
  const isNow = picked === months.length - 1;
  const cats = monthByCategory(s.money, cur.start);
  const biggest = cats[0]?.amount || 0;
  const max = Math.max(...months.map((m) => m.total));
  const H = 120;
  const name = MONTHS[cur.start.getMonth()];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Month by month" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingTop: space.md, paddingBottom: insets.bottom + 48 }}>
        <View style={{ paddingHorizontal: space.xl }}>
          <Text style={type.caption}>{isNow ? `${name} so far` : `${name} ${cur.start.getFullYear()}`}</Text>
          <Text style={{ fontSize: 40, fontWeight: '800', color: colors.text, letterSpacing: -1, marginTop: 2 }} accessibilityRole="header">
            {gbpp(cur.total)}
          </Text>
          <Text style={[type.caption, { marginTop: 2 }]}>
            {before ? `${MONTHS[before.start.getMonth()]}: ${gbpp(before.total)} in all` : 'Spent'}
          </Text>

          {/* The last six months as columns. Tap one to look at it. */}
          <Card style={{ marginTop: space.xl, paddingVertical: space.md }}>
            <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1, borderBottomColor: colors.border }}>
              {months.map((m, i) => {
                const on = i === picked;
                const h = max ? Math.max(m.total ? 3 : 0, (m.total / max) * (H - 8)) : 0;
                return (
                  <Pressable
                    key={i}
                    onPress={() => (setPicked(i), setOpen(null))}
                    accessibilityRole="button"
                    accessibilityLabel={`${MONTHS[m.start.getMonth()]}: ${gbpp(m.total)}`}
                    {...chosen(on)}
                    style={{ flex: 1, height: H, alignItems: 'center', justifyContent: 'flex-end' }}
                  >
                    <View style={{ width: '50%', maxWidth: 24, height: h, backgroundColor: colors.blue, opacity: on ? 1 : 0.45, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', marginTop: 6 }} importantForAccessibility="no-hide-descendants">
              {months.map((m, i) => (
                <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: i === picked ? colors.text : colors.textFaint, fontWeight: i === picked ? '700' : '500' }}>
                  {MONTHS[m.start.getMonth()].slice(0, 3)}
                </Text>
              ))}
            </View>
          </Card>
          <PressableScale onPress={() => setTable((v) => !v)} accessibilityRole="button" aria-expanded={table} style={{ alignSelf: 'flex-start', paddingVertical: 10, marginTop: space.sm }}>
            <Row gap={6}>
              <Ionicons name={table ? 'chevron-up' : 'list-outline'} size={16} color={colors.blue} />
              <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{table ? 'Hide the numbers' : 'Show the numbers'}</Text>
            </Row>
          </PressableScale>
          {table ? (
            <View>
              {[...months].reverse().map((m) => (
                <Row key={m.start.toISOString()} style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={type.caption}>
                    {MONTHS[m.start.getMonth()]} {m.start.getFullYear()}
                  </Text>
                  <Text style={[type.caption, { color: colors.text, fontVariant: ['tabular-nums'] }]}>{gbpp(m.total)}</Text>
                </Row>
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ marginTop: space.xxl }}>
          <Text style={[type.heading, { paddingHorizontal: space.xl, marginBottom: space.md }]} accessibilityRole="header">
            Where it went in {name}
          </Text>
          {cats.length ? (
            <Group>
              {cats.map((c) => {
                const cat = catOf(c.key);
                const share = cur.total ? Math.round((c.amount / cur.total) * 100) : 0;
                const expanded = open === c.key;
                return (
                  <View key={c.key}>
                    <ListItem
                      title={cat.label}
                      subtitle={`${c.items.length} time${c.items.length === 1 ? '' : 's'} · ${share}% of ${name}`}
                      left={<IconTile icon={cat.icon as never} color={cat.color} bg={colors.surfaceAlt} />}
                      right={<Text style={[type.bodyStrong, { fontVariant: ['tabular-nums'] }]}>{gbpp(c.amount)}</Text>}
                      chevron={false}
                      onPress={() => setOpen(expanded ? null : c.key)}
                      accessibilityLabel={`${cat.label}: ${gbpp(c.amount)}, ${c.items.length} times, ${share} percent. ${expanded ? 'Hide' : 'Show'} what was spent`}
                      below={
                        <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.blueSoft, marginTop: 8, overflow: 'hidden' }}>
                          <View style={{ width: `${biggest ? (c.amount / biggest) * 100 : 0}%`, height: 6, borderRadius: radius.pill, backgroundColor: colors.blue }} />
                        </View>
                      }
                    />
                    {expanded
                      ? c.items.map((x) => (
                          <ListItem
                            key={x.id}
                            title={x.note || cat.label}
                            subtitle={fmtDate(x.at)}
                            right={<Text style={[type.caption, { color: colors.text }]}>{gbpp(x.amount)}</Text>}
                            onPress={() => router.push({ pathname: '/money/spend', params: { id: x.id } })}
                            accessibilityLabel={`${gbpp(x.amount)} on ${x.note || cat.label}, ${fmtDate(x.at)}. Edit`}
                            chevron={false}
                          />
                        ))
                      : null}
                  </View>
                );
              })}
            </Group>
          ) : (
            <Text style={[type.caption, { paddingHorizontal: space.xl, lineHeight: 21 }]}>Nothing added in {name}. Spending you add on the Money tab shows up here.</Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
