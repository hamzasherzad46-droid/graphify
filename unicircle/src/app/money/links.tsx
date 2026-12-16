import { Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Group, IconTile, ListItem, Row, Segmented, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { colors, space, type } from '@/lib/theme';
import { daysUntil, fmtDate } from '@/lib/date';
import { nextInstalment, paysMonthly } from '@/lib/money';
import { NATIONS, NATION_SHORT, TOPICS, topicLinks, type TopicKey } from '@/lib/money-links';
import type { HomeNation } from '@/data/types';

const SHORT_TO_NATION = Object.fromEntries(NATIONS.map((n) => [NATION_SHORT[n], n])) as Record<string, HomeNation>;

/** Official links for one money topic, each with a line of advice. Links open in the browser. */
export default function MoneyLinks() {
  const { topic: t } = useLocalSearchParams<{ topic?: TopicKey }>();
  const topic = TOPICS[t && t in TOPICS ? t : 'travel'];
  const s = useApp();
  const insets = useSafeAreaInsets();
  const home = s.money.home ?? 'England';
  const links = topicLinks(topic.key, { home, university: s.profile.university });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));
  const pay = nextInstalment();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={topic.title} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
        {topic.key === 'finance' ? (
          <View style={{ paddingHorizontal: space.xl, marginBottom: space.lg }}>
            <Text style={[type.micro, { marginBottom: space.sm }]}>Where do you normally live?</Text>
            <Segmented options={NATIONS.map((n) => NATION_SHORT[n])} value={NATION_SHORT[home]} onChange={(v) => actions.setHome(SHORT_TO_NATION[v])} />
            <Card tone="navy" style={{ marginTop: space.lg, padding: space.xl }}>
              <Text style={{ color: colors.lavender, fontWeight: '600', fontSize: 14 }}>{paysMonthly(home) ? 'How you’re paid' : 'Next payment'}</Text>
              <Text style={{ color: colors.white, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, marginTop: space.sm }}>
                {paysMonthly(home) ? 'Every month' : `Around ${fmtDate(pay)}`}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 20, marginTop: 6 }}>
                {paysMonthly(home)
                  ? 'SAAS pays your living-cost loan in monthly instalments. Your account has the dates.'
                  : `In about ${daysUntil(pay.toISOString())} days. Loans are paid at the start of each term; your account has the exact date.`}
              </Text>
            </Card>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginBottom: space.lg }}>
          <Card tone="lavender">
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="bulb-outline" size={20} color={colors.lavenderInk} style={{ marginTop: 1 }} />
              <Text style={[type.caption, { flex: 1, color: colors.text }]}>{topic.tip}</Text>
            </Row>
          </Card>
        </View>

        <Group>
          {links.map((l) => (
            <ListItem
              key={l.url}
              title={l.title}
              subtitle={l.body}
              left={<IconTile icon={l.icon as never} />}
              right={<Ionicons name="open-outline" size={18} color={colors.blue} />}
              chevron={false}
              subtitleLines={5}
              onPress={() => Linking.openURL(l.url)}
              accessibilityLabel={`${l.title}. ${l.body} Opens the website.`}
            />
          ))}
        </Group>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg, marginHorizontal: space.xl }]}>These open the official websites. UniCircle isn’t paid for any of them.</Text>
      </ScrollView>
    </View>
  );
}
