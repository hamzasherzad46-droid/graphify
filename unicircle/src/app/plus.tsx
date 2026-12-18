import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Empty, FadeIn, ProgressBar, Row, SheetHeader, Tag } from '@/components/ui';
import { actions, useApp } from '@/store';
import { refreshPlan, socialAvailable, syncBilling } from '@/lib/social';
import { PlusSection } from '@/components/plus-section';
import { showToast } from '@/lib/toast';
import type { PlanInfo, UsageKind } from '@/data/types';
import { colors, space, type } from '@/lib/theme';

const KIND_ORDER: { kind: UsageKind; label: string; unit?: string }[] = [
  { kind: 'transcribeMinutes', label: 'Lecture transcription', unit: 'min' },
  { kind: 'summaries', label: 'AI lecture summaries' },
  { kind: 'flashcardSets', label: 'AI flashcard sets' },
  { kind: 'quizzes', label: 'AI quizzes and mock exams' },
  { kind: 'assistant', label: 'AI assistant requests' },
];

const FEATURE_ROWS: { key: keyof PlanInfo['features']; label: string }[] = [
  { key: 'revisionPlan', label: 'AI revision plans for exams' },
  { key: 'revisionPack', label: 'Revision packs' },
  { key: 'analytics', label: 'Study insights' },
];

const resetDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** Your plan: what's included, how much of this month's AI you've used, and (when it's on sale) Plus. */
export default function PlanScreen() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const plan = s.plan;
  const [loading, setLoading] = useState(true);
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const [confirming, setConfirming] = useState(checkout === 'done');

  const load = async () => {
    setLoading(true);
    // The last plan stays on screen if the server can't be reached.
    await refreshPlan();
    setLoading(false);
  };
  useEffect(() => {
    if (!socialAvailable) return setLoading(false);
    if (checkout === 'done') confirmPayment();
    else load();
    if (checkout === 'cancelled') showToast({ title: 'No payment taken', body: 'You’re still on the Free plan.', icon: 'close-circle-outline', quiet: true });
    // Clear ?checkout= from the address, so a reload doesn't confirm again.
    if (checkout) setTimeout(() => router.setParams({ checkout: undefined }), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Back from Stripe after paying: the server checks with Stripe that it really went through. */
  const confirmPayment = async () => {
    let found = false;
    for (let i = 0; i < 4 && !found; i++) {
      if (i) await new Promise((r) => setTimeout(r, 2500));
      found = await syncBilling().catch(() => false);
    }
    setConfirming(false);
    setLoading(false);
    showToast(
      found
        ? { title: 'Welcome to Plus', body: 'Your new AI allowances are ready.', icon: 'sparkles' }
        : { title: 'We couldn’t confirm your payment yet', body: 'If you paid, tap Restore purchases in a minute.', icon: 'time-outline' },
    );
  };

  const isPlus = plan?.plan === 'plus';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Your plan" onClose={() => router.back()} />
      {!socialAvailable ? (
        <Empty icon="cloud-offline-outline" title="Plans aren’t set up here" body="This copy of UniCircle isn’t connected to the UniCircle server, so study tools run on your phone." />
      ) : confirming || (!plan && loading) ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.textMuted} />
          <Text style={[type.caption, { marginTop: space.md }]}>{confirming ? 'Confirming your payment with Stripe…' : 'Getting your plan…'}</Text>
        </View>
      ) : !plan ? (
        <Empty icon="cloud-offline-outline" title="Couldn’t load your plan" body="Check your connection and try again." action="Try again" onAction={load} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 48, gap: space.lg }}>
          <FadeIn>
            <Card tone="navy" style={{ padding: space.xl }}>
              <Row gap={8}>
                <Ionicons name={isPlus ? 'sparkles' : 'leaf-outline'} size={18} color={colors.lavender} />
                <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 15 }}>{plan.owner ? 'Admin · Plus included' : 'Current plan'}</Text>
              </Row>
              <Text style={{ color: colors.white, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, marginTop: 6 }}>{isPlus ? 'UniCircle Plus' : 'UniCircle Free'}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 15, lineHeight: 21, marginTop: 6 }}>
                {plan.subscription?.cancelAtPeriodEnd && plan.subscription.endsAt
                  ? `Plus ends on ${resetDate(plan.subscription.endsAt)}. You keep it until then.`
                  : plan.subscription?.renews
                    ? `Renews on ${resetDate(plan.subscription.renews)}.`
                    : `AI allowances reset on ${resetDate(plan.resetsAt)}.`}
              </Text>
            </Card>
          </FadeIn>

          {!plan.ai ? (
            <Notice icon="information-circle-outline" text="UniCircle AI isn’t switched on right now. Study tools run on your phone from your own notes, and nothing is counted." />
          ) : plan.aiNeedsVerify ? (
            <Notice icon="school-outline" text="Confirm your university email in the Circle tab to use UniCircle AI. One allowance per student, so we check it’s you." />
          ) : null}

          <FadeIn delay={40}>
            <Text style={[type.heading, { marginBottom: space.md }]}>This month</Text>
            <Card>
              {KIND_ORDER.map(({ kind, label, unit }, i) => {
                const used = plan.used[kind] || 0;
                const limit = plan.limits[kind];
                const left = Math.max(0, limit - used);
                return (
                  <View key={kind} style={{ paddingTop: i ? space.md : 0, marginTop: i ? space.md : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                    <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
                      <Text style={[type.caption, { fontVariant: ['tabular-nums'], color: left === 0 ? colors.warning : colors.textMuted, fontWeight: '600' }]}>
                        {used} of {limit}
                        {unit ? ` ${unit}` : ''}
                      </Text>
                    </Row>
                    <ProgressBar value={limit ? used / limit : 0} color={left === 0 ? colors.warning : colors.blue} />
                  </View>
                );
              })}
            </Card>
            <Text style={[type.caption, { marginTop: space.sm }]}>
              When an allowance runs out, your phone’s own study tools take over until {resetDate(plan.resetsAt)}. They pick sentences from your notes and aren’t AI.
            </Text>
          </FadeIn>

          {plan.compare ? (
            <FadeIn delay={80}>
              <Text style={[type.heading, { marginBottom: space.md, marginTop: space.md }]}>Free and Plus</Text>
              <Card>
                <Row style={{ marginBottom: space.sm }}>
                  <Text style={[type.caption, { flex: 1 }]} />
                  <Text style={[type.caption, { width: 64, textAlign: 'right', fontWeight: '700' }]}>Free</Text>
                  <Text style={[type.caption, { width: 64, textAlign: 'right', fontWeight: '700', color: colors.blue }]}>Plus</Text>
                </Row>
                {KIND_ORDER.map(({ kind, label, unit }) => (
                  <Row key={kind} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={[type.caption, { flex: 1, color: colors.text }]}>{label}</Text>
                    <Text style={[type.caption, { width: 64, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>
                      {plan.compare!.free.limits[kind]}
                      {unit ? ` ${unit}` : ''}
                    </Text>
                    <Text style={[type.caption, { width: 64, textAlign: 'right', fontVariant: ['tabular-nums'], color: colors.text, fontWeight: '600' }]}>
                      {plan.compare!.plus.limits[kind]}
                      {unit ? ` ${unit}` : ''}
                    </Text>
                  </Row>
                ))}
                {FEATURE_ROWS.map(({ key, label }) => (
                  <Row key={key} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={[type.caption, { flex: 1, color: colors.text }]}>{label}</Text>
                    <View style={{ width: 64, alignItems: 'flex-end' }}>
                      <Ionicons name={plan.compare!.free.features[key] ? 'checkmark' : 'remove'} size={16} color={colors.textFaint} />
                    </View>
                    <View style={{ width: 64, alignItems: 'flex-end' }}>
                      <Ionicons name={plan.compare!.plus.features[key] ? 'checkmark' : 'remove'} size={16} color={colors.blue} />
                    </View>
                  </Row>
                ))}
                <Text style={[type.caption, { marginTop: space.md }]}>Monthly allowances, per student. Everything else in UniCircle is free.</Text>
              </Card>
            </FadeIn>
          ) : null}

          <FadeIn delay={120}>
            <PlusSection plan={plan} />
          </FadeIn>

          {plan.ai && !plan.aiNeedsVerify ? (
            <Card>
              <Row gap={space.md}>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>Use UniCircle AI</Text>
                  <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>
                    {s.aiConsent === false
                      ? 'Off. Study tools run on your phone and nothing is sent.'
                      : s.aiConsent === undefined
                        ? 'You’ll be asked the first time AI is needed. Notes and recordings you use with AI are sent to the UniCircle server and processed by Cloudflare Workers AI.'
                        : 'Notes and recordings you use with AI are sent to the UniCircle server and processed by Cloudflare Workers AI. Nothing is kept or used to train AI.'}
                  </Text>
                </View>
                <Switch
                  value={s.aiConsent === true}
                  onValueChange={(v) => actions.setAiConsent(v)}
                  trackColor={{ true: colors.blue, false: colors.border }}
                  accessibilityLabel="Use UniCircle AI"
                />
              </Row>
            </Card>
          ) : null}
          <Row style={{ justifyContent: 'center' }}>
            <Tag label={plan.ai && s.aiConsent !== false ? 'AI runs on the UniCircle server' : 'Study tools run on this phone'} />
          </Row>
        </ScrollView>
      )}
    </View>
  );
}

function Notice({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <Card tone="lavender">
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={icon} size={20} color={colors.lavenderInk} />
        <Text style={[type.caption, { flex: 1, color: colors.text, lineHeight: 21 }]}>{text}</Text>
      </Row>
    </Card>
  );
}
