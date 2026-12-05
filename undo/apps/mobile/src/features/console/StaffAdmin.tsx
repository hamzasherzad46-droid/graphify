import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { StaffMemberDto, StaffRole } from '@undo/shared';
import { del, errorMessage, fieldErrors, get, post, put } from '../../lib/api';
import { useMe } from '../../lib/session';
import { Button, Field, ListRow, Loading, Notice, Segmented, Text } from '../../ui/components';
import { ConfirmSheet, Sheet } from '../../ui/Sheet';
import { formatDateTime } from '../moderation';
import { radii, spacing, useColors } from '../../ui/theme';

const KEY = ['admin', 'staff'];
const ROLE_LABEL: Record<StaffRole, string> = { moderator: 'Moderator', admin: 'Admin' };

export function StaffAdmin() {
  const c = useColors();
  const me = useMe();
  const qc = useQueryClient();
  const staff = useQuery({ queryKey: KEY, queryFn: () => get<StaffMemberDto[]>('/v1/admin/staff') });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('moderator');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<StaffMemberDto | null>(null);
  const [confirm, setConfirm] = useState<'remove' | 'reset' | null>(null);

  async function run(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setNotice(null);
    setFields({});
    try {
      await fn();
      setNotice({ tone: 'success', text: success });
      await qc.invalidateQueries({ queryKey: KEY });
      return true;
    } catch (err) {
      setFields(fieldErrors(err));
      setNotice({ tone: 'danger', text: errorMessage(err) });
      return false;
    } finally {
      setBusy(false);
      setConfirm(null);
      setOpen(null);
    }
  }

  const name = (s: StaffMemberDto) => s.displayName ?? s.email;

  return (
    <View>
      <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
        Staff
      </Text>
      <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
        Moderators review reports and photos. Admins can also manage staff and read the audit log. Every change is
        recorded, and new staff set up two-step sign-in the first time they open staff tools.
      </Text>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {staff.isLoading ? (
        <Loading />
      ) : staff.error ? (
        <Notice tone="danger">{errorMessage(staff.error)}</Notice>
      ) : (
        <View style={{ borderRadius: radii.card, borderWidth: 1, borderColor: c.border, marginBottom: spacing.xl, overflow: 'hidden' }}>
          {staff.data!.map((s) => (
            <ListRow
              key={s.userId}
              icon={s.role === 'admin' ? 'shield' : 'user'}
              label={`${name(s)}${s.userId === me.user.id ? ' (you)' : ''}`}
              detail={`${ROLE_LABEL[s.role]} · ${s.twoStepSetUp ? 'two-step on' : 'two-step not set up yet'} · since ${formatDateTime(s.since)}`}
              onPress={() => (s.userId === me.user.id ? setNotice({ tone: 'danger', text: 'Another admin must change your own access.' }) : setOpen(s))}
            />
          ))}
        </View>
      )}

      <Text variant="title" style={{ marginBottom: spacing.sm }}>
        Give someone staff access
      </Text>
      <Text variant="secondary" muted style={{ marginBottom: spacing.md }}>
        They need an UNDO account with a verified email address first.
      </Text>
      <Field
        label="Their email address"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        error={fields.email}
        testID="staff-email"
      />
      <Segmented
        options={[
          { value: 'moderator', label: 'Moderator' },
          { value: 'admin', label: 'Admin' },
        ]}
        value={role}
        onChange={setRole}
      />
      <Button
        label="Give access"
        onPress={async () => {
          if (await run(() => post('/v1/admin/staff', { email, role }), `${email.trim()} is now a ${ROLE_LABEL[role].toLowerCase()}.`)) setEmail('');
        }}
        loading={busy && !open}
        disabled={!email.includes('@')}
        style={{ marginTop: spacing.md }}
        testID="staff-add"
      />

      <Sheet visible={open !== null && confirm === null} onClose={() => setOpen(null)} title={open ? name(open) : undefined}>
        {open ? (
          <>
            <Text variant="secondary" muted style={{ marginBottom: spacing.md }}>
              {open.email} · {ROLE_LABEL[open.role]}
            </Text>
            <ListRow
              icon="shield"
              label={open.role === 'admin' ? 'Make moderator' : 'Make admin'}
              onPress={() => {
                const next: StaffRole = open.role === 'admin' ? 'moderator' : 'admin';
                void run(() => put(`/v1/admin/staff/${open.userId}`, { role: next }), `${name(open)} is now a ${ROLE_LABEL[next].toLowerCase()}.`);
              }}
            />
            <ListRow
              icon="spark"
              label="Reset two-step sign-in"
              detail="For a lost phone: they set it up again at their next sign-in"
              onPress={() => setConfirm('reset')}
            />
            <ListRow icon="close" label="Remove staff access" danger onPress={() => setConfirm('remove')} />
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={confirm !== null && open !== null}
        title={confirm === 'remove' ? `Remove ${open ? name(open) : ''}’s staff access?` : `Reset ${open ? name(open) : ''}’s two-step sign-in?`}
        message={
          confirm === 'remove'
            ? 'They keep their member account but lose access to every staff tool straight away.'
            : 'Their authenticator and recovery codes stop working. They will set two-step sign-in up again before they can use staff tools.'
        }
        confirmLabel={confirm === 'remove' ? 'Remove access' : 'Reset'}
        danger
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (!open) return;
          void (confirm === 'remove'
            ? run(() => del(`/v1/admin/staff/${open.userId}`), `${name(open)} no longer has staff access.`)
            : run(() => post(`/v1/admin/staff/${open.userId}/reset-two-step`), `${name(open)} will set up two-step sign-in again.`));
        }}
      />
    </View>
  );
}
