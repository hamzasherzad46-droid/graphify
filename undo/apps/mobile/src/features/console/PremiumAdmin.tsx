import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PREMIUM_TIER_NAMES, PREMIUM_TIERS, type AdminPremiumDto, type ModerationOverviewDto, type PremiumTier } from '@undo/shared';
import { errorMessage, fieldErrors, get, post } from '../../lib/api';
import { Button, Chip, ChipRow, Field, Notice, Section, Text } from '../../ui/components';
import { formatDateTime } from '../moderation';
import { statusLine } from '../premium';
import { spacing } from '../../ui/theme';

const GRANT_DAYS = [7, 30, 90];

/** A member's UNDO+ or UNDUX in the console. Admins can give either for a while, or take back what they gave. */
export function PremiumAdmin({ userId, premium, banned }: { userId: string; premium: AdminPremiumDto; banned: boolean }) {
  const qc = useQueryClient();
  const overview = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => get<ModerationOverviewDto>('/v1/admin/overview') });
  const isAdmin = overview.data?.role === 'admin';
  const [days, setDays] = useState(30);
  const [tier, setTier] = useState<PremiumTier>('plus');
  const tierName = PREMIUM_TIER_NAMES[tier];
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    setNotice(null);
    setFields({});
    try {
      await fn();
      setNotice({ tone: 'success', text: done });
      setReason('');
      await qc.invalidateQueries({ queryKey: ['admin', 'user', userId] });
    } catch (err) {
      setFields(fieldErrors(err));
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  const now = Date.now();
  const activeGrants = premium.grants.filter((g) => !g.revokedAt && new Date(g.expiresAt).getTime() > now);

  return (
    <Section title="Membership">
      <Text variant="secondary" style={{ marginBottom: spacing.sm }} testID="admin-premium-status">
        {statusLine(premium.status)}
      </Text>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {premium.subscriptions.map((s, i) => (
        <Text key={i} variant="secondary" muted style={{ marginBottom: 4 }}>
          {PREMIUM_TIER_NAMES[s.tier]} · {s.store === 'stripe' ? 'Stripe' : s.store === 'app_store' ? 'App Store' : 'Google Play'} subscription ·{' '}
          {s.status}
          {s.currentPeriodEnd ? ` · period ends ${formatDateTime(s.currentPeriodEnd)}` : ''}
          {s.cancelAtPeriodEnd ? ' · cancelled, won’t renew' : ''}
        </Text>
      ))}

      {premium.grants.map((g) => {
        const active = activeGrants.includes(g);
        return (
          <View key={g.id} style={{ marginBottom: spacing.sm }}>
            <Text variant="secondary">
              {PREMIUM_TIER_NAMES[g.tier]} given {formatDateTime(g.createdAt)}
              {g.grantedBy ? ` by ${g.grantedBy}` : ''}: {g.reason}
            </Text>
            <Text variant="caption" muted>
              {g.revokedAt
                ? `Removed ${formatDateTime(g.revokedAt)}`
                : active
                  ? `Until ${formatDateTime(g.expiresAt)}`
                  : `Ended ${formatDateTime(g.expiresAt)}`}
            </Text>
            {active && isAdmin ? (
              <Button
                label="Remove"
                kind="ghost"
                loading={busy === g.id}
                onPress={() => void run(g.id, () => post(`/v1/admin/premium-grants/${g.id}/revoke`), `${PREMIUM_TIER_NAMES[g.tier]} given by the team was removed.`)}
                style={{ alignSelf: 'flex-start' }}
                testID="admin-premium-revoke"
              />
            ) : null}
          </View>
        );
      })}

      {isAdmin && !banned ? (
        <View style={{ marginTop: spacing.sm }}>
          <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
            Give UNDO+ or UNDUX for a while, free (for example to test it, or to make up for a problem). It’s recorded in the audit
            log and shown in the member’s data export.
          </Text>
          <ChipRow>
            {PREMIUM_TIERS.map((t) => (
              <Chip key={t} label={PREMIUM_TIER_NAMES[t]} selected={tier === t} onPress={() => setTier(t)} testID={`admin-grant-tier-${t}`} />
            ))}
          </ChipRow>
          <ChipRow>
            {GRANT_DAYS.map((d) => (
              <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />
            ))}
          </ChipRow>
          <Field label="Reason" value={reason} onChangeText={setReason} maxLength={500} error={fields.reason} testID="admin-premium-reason" />
          <Button
            label={`Give ${tierName} for ${days} days`}
            kind="secondary"
            disabled={reason.trim().length < 3}
            loading={busy === 'grant'}
            onPress={() =>
              void run('grant', () => post(`/v1/admin/users/${userId}/premium-grants`, { tier, days, reason }), `${tierName} given for ${days} days.`)
            }
            testID="admin-premium-grant"
          />
        </View>
      ) : null}
      {!isAdmin && !premium.grants.length && !premium.subscriptions.length ? <Text muted>Never had UNDO+ or UNDUX.</Text> : null}
    </Section>
  );
}
