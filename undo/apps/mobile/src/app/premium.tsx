import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PREMIUM_TIER_NAMES, PREMIUM_TIERS, type PremiumCheckoutSyncDto, type PremiumRedirectDto, type PremiumStateDto, type PremiumTier } from '@undo/shared';
import { errorMessage, get, post } from '../lib/api';
import { keys } from '../lib/cache';
import { useSession } from '../lib/session';
import { Button, Header, Loading, Notice, Screen, Section, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { goBack } from '../features/navigation';
import { longDate, planLength, planPrice } from '../features/premium';
import { radii, spacing, useColors } from '../ui/theme';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Leaves the app for Stripe's own page (payment or billing). Web only. */
function goTo(url: string) {
  if (typeof window !== 'undefined') window.location.assign(url);
}

type Return =
  | { kind: 'checking' }
  | { kind: 'done'; tier: PremiumTier | null }
  | { kind: 'waiting' }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string };

const tierName = (t: PremiumTier | null | undefined) => (t ? PREMIUM_TIER_NAMES[t] : 'UNDO+ or UNDUX');

export default function Premium() {
  const c = useColors();
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const params = useLocalSearchParams<{ checkout?: string; session_id?: string; tier?: string }>();
  const state = useQuery({ queryKey: keys.premium, queryFn: () => get<PremiumStateDto>('/v1/premium'), refetchOnMount: 'always' });
  const [chosen, setChosen] = useState<string | null>(null);
  // A link can open a tier directly (for example "See UNDUX" from Likes you).
  const [tierChoice, setTierChoice] = useState<PremiumTier | null>(
    (PREMIUM_TIERS as readonly string[]).includes(params.tier ?? '') ? (params.tier as PremiumTier) : null,
  );
  const [busy, setBusy] = useState<'checkout' | 'portal' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [back, setBack] = useState<Return | null>(null);
  const handled = useRef(false);
  const web = Platform.OS === 'web';

  // Back from Stripe Checkout: confirm with Stripe straight away instead of waiting for its notification.
  useEffect(() => {
    if (handled.current) return;
    const checkout = params.checkout;
    const sessionId = params.session_id;
    if (checkout === 'cancelled') {
      handled.current = true;
      setBack({ kind: 'cancelled' });
      router.setParams({ checkout: undefined, session_id: undefined });
      return;
    }
    if (checkout !== 'done' || !sessionId) return;
    handled.current = true;
    setBack({ kind: 'checking' });
    void (async () => {
      try {
        for (let attempt = 0; attempt < 6; attempt++) {
          const res = await post<PremiumCheckoutSyncDto>('/v1/premium/checkout/sync', { sessionId });
          if (res.status.active && res.status.source === 'subscription') {
            setBack({ kind: 'done', tier: res.status.tier });
            break;
          }
          if (res.checkout === 'expired') {
            setBack({ kind: 'error', message: 'That checkout expired before it was finished. Nothing was charged.' });
            break;
          }
          if (attempt === 5) setBack({ kind: 'waiting' });
          else await sleep(2000);
        }
      } catch (err) {
        setBack({ kind: 'error', message: errorMessage(err) });
      } finally {
        router.setParams({ checkout: undefined, session_id: undefined });
        void qc.invalidateQueries({ queryKey: keys.premium });
      }
    })();
  }, [params.checkout, params.session_id, qc]);

  const data = state.data;
  const status = data?.status;
  const allPlans = data?.plans ?? [];
  // A tier is shown when it's on sale or the person has it; with nothing on sale, all are shown for information.
  const tiers = (data?.tiers ?? []).filter((t) => !allPlans.length || allPlans.some((p) => p.tier === t.tier) || status?.tier === t.tier);
  const viewing = tiers.find((t) => t.tier === tierChoice) ?? tiers.find((t) => t.tier === status?.tier) ?? tiers[0] ?? null;
  const plans = allPlans.filter((p) => p.tier === viewing?.tier);
  const selected = plans.find((p) => p.priceId === chosen) ?? plans[0] ?? null;
  const mine = !!status?.active && status.tier === viewing?.tier;
  const subscribed = status?.active && status.source === 'subscription';
  const canManage = web && !!capabilities?.features.premium && !!status?.manageable;

  async function checkout() {
    if (!selected) return;
    setBusy('checkout');
    setError(null);
    try {
      const { url } = await post<PremiumRedirectDto>('/v1/premium/checkout', { priceId: selected.priceId });
      goTo(url);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  async function manage() {
    setBusy('portal');
    setError(null);
    try {
      const { url } = await post<PremiumRedirectDto>('/v1/premium/portal');
      goTo(url);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Header title="Membership" onBack={() => goBack('/you')} />

      {back?.kind === 'checking' ? <Notice>Confirming your payment with Stripe…</Notice> : null}
      {back?.kind === 'done' ? <Notice tone="success">{tierName(back.tier)} is on. Thank you!</Notice> : null}
      {back?.kind === 'waiting' ? (
        <Notice tone="warning">
          Stripe hasn’t confirmed the payment yet. If it went through, it switches on within a few minutes. Pull down or reopen this
          page to check.
        </Notice>
      ) : null}
      {back?.kind === 'cancelled' ? <Notice>Checkout cancelled. Nothing was charged.</Notice> : null}
      {back?.kind === 'error' ? <Notice tone="danger">{back.message}</Notice> : null}

      {state.isLoading ? (
        <Loading />
      ) : state.error || !data || !status ? (
        <>
          <Notice tone="danger">{errorMessage(state.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void state.refetch()} />
        </>
      ) : (
        <View>
          {status.active && status.until ? (
            <View
              style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.lg, marginBottom: spacing.lg, gap: 4 }}
              testID="premium-status"
            >
              <Text variant="title">You have {tierName(status.tier)}</Text>
              <Text muted>
                {status.source === 'staff_grant'
                  ? `Given by the UNDO team, until ${longDate(status.until)}. Nothing to pay.`
                  : status.renews
                    ? `Renews on ${longDate(status.until)}.`
                    : `Ends on ${longDate(status.until)}. It won’t renew.`}
              </Text>
            </View>
          ) : null}
          {status.problem === 'payment_failed' ? (
            <Notice tone="warning">
              Your last payment didn’t go through. Stripe will try again; update your card in “Manage subscription” to keep it.
            </Notice>
          ) : null}

          {tiers.length > 1 ? (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Membership"
              style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}
            >
              {tiers.map((t) => {
                const on = viewing?.tier === t.tier;
                return (
                  <Pressable
                    key={t.tier}
                    accessibilityRole="radio"
                    aria-checked={on}
                    accessibilityLabel={t.name}
                    onPress={() => {
                      setTierChoice(t.tier);
                      setChosen(null);
                      setError(null);
                    }}
                    testID={`tier-${t.tier}`}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: spacing.md,
                      borderRadius: radii.card,
                      borderWidth: 2,
                      borderColor: on ? c.primary : c.border,
                      backgroundColor: on ? c.primary : 'transparent',
                    }}
                  >
                    <Text variant="title" style={{ color: on ? c.onPrimary : c.text }}>
                      {t.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {viewing ? (
            <Section title={mine ? 'What you get' : `What ${viewing.name} adds`}>
              {viewing.benefits.map((b) => (
                <View key={b.id} style={{ flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm }} testID={`benefit-${b.id}`}>
                  <Icon name="check" size={22} color={c.primaryText} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="title">{b.title}</Text>
                    <Text variant="secondary" muted>
                      {b.detail}
                    </Text>
                  </View>
                </View>
              ))}
            </Section>
          ) : null}

          {subscribed && viewing && !mine ? (
            <Notice>
              {viewing.tier === 'undux'
                ? `You have ${tierName(status.tier)}. To move up to UNDUX, use “Manage subscription” below.`
                : `You have ${tierName(status.tier)}. To move down to ${viewing.name}, use “Manage subscription” below; it starts at your next renewal.`}
            </Notice>
          ) : null}

          {canManage ? (
            <Button
              label="Manage subscription"
              kind="secondary"
              onPress={manage}
              loading={busy === 'portal'}
              accessibilityHint="Opens Stripe’s billing page: switch between UNDO+ and UNDUX, change plan, update your card, see receipts or cancel"
              style={{ marginBottom: spacing.sm }}
              testID="premium-manage"
            />
          ) : null}
          {canManage ? (
            <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
              Opens Stripe’s billing page, where you can switch between UNDO+ and UNDUX, change plan length, update your card, see
              receipts or cancel.
            </Text>
          ) : null}

          {!subscribed ? (
            !capabilities?.features.premium ? (
              status.active ? null : <Notice>UNDO+ and UNDUX aren’t on sale yet.</Notice>
            ) : !web ? (
              <Notice>Buying UNDO+ or UNDUX in this app isn’t available yet.</Notice>
            ) : !data.available ? (
              <Notice tone="warning">{data.unavailableReason ?? 'UNDO+ and UNDUX aren’t on sale right now.'}</Notice>
            ) : !plans.length ? (
              <Notice>{viewing ? `${viewing.name} isn’t on sale right now.` : 'Nothing is on sale right now.'}</Notice>
            ) : (
              <Section title={viewing ? `${viewing.name} plans` : 'Plans'}>
                {status.active ? (
                  <Text variant="secondary" muted style={{ marginBottom: spacing.md }}>
                    Buying now starts a paid subscription straight away. It doesn’t wait for the time you were given to run out.
                  </Text>
                ) : null}
                <View accessibilityRole="radiogroup" style={{ gap: spacing.sm, marginBottom: spacing.md }}>
                  {plans.map((p) => {
                    const on = selected?.priceId === p.priceId;
                    return (
                      <Pressable
                        key={p.priceId}
                        accessibilityRole="radio"
                        aria-checked={on}
                        accessibilityLabel={`${p.name}, ${planLength(p)}: ${planPrice(p)}${p.taxIncluded ? ', including VAT' : ''}`}
                        onPress={() => setChosen(p.priceId)}
                        testID="premium-plan"
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: spacing.md,
                          padding: spacing.md,
                          borderRadius: radii.card,
                          borderWidth: 2,
                          borderColor: on ? c.primary : c.border,
                        }}
                      >
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            borderWidth: 2,
                            borderColor: on ? c.primary : c.textSecondary,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text variant="title">{planLength(p)}</Text>
                          <Text variant="secondary" muted>
                            {planPrice(p)}
                            {p.taxIncluded ? ' · includes VAT' : ''}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                {error ? <Notice tone="danger">{error}</Notice> : null}
                <Button
                  label={selected ? `Continue · ${tierName(selected.tier)} · ${planPrice(selected)}` : 'Continue to payment'}
                  onPress={checkout}
                  loading={busy === 'checkout'}
                  disabled={!selected}
                  testID="premium-checkout"
                />
                <Text variant="secondary" muted style={{ marginTop: spacing.sm }}>
                  You’ll pay on Stripe’s secure page; UNDO never sees your card details.
                  {selected ? ` ${planPrice(selected)}, renewing automatically until you cancel.` : ''}
                </Text>
              </Section>
            )
          ) : error ? (
            <Notice tone="danger">{error}</Notice>
          ) : null}

          <Section title="Good to know">
            {data.terms.map((t) => (
              <Text key={t} variant="secondary" muted style={{ marginBottom: spacing.sm }}>
                {t}
              </Text>
            ))}
          </Section>
        </View>
      )}
    </Screen>
  );
}
