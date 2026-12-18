import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Group, IconTile, ListItem, ModuleDot, Row, Segmented, SheetHeader, Tag } from '@/components/ui';
import { openPerson } from '@/components/people';
import { confirm } from '@/lib/confirm';
import { downloadMyData } from '@/lib/export';
import { showToast } from '@/lib/toast';
import { deleteAccount } from '@/lib/social';
import { backupBlocker, syncNow, useBackupBusy } from '@/lib/sync';
import { useNeedsVerify } from '@/components/verify-uni';
import { EditableAvatar, PhotoCard, usePhotoFlow } from '@/components/photo-editor';
import { priceLabel } from '@/lib/flatmates';
import { actions, hasSample, useApp, photoOf } from '@/store';
import { aiLeft, aiReady } from '@/ai';
import type { AppState, PlanInfo } from '@/data/types';
import { colors, space, type } from '@/lib/theme';

export default function Profile() {
  const s = useApp();
  const [exporting, setExporting] = useState(false);
  const backupBusy = useBackupBusy();
  const insets = useSafeAreaInsets();
  const p = s.profile;
  const flow = usePhotoFlow();
  const friends = s.people.filter((x) => s.friends.includes(x.id));
  const needsVerify = useNeedsVerify();
  const stats = [
    { label: 'Lectures', value: s.lectures.length },
    { label: 'Cards', value: s.decks.reduce((a, d) => a + d.cards.length, 0) },
    { label: 'Day streak', value: s.studyStreak },
  ];

  const blockedCount = s.blocked?.length ?? 0;
  const reset = () =>
    confirm('Delete your account?', 'This deletes your UniCircle account, friends, messages and flatmate listing from our server, and clears everything on this phone. It can’t be undone.', 'Delete account', async () => {
      try {
        await deleteAccount();
      } catch {
        /* offline: the local data still goes */
      }
      actions.reset();
      router.replace('/onboarding');
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Profile" onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginTop: space.md }}>
          <EditableAvatar flow={flow} size={92} />
          <Text style={[type.title, { marginTop: space.md }]}>{p.name}</Text>
          <Text style={[type.caption, { marginTop: 2 }]}>
            {p.course} · {p.year}
          </Text>
          <Text style={type.caption}>{p.university}</Text>
          <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Tag label={p.level} />
            {s.account?.verified ? <Tag label="✓ Verified student" color={colors.blue} bg={colors.blueSoft} /> : null}
          </Row>
          {needsVerify ? (
            <Button label="Confirm your university email" icon="shield-checkmark-outline" small variant="secondary" style={{ marginTop: space.md }} onPress={() => router.navigate('/circle')} />
          ) : null}
          <Button label="See how others see you" icon="eye-outline" small variant="ghost" style={{ marginTop: space.lg }} onPress={() => openPerson('me')} />
        </View>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Profile photo</Text>
        <PhotoCard flow={flow} />

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Friends</Text>
        <Card onPress={() => router.push('/friends')} style={{ padding: space.lg }}>
          <Row gap={space.md}>
            <View style={{ flexDirection: 'row' }}>
              {friends.slice(0, 4).map((f, i) => (
                <View key={f.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 20, borderWidth: 2, borderColor: colors.surface }}>
                  <Avatar name={f.name} color={f.color} size={32} photo={photoOf(s, f.id)} />
                </View>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{friends.length ? 'Your friends' : 'Add friends'}</Text>
              <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
                {s.friendRequests.length ? `${s.friendRequests.length} waiting for you` : friends.length ? friends.map((f) => f.name.split(' ')[0]).join(', ') : 'Find people from your course'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
          </Row>
        </Card>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Flatmates</Text>
        <Card onPress={() => router.push(s.myFlatmate ? '/flatmates/setup' : '/flatmates')} style={{ padding: space.lg }}>
          <Row gap={space.md}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="home" size={18} color={colors.lavender} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{s.myFlatmate ? (s.myFlatmate.kind === 'room' ? 'Room to fill' : 'Looking for flatmates') : 'Not looking right now'}</Text>
              <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
                {s.myFlatmate
                  ? `${priceLabel(s.myFlatmate)} · ${s.myFlatmate.visible ? 'Shown on your profile' : 'Hidden'}`
                  : 'Add it to your profile to get matched'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
          </Row>
        </Card>

        <Row gap={space.md} style={{ marginTop: space.xl }}>
          {stats.map((st) => (
            <Card key={st.label} style={{ flex: 1, alignItems: 'center', paddingVertical: space.lg, paddingHorizontal: space.sm }}>
              <Text style={type.title}>{st.value}</Text>
              <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
                {st.label}
              </Text>
            </Card>
          ))}
        </Row>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>Your stats are private. Only you can see them.</Text>

        <Row style={{ justifyContent: 'space-between', marginTop: space.xxl, marginBottom: space.lg }}>
          <Text style={type.heading}>Modules</Text>
          <Button label="Add" icon="add" small variant="secondary" onPress={() => router.push({ pathname: '/add', params: { type: 'module' } })} />
        </Row>
        <Card style={{ paddingVertical: space.xs }}>
          {s.modules.map((m, i) => (
            <Row key={m.id} gap={space.md} style={{ paddingVertical: 17, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <ModuleDot color={m.color} />
              <Text style={[type.bodyStrong, { flex: 1 }]} numberOfLines={2}>
                {m.name}
              </Text>
            </Row>
          ))}
          {!s.modules.length && <Text style={[type.caption, { paddingVertical: space.md }]}>No modules yet.</Text>}
        </Card>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Appearance</Text>
        <Segmented
          options={['System', 'Light', 'Dark']}
          value={s.appearance === 'light' ? 'Light' : s.appearance === 'dark' ? 'Dark' : 'System'}
          onChange={(v) => actions.setAppearance(v.toLowerCase() as 'system' | 'light' | 'dark')}
        />

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Notifications</Text>
        <Group style={{ marginHorizontal: 0 }}>
          <ListItem
            title={s.pushOn ? 'On' : 'Off'}
            subtitle={s.pushOn ? 'Messages, groups, friend requests and deadlines' : 'Turn on to hear about messages and deadlines'}
            left={<IconTile icon={s.pushOn ? 'notifications-outline' : 'notifications-off-outline'} />}
            onPress={() => router.push('/notifications')}
            chevron
          />
        </Group>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Plan and AI</Text>
        <Card tone={aiReady() ? 'blue' : 'lavender'} onPress={() => router.push('/plus')}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <Ionicons name={aiReady() ? 'sparkles' : 'phone-portrait'} size={20} color={aiReady() ? colors.blue : colors.lavenderInk} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{s.plan ? `UniCircle ${s.plan.plan === 'plus' ? 'Plus' : 'Free'}` : 'Study tools on this phone'}</Text>
              <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>{planLine(s.plan)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
          </Row>
        </Card>

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Privacy and safety</Text>
        <Group style={{ marginHorizontal: 0 }}>
          <ListItem
            title="Blocked people"
            subtitle={blockedCount ? `${blockedCount} blocked` : 'Nobody blocked'}
            left={<IconTile icon="hand-left-outline" />}
            onPress={() => router.push('/blocked')}
          />
          <ListItem title="Community rules" subtitle="How we keep UniCircle safe" left={<IconTile icon="people-outline" />} onPress={() => router.push('/terms')} />
          <ListItem title="Privacy policy" subtitle="What’s kept, where, and for how long" left={<IconTile icon="lock-closed-outline" />} onPress={() => router.push('/privacy')} />
          <ListItem title="Contact us" subtitle="Questions, problems or feedback" left={<IconTile icon="mail-outline" />} onPress={() => router.push('/support')} />
          <ListItem
            title="Backup and sync"
            subtitle={backupLine(s, backupBusy)}
            left={<IconTile icon="cloud-upload-outline" />}
            onPress={async () => {
              const why = backupBlocker(s);
              if (why === 'verify') return router.push('/circle');
              if (why) return showToast({ title: 'Backup isn’t available yet', body: 'It starts once your UniCircle account is set up.', icon: 'cloud-offline-outline' });
              const r = await syncNow();
              showToast(
                r.ok
                  ? { title: 'Backed up', body: r.pulled ? `${r.pulled} change${r.pulled === 1 ? '' : 's'} from your other devices added.` : 'Your study data is safe on the UniCircle server.', icon: 'cloud-done-outline' }
                  : { title: 'Couldn’t back up', body: r.error || 'Try again in a moment.', icon: 'cloud-offline-outline' },
              );
            }}
          />
          <ListItem
            title="Download my data"
            subtitle={exporting ? 'Getting it ready…' : 'A copy of everything UniCircle holds about you'}
            left={<IconTile icon="download-outline" />}
            onPress={async () => {
              if (exporting) return;
              setExporting(true);
              try {
                await downloadMyData();
              } catch {
                showToast({ title: 'Couldn’t make the file', body: 'Try again in a moment.' });
              } finally {
                setExporting(false);
              }
            }}
          />
        </Group>

        {hasSample(s) ? (
          <Group style={{ marginHorizontal: 0, marginTop: space.xxl }}>
            <ListItem
              title="Remove the made-up semester"
              subtitle="Takes out the example modules, lectures, deadlines and spending. Anything you added stays."
              left={<IconTile icon="albums-outline" />}
              onPress={() =>
                confirm('Remove the made-up semester?', 'The example modules, lectures, deadlines, flashcards and spending will go. Anything you added yourself stays.', 'Remove', () => actions.clearSample())
              }
            />
          </Group>
        ) : null}

        <Button label="Delete account" icon="trash-outline" variant="danger" style={{ marginTop: space.xxl }} onPress={reset} />
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.sm, lineHeight: 20 }]}>
          Deletes your account, friends and messages from our server, and clears UniCircle on this phone.
        </Text>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg }]}>UniCircle 1.0 · Made for UK students</Text>
      </ScrollView>
    </View>
  );
}

/** One honest line about the plan: what AI is left, or why the phone's own tools are being used. */
function planLine(plan?: PlanInfo) {
  if (!plan) return 'Summaries, flashcards and quizzes are made on this phone from your own notes. This isn’t AI. Nothing leaves your phone.';
  if (!plan.ai) return 'UniCircle AI isn’t switched on right now, so study tools run on this phone from your own notes.';
  if (plan.aiNeedsVerify) return 'Confirm your university email in the Circle tab to use UniCircle AI. Until then, study tools run on this phone.';
  const left = aiLeft('assistant', plan);
  return `${aiLeft('summaries', plan)} AI summaries and ${left} assistant requests left this month. See your plan.`;
}

/** One line on the backup: when it last ran, or what's stopping it. */
function backupLine(s: AppState, busy: boolean) {
  if (busy) return 'Backing up…';
  const why = backupBlocker(s);
  if (why === 'off') return 'Not available in this copy of UniCircle';
  if (why === 'account') return 'Starts once your account is set up';
  if (why === 'verify') return 'Confirm your university email in Circle to back up';
  const b = s.backup?.uid === s.account?.id ? s.backup : undefined;
  if (b?.error) return `Couldn’t back up: ${b.error} Tap to try again.`;
  if (!b?.at) return 'Lectures, flashcards and plans, kept safe and on every phone you use';
  const mins = Math.round((Date.now() - new Date(b.at).getTime()) / 60000);
  const when = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.round(mins / 60)} h ago` : new Date(b.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Backed up ${when} · ${b.items ?? 0} item${b.items === 1 ? '' : 's'}`;
}
