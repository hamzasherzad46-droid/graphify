/**
 * Groups on the Circle tab: the groups you're in, joining a study group with its code, and
 * societies at your university to join. Alphabetical, with no member counts or likes.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Empty, Group, IconTile, Input, ListItem, Row } from './ui';
import { ConnectionHint } from './connection';
import { useApp } from '@/store';
import { KIND_ICON, KIND_LABEL, groupError, joinGroup, joinWithCode, loadGroups, sortedGroups, useDiscover } from '@/lib/groups';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { timeAgo } from '@/lib/date';
import type { GroupFind, GroupKind, GroupSummary } from '@/data/types';

function Heading({ children }: { children: string }) {
  return <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md }]}>{children}</Text>;
}

// Read when drawn: the palette changes with light and dark mode.
const tile = (kind: GroupKind) =>
  ({
    uni: { color: colors.blue, bg: colors.blueSoft },
    course: { color: colors.lavenderInk, bg: colors.lavenderSoft },
    society: { color: colors.success, bg: colors.successSoft },
    study: { color: colors.warning, bg: colors.warningSoft },
  })[kind];
export function GroupTile({ kind, size = 48 }: { kind: GroupKind; size?: number }) {
  const t = tile(kind);
  return <IconTile icon={KIND_ICON[kind]} color={t.color} bg={t.bg} size={size} />;
}

function GroupRow({ g }: { g: GroupSummary }) {
  const last = g.last ? `${g.last.name === 'You' ? 'You' : g.last.name.split(' ')[0]}: ${g.last.text}` : KIND_LABEL[g.kind];
  return (
    <ListItem
      title={g.name}
      subtitle={last}
      subtitleLines={1}
      subtitleStrong={g.unread > 0 && !g.muted}
      left={<GroupTile kind={g.kind} />}
      right={
        <View style={{ alignItems: 'flex-end', gap: 6, alignSelf: 'stretch', justifyContent: 'center' }}>
          <Row gap={4}>
            {g.muted ? <Ionicons name="notifications-off-outline" size={13} color={colors.textFaint} accessibilityLabel="Muted" /> : null}
            {g.last ? <Text style={type.caption}>{timeAgo(g.last.at)}</Text> : null}
          </Row>
          {g.unread > 0 ? (
            <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: g.muted ? colors.textFaint : colors.blue, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.white, fontSize: 13, fontWeight: '700' }}>{g.unread > 99 ? '99+' : g.unread}</Text>
            </View>
          ) : null}
        </View>
      }
      chevron={false}
      onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
      accessibilityLabel={`${g.name}, ${KIND_LABEL[g.kind]}${g.unread ? `, ${g.unread} unread` : ''}`}
    />
  );
}

function FindRow({ g }: { g: GroupFind }) {
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    try {
      await joinGroup(g.id);
      router.push({ pathname: '/group/[id]', params: { id: g.id } });
    } catch (e) {
      showToast({ title: 'Couldn’t join', body: groupError(e), icon: 'alert-circle-outline', quiet: true });
    } finally {
      setBusy(false);
    }
  };
  const by = g.kind === 'society' ? (g.owner ? `Run by ${g.owner.name}` : 'Run by students') : KIND_LABEL[g.kind];
  return (
    <ListItem
      title={g.name}
      subtitle={g.about ? `${g.about}` : by}
      subtitleLines={2}
      eyebrow={g.about ? by : undefined}
      left={<GroupTile kind={g.kind} size={44} />}
      right={<Button label={g.kind === 'society' ? 'Join' : 'Join again'} small variant="secondary" loading={busy} onPress={join} />}
      chevron={false}
    />
  );
}

/** Type the code someone shared to join their private study group. */
function CodeCard({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const go = async () => {
    if (clean.length !== 8 || busy) return setError(clean.length ? 'Codes have 8 letters and numbers.' : '');
    setBusy(true);
    setError('');
    try {
      const g = await joinWithCode(clean);
      onDone();
      router.push({ pathname: '/group/[id]', params: { id: g.id } });
    } catch (e) {
      setError(groupError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginHorizontal: space.xl, marginBottom: space.md, padding: space.lg }}>
      <Text style={type.bodyStrong}>Join a study group</Text>
      <Text style={[type.caption, { marginTop: 2, marginBottom: space.md }]}>Ask someone in the group for its 8-letter code.</Text>
      <Input
        value={code}
        onChangeText={(t) => {
          setCode(t.toUpperCase().slice(0, 12));
          setError('');
        }}
        placeholder="e.g. K7QM-3XPA"
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={go}
        accessibilityLabel="Invite code"
        style={{ letterSpacing: 2, fontWeight: '700' }}
      />
      {error ? (
        <Row gap={6} style={{ marginTop: -space.md, marginBottom: space.md }}>
          <Ionicons name="alert-circle" size={15} color={colors.danger} />
          <Text style={[type.caption, { color: colors.danger, flex: 1 }]}>{error}</Text>
        </Row>
      ) : null}
      <Row gap={space.sm}>
        <Button label="Cancel" small variant="ghost" onPress={onDone} style={{ flex: 1 }} />
        <Button label="Join" small loading={busy} disabled={clean.length !== 8} onPress={go} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

export function GroupsPanel() {
  const s = useApp();
  const d = useDiscover();
  const [coding, setCoding] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => {
    loadGroups();
  }, [s.account?.id, s.account?.verified]);

  const mine = sortedGroups(s.groups);
  const find = d.list.filter((g) => !q.trim() || `${g.name} ${g.about} ${g.university}`.toLowerCase().includes(q.trim().toLowerCase()));
  const back = find.filter((g) => g.kind !== 'society');
  const societies = find.filter((g) => g.kind === 'society');
  const admin = !!s.account?.admin;
  const uni = s.profile.university;

  return (
    <View>
      <ConnectionHint style={{ marginBottom: space.sm }} />
      <Row gap={space.sm} style={{ paddingHorizontal: space.xl, marginBottom: space.lg }}>
        <Button label="New group" icon="add" small onPress={() => router.push('/group/new')} style={{ flex: 1 }} />
        <Button label="Enter a code" icon="key-outline" small variant="secondary" onPress={() => setCoding(!coding)} style={{ flex: 1 }} />
      </Row>
      {coding ? <CodeCard onDone={() => setCoding(false)} /> : null}

      {mine.length ? (
        <Group>
          {mine.map((g) => (
            <GroupRow key={g.id} g={g} />
          ))}
        </Group>
      ) : d.status === 'loading' ? (
        <ActivityIndicator style={{ marginVertical: space.xl }} color={colors.textMuted} />
      ) : (
        <Empty icon="people-outline" title="No groups yet" body="Your university community and course group appear here once you’re connected." />
      )}

      <Heading>{admin ? 'Societies at every university' : `Societies at ${uni}`}</Heading>
      {d.list.length > 6 ? (
        <View style={{ paddingHorizontal: space.xl }}>
          <Input value={q} onChangeText={setQ} placeholder="Search societies" accessibilityLabel="Search societies" returnKeyType="search" />
        </View>
      ) : null}
      {d.status === 'error' && !d.list.length ? (
        <Empty icon="cloud-offline-outline" title="Couldn’t load societies" body="Check your connection and try again." action="Try again" onAction={loadGroups} />
      ) : d.status === 'loading' && !d.list.length ? (
        <ActivityIndicator style={{ marginVertical: space.xl }} color={colors.textMuted} />
      ) : societies.length || back.length ? (
        <Group>
          {[...back, ...societies].map((g) => (
            <FindRow key={g.id} g={g} />
          ))}
        </Group>
      ) : q.trim() ? (
        <Empty icon="search-outline" title="No society by that name" body="Check the spelling, or start it yourself." action="Start a society" onAction={() => router.push({ pathname: '/group/new', params: { kind: 'society', name: q.trim() } })} />
      ) : (
        <Empty
          icon="sparkles-outline"
          title="No societies yet"
          body="Start one for a club, a sport or a hobby. Anyone at your university can find it and join."
          action="Start a society"
          onAction={() => router.push({ pathname: '/group/new', params: { kind: 'society' } })}
        />
      )}

      <Row gap={6} style={{ justifyContent: 'center', marginTop: space.xl, paddingHorizontal: space.xl }}>
        <Ionicons name="lock-closed-outline" size={13} color={colors.textFaint} />
        <Text style={[type.caption, { textAlign: 'center', flexShrink: 1 }]}>Only students at your university can see these groups</Text>
      </Row>
    </View>
  );
}
