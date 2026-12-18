import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, PressableScale, Row, Tag } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { ApiError, openBillingPage, setPlusCancelled, startCheckout, syncBilling } from '@/lib/social';
import { showToast } from '@/lib/toast';
import type { PlanInfo } from '@/data/types';
import { colors, radius, space, type } from '@/lib/theme';

const longDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const oops = (title: string, e: unknown) =>
  showToast({ title, body: e instanceof ApiError ? e.message : 'Check your connection and try again.', icon: 'alert-circle-outline' });

/**
 * Buying, cancelling and restoring Plus. Payment is on Stripe's own secure page, on the web only:
 * in the iPhone app Plus will be bought with Apple's in-app purchase, so it isn't sold there yet.
 */
export function PlusSection({ plan }: { plan: PlanInfo }) {
  const [choice, setChoice] = useState<'plus_annual' | 'plus_monthly'>('plus_annual');
  const [busy, setBusy] = useState<null | 'buy' | 'cancel' | 'resume' | 'portal' | 'restore'>(null);
  const web = Platform.OS === 'web';
  const sub = plan.subscription;
  const isPlus = plan.plan === 'plus';

  const run = async (what: NonNullable<typeof busy>, fn: () => Promise<void>, failTitle: string) => {
    if (busy) return;
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      oops(failTitle, e);
    } finally {
      setBusy(null);
    }
  };
  const restore = () =>
    run(
      'restore',
      async () => {
        const found = await syncBilling();
        showToast(found ? { title: 'Plus restored', body: 'Your Plus subscription is on this account.', icon: 'sparkles' } : { title: 'No Plus subscription found', body: 'Nothing has been bought with this account.', icon: 'search-outline' });
      },
      'Couldn’t check your purchases',
    );
  const restoreLink = (
    <PressableScale onPress={restore} style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12 }} accessibilityLabel="Restore purchases">
      <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>{busy === 'restore' ? 'Checking…' : 'Restore purchases'}</Text>
    </PressableScale>
  );

  // The admin's Plus is included.
  if (plan.owner) return null;

  // A paid subscription: manage it.
  if (sub) {
    const price = plan.prices[sub.price];
    return (
      <View style={{ gap: space.sm }}>
        <Card>
          <Text style={type.micro}>Your subscription</Text>
          <Text style={[type.bodyStrong, { marginTop: space.sm }]}>
            Plus {sub.price === 'plus_annual' ? 'yearly' : 'monthly'}
            {price ? ` · ${price.label}` : ''}
          </Text>
          <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>
            {sub.status === 'past_due'
              ? 'Your last payment didn’t go through. Update your card to keep Plus.'
              : sub.cancelAtPeriodEnd
                ? `Cancelled. You keep Plus until ${longDate(sub.endsAt)}, and you won’t be charged again.`
                : `Renews on ${longDate(sub.renews)}. Cancel any time and Plus runs to the end of the period you’ve paid for.`}
          </Text>
          {sub.test ? (
            <View style={{ alignItems: 'flex-start', marginTop: space.sm }}>
              <Tag label="Test mode · no real money" color={colors.warning} bg={colors.warningSoft} />
            </View>
          ) : null}
          <View style={{ gap: space.sm, marginTop: space.lg }}>
            {sub.cancelAtPeriodEnd ? (
              <Button label="Keep Plus" icon="sparkles" loading={busy === 'resume'} onPress={() => run('resume', async () => {
                await setPlusCancelled(false);
                showToast({ title: 'You’re keeping Plus', body: 'It will renew as normal.', icon: 'sparkles' });
              }, 'Couldn’t keep Plus')} />
            ) : null}
            {web ? <Button label="Change card or see receipts" icon="card-outline" variant="secondary" loading={busy === 'portal'} onPress={() => run('portal', openBillingPage, 'Couldn’t open billing')} /> : null}
            {!sub.cancelAtPeriodEnd ? (
              <Button
                label="Cancel Plus"
                variant="ghost"
                loading={busy === 'cancel'}
                onPress={() =>
                  confirm('Cancel Plus?', `You keep Plus until ${longDate(sub.renews)} and won’t be charged again. You can change your mind before then.`, 'Cancel Plus', () =>
                    run('cancel', async () => {
                      await setPlusCancelled(true);
                      showToast({ title: 'Plus is cancelled', body: `You keep it until ${longDate(sub.renews)}.`, icon: 'checkmark-circle' });
                    }, 'Couldn’t cancel Plus'),
                  )
                }
              />
            ) : null}
          </View>
        </Card>
        {restoreLink}
      </View>
    );
  }

  if (isPlus) return null;

  if (!plan.payments.on)
    return (
      <Card tone="lavender">
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="time-outline" size={20} color={colors.lavenderInk} />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>Plus isn’t on sale yet</Text>
            <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>
              It will be {Object.values(plan.prices).map((p) => p.label).join(' or ')}. Your Free plan carries on as it is.
            </Text>
          </View>
        </Row>
      </Card>
    );

  if (!web)
    return (
      <View style={{ gap: space.sm }}>
        <Card tone="lavender">
          <Text style={type.bodyStrong}>Plus isn’t available in the iPhone app yet</Text>
          <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>Your Free plan carries on as it is. If you already have Plus, tap Restore purchases.</Text>
        </Card>
        {restoreLink}
      </View>
    );

  const yearly = plan.prices.plus_annual;
  const monthly = plan.prices.plus_monthly;
  const save = yearly && monthly ? Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100) : 0;
  const option = (key: 'plus_annual' | 'plus_monthly', title: string, label: string, note?: string) => {
    const on = choice === key;
    return (
      <PressableScale
        key={key}
        onPress={() => setChoice(key)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${title}, ${label}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, borderWidth: 2, borderColor: on ? colors.blue : colors.border, backgroundColor: colors.surface }}
      >
        <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.blue : colors.textFaint} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{title}</Text>
          <Text style={type.caption}>{label}</Text>
        </View>
        {note ? <Tag label={note} color={colors.success} bg={colors.successSoft} /> : null}
      </PressableScale>
    );
  };

  return (
    <View style={{ gap: space.sm }}>
      <Card>
        <Text style={type.subheading}>Get UniCircle Plus</Text>
        <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>More AI every month for lectures, revision and exams.</Text>
        <View style={{ gap: space.sm, marginTop: space.lg }}>
          {yearly ? option('plus_annual', 'Yearly', yearly.label, save > 0 ? `Save ${save}%` : undefined) : null}
          {monthly ? option('plus_monthly', 'Monthly', monthly.label) : null}
        </View>
        {plan.aiNeedsVerify ? (
          <Text style={[type.caption, { marginTop: space.lg, color: colors.text }]}>Confirm your university email in the Circle tab first. One Plus per student.</Text>
        ) : (
          <Button label="Continue to payment" icon="lock-closed" loading={busy === 'buy'} onPress={() => run('buy', () => startCheckout(choice), 'Couldn’t start payment')} style={{ marginTop: space.lg }} />
        )}
        <Text style={[type.caption, { marginTop: space.md, lineHeight: 21 }]}>
          Paid securely on Stripe’s page; UniCircle never sees your card. Cancel any time and Plus runs to the end of the period you’ve paid for.
        </Text>
        {plan.payments.test ? (
          <View style={{ marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.warningSoft }}>
            <Text style={[type.caption, { color: colors.ink, lineHeight: 21 }]}>
              <Text style={{ fontWeight: '800' }}>Test mode: no real money is taken.</Text> Pay with card 4242 4242 4242 4242, any future date and any 3 digits.
            </Text>
          </View>
        ) : null}
      </Card>
      {restoreLink}
    </View>
  );
}
