import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, Group, Input, ListItem, Row, SheetHeader } from '@/components/ui';
import { GroupTile } from '@/components/groups-panel';
import { REASONS } from '@/components/safety';
import { openPerson } from '@/components/people';
import { photoOf, useApp } from '@/store';
import {
  KIND_LABEL,
  deleteGroup,
  editGroup,
  groupError,
  leaveGroup,
  newInviteCode,
  openGroup,
  removeFromGroup,
  reportInGroup,
  setGroupMuted,
  useRoom,
} from '@/lib/groups';
import { confirm } from '@/lib/confirm';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import type { ReportReason } from '@/data/types';

const first = (name: string) => name.split(' ')[0] || name;
const pretty = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** A group's details: about, invite code, members (study groups), mute, leave, and running it. */
export default function GroupInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const room = useRoom(id);
  const g = (s.groups || []).find((x) => x.id === id) ?? room.group;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState('');
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (id && room.status !== 'ready') openGroup(id, true);
  }, [id]);

  if (!g)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Group" onClose={() => router.back()} />
      </View>
    );

  const admin = !!s.account?.admin;
  const runs = g.role === 'owner';
  const member = g.role === 'owner' || g.role === 'member';
  const ownGroup = g.kind === 'society' || g.kind === 'study';
  const manage = (runs || admin) && ownGroup;

  const fail = (title: string, e: unknown) => showToast({ title, body: groupError(e), icon: 'alert-circle-outline', quiet: true });
  const share = async () => {
    if (!g.code) return;
    const message = `Join my study group “${g.name}” on UniCircle: open Circle, then Groups, tap Enter a code and type ${pretty(g.code)}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
        await navigator.clipboard?.writeText(message);
        showToast({ title: 'Invite copied', body: 'Paste it to whoever you want to invite.', icon: 'copy-outline', quiet: true });
      } else await Share.share({ message });
    } catch {
      /* closed the share sheet */
    }
  };
  const resetCode = () =>
    confirm('Make a new code?', 'The old code stops working. People already in the group stay in it.', 'New code', async () => {
      try {
        await newInviteCode(g.id);
      } catch (e) {
        fail('Couldn’t make a new code', e);
      }
    });
  const save = async () => {
    setBusy('save');
    setError('');
    try {
      await editGroup(g.id, name.trim(), about.trim());
      setEditing(false);
    } catch (e) {
      setError(groupError(e));
    } finally {
      setBusy('');
    }
  };
  const leave = () =>
    confirm(
      `Leave ${g.name}?`,
      g.kind === 'study'
        ? 'You’ll need the code to join again.'
        : runs
          ? 'The person who has been in it longest will run it. If nobody else is in it, it’s deleted.'
          : 'You can join again from Groups.',
      'Leave',
      async () => {
        try {
          await leaveGroup(g.id);
          router.dismissAll?.();
          router.replace({ pathname: '/circle', params: { tab: 'Groups' } });
        } catch (e) {
          fail('Couldn’t leave', e);
        }
      },
    );
  const del = () =>
    confirm(`Delete ${g.name}?`, 'The group and all its messages are deleted for everyone. This can’t be undone.', 'Delete', async () => {
      try {
        await deleteGroup(g.id);
        router.dismissAll?.();
        router.replace({ pathname: '/circle', params: { tab: 'Groups' } });
      } catch (e) {
        fail('Couldn’t delete it', e);
      }
    });
  const remove = (pid: string, pname: string) =>
    confirm(`Remove ${first(pname)}?`, `${first(pname)} leaves the group and can’t join again.`, 'Remove', async () => {
      try {
        await removeFromGroup(g.id, pid);
      } catch (e) {
        fail('Couldn’t remove them', e);
      }
    });
  const report = async (reason: ReportReason) => {
    setBusy('report');
    try {
      await reportInGroup(g.id, reason);
      setReporting(false);
      showToast({ title: 'Thanks for reporting', body: 'We’ll review the group. Nobody is told it was you.', icon: 'flag-outline', quiet: true });
    } catch (e) {
      fail('Couldn’t send the report', e);
    } finally {
      setBusy('');
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Group details" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', paddingHorizontal: space.xl, marginTop: space.md }}>
          <GroupTile kind={g.kind} size={64} />
          <Text style={[type.heading, { marginTop: space.md, textAlign: 'center' }]}>{g.name}</Text>
          <Text style={[type.caption, { marginTop: 4, textAlign: 'center' }]}>
            {KIND_LABEL[g.kind]} · {g.university}
          </Text>
          {g.kind === 'society' && g.owner ? <Text style={[type.caption, { marginTop: 2, textAlign: 'center' }]}>Run by {g.owner.name}</Text> : null}
        </View>

        {editing ? (
          <Card style={{ margin: space.xl, padding: space.lg }}>
            <Input label="Name" value={name} onChangeText={(t) => setName(t.slice(0, 50))} maxLength={50} accessibilityLabel="Group name" />
            <Input label="About" value={about} onChangeText={(t) => setAbout(t.slice(0, 300))} multiline maxLength={300} accessibilityLabel="About the group" />
            {error ? <Text style={[type.caption, { color: colors.danger, marginBottom: space.md }]}>{error}</Text> : null}
            <Row gap={space.sm}>
              <Button label="Cancel" small variant="ghost" onPress={() => setEditing(false)} style={{ flex: 1 }} />
              <Button label="Save" small loading={busy === 'save'} disabled={name.trim().length < 3} onPress={save} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : g.about ? (
          <Card style={{ margin: space.xl, marginBottom: 0, padding: space.lg }}>
            <Text style={type.micro}>About</Text>
            <Text style={[type.body, { marginTop: 6 }]}>{g.about}</Text>
          </Card>
        ) : g.kind === 'uni' ? (
          <Text style={[type.caption, { textAlign: 'center', margin: space.xl, marginBottom: 0 }]}>Everyone at {g.university} with a confirmed university email is in this group.</Text>
        ) : g.kind === 'course' ? (
          <Text style={[type.caption, { textAlign: 'center', margin: space.xl, marginBottom: 0 }]}>Students who put this course and year on their profile. Change yours in Profile to move group.</Text>
        ) : null}

        {g.kind === 'study' && g.code && member ? (
          <Card style={{ margin: space.xl, marginBottom: 0, padding: space.lg }}>
            <Text style={type.micro}>Invite code</Text>
            <Text selectable style={{ fontSize: 28, fontWeight: '800', letterSpacing: 3, color: colors.text, marginTop: 6 }} accessibilityLabel={`Invite code ${g.code.split('').join(' ')}`}>
              {pretty(g.code)}
            </Text>
            <Text style={[type.caption, { marginTop: 4 }]}>Anyone at your university with this code can join, up to 30 people.</Text>
            <Row gap={space.sm} style={{ marginTop: space.md }}>
              <Button label="Share" icon="share-outline" small onPress={share} style={{ flex: 1 }} />
              {runs ? <Button label="New code" icon="refresh" small variant="secondary" onPress={resetCode} style={{ flex: 1 }} /> : null}
            </Row>
          </Card>
        ) : null}

        {g.kind === 'study' && room.members?.length ? (
          <>
            <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md }]}>In this group</Text>
            <Group>
              {room.members.map((m) => {
                const me = m.id === s.account?.id;
                return (
                  <ListItem
                    key={m.id}
                    title={me ? `${m.name} (you)` : m.name}
                    subtitle={m.owner ? 'Runs the group' : m.course}
                    left={<Avatar name={m.name} color={m.color} size={40} photo={photoOf(s, m.id)} />}
                    onPress={me ? undefined : () => openPerson(m.id)}
                    right={manage && !me && !m.owner ? <Button label="Remove" small variant="ghost" onPress={() => remove(m.id, m.name)} /> : undefined}
                    chevron={false}
                  />
                );
              })}
            </Group>
          </>
        ) : null}

        {member ? (
          <Group style={{ marginTop: space.xxl }}>
            <ListItem
              title="Notifications"
              subtitle={g.muted ? 'Muted: messages don’t pop up' : 'New messages pop up'}
              left={<Ionicons name={g.muted ? 'notifications-off-outline' : 'notifications-outline'} size={22} color={colors.textMuted} />}
              right={
                <Switch
                  value={!g.muted}
                  onValueChange={(on) => setGroupMuted(g.id, !on).catch((e) => fail('Couldn’t change that', e))}
                  accessibilityLabel="Notifications for this group"
                />
              }
            />
          </Group>
        ) : null}

        {reporting ? (
          <Card style={{ margin: space.xl, padding: space.lg }}>
            <Text style={type.bodyStrong}>What’s wrong with this group?</Text>
            <Text style={[type.caption, { marginTop: 2, marginBottom: space.sm }]}>The report goes to the UniCircle team with the group’s name and description.</Text>
            {REASONS.filter((r) => r.id !== 'photo').map((r, i) => (
              <Button key={r.id} label={r.label} small variant="ghost" disabled={busy === 'report'} onPress={() => report(r.id)} style={{ justifyContent: 'flex-start', borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, borderRadius: 0 }} />
            ))}
            <Button label="Cancel" small variant="secondary" style={{ marginTop: space.sm }} onPress={() => setReporting(false)} />
          </Card>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xxl, gap: space.sm }}>
          {manage && !editing ? (
            <Button
              label="Edit name and about"
              icon="create-outline"
              variant="secondary"
              onPress={() => {
                setName(g.name);
                setAbout(g.about);
                setError('');
                setEditing(true);
              }}
            />
          ) : null}
          {ownGroup && !runs && !reporting ? <Button label="Report this group" icon="flag-outline" variant="ghost" onPress={() => setReporting(true)} /> : null}
          {member ? <Button label="Leave group" icon="exit-outline" variant="danger" onPress={leave} /> : null}
          {manage ? <Button label="Delete group" icon="trash-outline" variant="danger" onPress={del} /> : null}
        </View>
        <Row gap={6} style={{ justifyContent: 'center', marginTop: space.xl, paddingHorizontal: space.xl }}>
          <Ionicons name="lock-closed-outline" size={13} color={colors.textFaint} />
          <Text style={[type.caption, { textAlign: 'center', flexShrink: 1, fontSize: 13 }]}>
            {g.kind === 'society' ? 'Who is in a society isn’t shown to anyone' : g.kind === 'study' ? 'Only people with the code can join' : 'Only students at your university can see this group'}
          </Text>
        </Row>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
