/**
 * Report, block and, for the admin, suspend: what Apple asks of every app where people meet and
 * chat. Reports go to the people who run UniCircle; blocking hides two people from each other.
 */
import { useState } from 'react';
import { ActionSheetIOS, Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, PressableScale, Row } from './ui';
import { actions, useApp } from '@/store';
import { reportPerson, setBlocked, suspendPerson } from '@/lib/social';
import { confirm } from '@/lib/confirm';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import type { ReportReason } from '@/data/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'harassment', label: 'Bullying or harassment' },
  { id: 'hate', label: 'Racism or hate' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'violence', label: 'Violence, threats or extremism' },
  { id: 'spam', label: 'Spam or a scam' },
  { id: 'fake', label: 'Fake profile' },
  { id: 'photo', label: 'Inappropriate photo' },
  { id: 'other', label: 'Something else' },
];

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Try again in a moment.');
const firstName = (name: string) => name.split(' ')[0] || name;

export function blockPerson(id: string, name: string) {
  const first = firstName(name);
  confirm(`Block ${first}?`, `${first} won’t be able to find you, add you or message you, and you won’t see them. They aren’t told.`, 'Block', async () => {
    try {
      await setBlocked(id, true);
      showToast({ title: `${first} is blocked`, body: 'You can unblock them in Profile, Blocked people.', icon: 'hand-left-outline', quiet: true });
    } catch (e) {
      showToast({ title: 'Couldn’t block', body: errorText(e), icon: 'alert-circle-outline', quiet: true });
    }
  });
}

export async function unblockPerson(id: string, name: string) {
  try {
    await setBlocked(id, false);
    showToast({ title: `${firstName(name)} is unblocked`, body: 'You can find and message each other again.', icon: 'checkmark-circle', quiet: true });
  } catch (e) {
    showToast({ title: 'Couldn’t unblock', body: errorText(e), icon: 'alert-circle-outline', quiet: true });
  }
}

/** Open someone's profile with the report form showing. */
export const reportFromChat = (id: string) => router.push({ pathname: '/person/[id]', params: { id, report: '1' } });

/**
 * The "…" menu in a chat. On an iPhone it's the system action sheet; elsewhere the chat shows
 * `ChatMenu` instead (return value false).
 */
export function openChatMenu(id: string, name: string, blocked: boolean): boolean {
  if (Platform.OS !== 'ios') return false;
  const first = firstName(name);
  ActionSheetIOS.showActionSheetWithOptions(
    { title: name, options: ['View profile', `Report ${first}`, blocked ? `Unblock ${first}` : `Block ${first}`, 'Cancel'], cancelButtonIndex: 3, destructiveButtonIndex: blocked ? undefined : 2 },
    (i) => {
      if (i === 0) router.push({ pathname: '/person/[id]', params: { id } });
      else if (i === 1) reportFromChat(id);
      else if (i === 2) (blocked ? unblockPerson(id, name) : blockPerson(id, name));
    },
  );
  return true;
}

export function ChatMenu({ id, name, blocked, onClose }: { id: string; name: string; blocked: boolean; onClose: () => void }) {
  const first = firstName(name);
  const rows: { icon: IconName; label: string; danger?: boolean; go: () => void }[] = [
    { icon: 'person-circle-outline', label: 'View profile', go: () => router.push({ pathname: '/person/[id]', params: { id } }) },
    { icon: 'flag-outline', label: `Report ${first}`, go: () => reportFromChat(id) },
    blocked
      ? { icon: 'hand-left-outline', label: `Unblock ${first}`, go: () => unblockPerson(id, name) }
      : { icon: 'hand-left-outline', label: `Block ${first}`, danger: true, go: () => blockPerson(id, name) },
  ];
  return (
    <Card style={{ marginHorizontal: space.lg, marginBottom: space.sm, paddingVertical: 4, paddingHorizontal: space.lg }}>
      {rows.map((r, i) => (
        <PressableScale
          key={r.label}
          onPress={() => {
            onClose();
            r.go();
          }}
          accessibilityRole="button"
          style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}
        >
          <Ionicons name={r.icon} size={19} color={r.danger ? colors.danger : colors.ink} />
          <Text style={[type.body, { flex: 1, color: r.danger ? colors.danger : colors.text }]}>{r.label}</Text>
        </PressableScale>
      ))}
    </Card>
  );
}

/** Choose what's wrong; optionally block at the same time. Sent to the UniCircle team. */
export function ReportCard({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const first = firstName(name);
  const send = async (reason: ReportReason) => {
    if (busy) return;
    setBusy(true);
    try {
      await reportPerson(id, reason, { block });
      actions.report(id, reason); // their photo is hidden for you straight away
      showToast({ title: 'Thanks for reporting', body: `We’ll review it${block ? `, and ${first} is blocked` : ''}. They won’t know it was you.`, icon: 'flag-outline', quiet: true });
      onDone();
    } catch (e) {
      showToast({ title: 'Couldn’t send the report', body: errorText(e), icon: 'alert-circle-outline', quiet: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ width: '100%', padding: space.lg }}>
      <Text style={type.bodyStrong}>What’s wrong?</Text>
      <Text style={[type.caption, { marginTop: 2, marginBottom: space.sm, lineHeight: 20 }]}>Reports go to the UniCircle team and are private. {first} won’t know it was you.</Text>
      {REASONS.map((r, i) => (
        <PressableScale
          key={r.id}
          onPress={() => send(r.id)}
          disabled={busy}
          accessibilityRole="button"
          style={{ minHeight: 46, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center' }}
        >
          <Text style={[type.body, { flex: 1 }]}>{r.label}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
        </PressableScale>
      ))}
      <Pressable
        onPress={() => setBlock(!block)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: block }}
        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs, borderTopWidth: 1, borderTopColor: colors.border }}
      >
        <Ionicons name={block ? 'checkbox' : 'square-outline'} size={22} color={block ? colors.blue : colors.textFaint} />
        <Text style={[type.body, { flex: 1 }]}>Also block {first}</Text>
      </Pressable>
      <Button label="Cancel" small variant="ghost" style={{ marginTop: space.sm }} onPress={onDone} />
    </Card>
  );
}

function LinkButton({ icon, label, onPress, color = colors.textMuted }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, minWidth: 44, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <Ionicons name={icon} size={15} color={color} />
      <Text style={[type.caption, { color, fontWeight: '600' }]}>{label}</Text>
    </PressableScale>
  );
}

/** The bottom of someone's profile: report and block, and for the admin, suspend. */
export function SafetyActions({ id, name, openReport }: { id: string; name: string; openReport?: boolean }) {
  const s = useApp();
  const [reporting, setReporting] = useState(!!openReport);
  const blocked = !!s.blocked?.includes(id);
  const reported = s.reports?.some((r) => r.personId === id);
  const suspended = !!s.people.find((p) => p.id === id)?.suspended;
  return (
    <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, alignItems: 'center', gap: space.sm }}>
      {reporting ? (
        <ReportCard id={id} name={name} onDone={() => setReporting(false)} />
      ) : (
        <Row gap={space.sm} style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {reported ? (
            <Row gap={6} style={{ minHeight: 44, paddingHorizontal: space.md }}>
              <Ionicons name="flag" size={13} color={colors.textFaint} />
              <Text style={type.caption}>Reported</Text>
            </Row>
          ) : (
            <LinkButton icon="flag-outline" label="Report" onPress={() => setReporting(true)} />
          )}
          {/* Once blocked, the profile shows Unblock at the top instead. */}
          {blocked ? null : <LinkButton icon="hand-left-outline" label="Block" onPress={() => blockPerson(id, name)} />}
        </Row>
      )}
      {s.account?.admin ? <AdminSuspend id={id} name={name} suspended={suspended} /> : null}
    </View>
  );
}

function AdminSuspend({ id, name, suspended }: { id: string; name: string; suspended: boolean }) {
  const [busy, setBusy] = useState(false);
  const first = firstName(name);
  const go = async (on: boolean) => {
    setBusy(true);
    try {
      await suspendPerson(id, on);
      showToast({ title: on ? `${first} is suspended` : `${first}’s suspension is lifted`, body: on ? 'They can’t be found or message anyone, and their email can’t be used again.' : 'They can use UniCircle again.', icon: on ? 'ban-outline' : 'checkmark-circle', quiet: true });
    } catch (e) {
      showToast({ title: 'Couldn’t do that', body: errorText(e), icon: 'alert-circle-outline', quiet: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ width: '100%', padding: space.lg, marginTop: space.sm }}>
      <Row gap={6}>
        <Ionicons name="shield-outline" size={15} color={colors.textMuted} />
        <Text style={[type.caption, { fontWeight: '700' }]}>Admin · only you see this</Text>
      </Row>
      <Text style={[type.caption, { marginTop: 4, lineHeight: 20 }]}>
        {suspended ? `${first} is suspended: nobody can find them and they can’t message anyone.` : `Suspending ${first} hides them from everyone and stops their messages.`}
      </Text>
      <Button
        label={busy ? 'Working…' : suspended ? 'Lift suspension' : 'Suspend from UniCircle'}
        icon={suspended ? 'refresh' : 'ban-outline'}
        variant={suspended ? 'secondary' : 'danger'}
        small
        disabled={busy}
        style={{ marginTop: space.md }}
        onPress={() => (suspended ? go(false) : confirm(`Suspend ${first}?`, 'They won’t be able to find anyone or send messages, and their university email can’t be used again until you lift it.', 'Suspend', () => go(true)))}
      />
    </Card>
  );
}
