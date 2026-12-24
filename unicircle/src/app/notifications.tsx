import { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Group, IconTile, ListItem, Row, Segmented, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { showToast } from '@/lib/toast';
import { setState, useApp } from '@/store';
import { CLASS_LEADS, DEFAULT_CLASS_LEAD } from '@/lib/reminders';
import { deviceSupport, devicePermission, disablePush, enablePush, remoteReady, sendTestPush, setPref, usePrefs, type DevicePermission } from '@/lib/push';
import type { NotifyPrefs } from '@/data/types';
import { colors, space, type } from '@/lib/theme';

const isIPhone = () => Platform.OS === 'ios' || (Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent));
const here = Platform.OS === 'web' ? 'this device' : 'this phone';

const leadLabel = (m: number) => (m >= 60 ? '1 hour' : `${m} min`);
const LEAD_LABELS = CLASS_LEADS.map(leadLabel);

const CHOICES: { key: keyof NotifyPrefs; title: string; subtitle: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'messages', title: 'Messages', subtitle: 'When someone messages you', icon: 'chatbubble-outline' },
  { key: 'groups', title: 'Groups', subtitle: 'Groups you haven’t muted', icon: 'people-outline' },
  { key: 'friends', title: 'Friend requests', subtitle: 'New requests, and when someone says yes', icon: 'person-add-outline' },
  { key: 'deadlines', title: 'Deadline reminders', subtitle: 'Deadlines, exams and your own reminders', icon: 'alarm-outline' },
  { key: 'classes', title: 'Next class', subtitle: 'Shortly before each class starts', icon: 'school-outline' },
  { key: 'study', title: 'Study reminders', subtitle: 'At most one a day, when you’re free and something needs doing', icon: 'bulb-outline' },
  { key: 'money', title: 'Money reminders', subtitle: 'Money due in, bills leaving, an old balance. Never an amount', icon: 'wallet-outline' },
  { key: 'focus', title: 'Focus timer', subtitle: 'When a focus round or break ends', icon: 'timer-outline' },
];

/** Notifications: switch them on for this device, choose what they're for, send a test. */
export default function Notifications() {
  const s = useApp();
  const prefs = usePrefs();
  const insets = useSafeAreaInsets();
  const support = deviceSupport();
  const [perm, setPerm] = useState<DevicePermission | null>(null);
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const check = useCallback(() => {
    devicePermission()
      .then(setPerm)
      .catch(() => setPerm('default'));
  }, []);
  useEffect(check, [check, s.pushOn]);
  const on = !!s.pushOn && perm === 'granted';

  const turnOn = async () => {
    setError(null);
    setBusy('on');
    try {
      await enablePush();
      showToast({ title: 'Notifications are on', body: 'Tap Send a test to check.', icon: 'notifications-outline', quiet: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t turn them on. Try again.');
    } finally {
      setBusy(null);
      check();
    }
  };
  const turnOff = async () => {
    setBusy('off');
    try {
      await disablePush();
    } finally {
      setBusy(null);
      check();
    }
  };
  const test = async () => {
    setBusy('test');
    try {
      const r = await sendTestPush();
      showToast(
        r.sent
          ? { title: 'Test sent', body: r.failed ? `Reached ${r.sent} of your ${r.sent + r.failed} devices.` : r.sent === 1 ? 'It should appear in a moment.' : `Sent to your ${r.sent} devices.`, icon: 'paper-plane-outline', quiet: true }
          : { title: 'The test didn’t get through', body: 'Turn notifications off and on again here.', icon: 'alert-circle-outline' },
      );
    } catch (e) {
      showToast({ title: 'Couldn’t send a test', body: e instanceof Error ? e.message : 'Try again in a moment.', icon: 'alert-circle-outline' });
    } finally {
      setBusy(null);
    }
  };
  const choose = (key: keyof NotifyPrefs, value: boolean) =>
    setPref(key, value).catch((e) => showToast({ title: 'Couldn’t change that', body: e instanceof Error ? e.message : 'Try again in a moment.', icon: 'alert-circle-outline' }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Notifications" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48 }}>
        {support === 'install' ? (
          <Card tone="lavender">
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconTile icon="share-outline" />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Add UniCircle to your Home Screen</Text>
                <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>On iPhone, notifications only work for apps opened from the Home Screen.</Text>
              </View>
            </Row>
            <View style={{ marginTop: space.lg, gap: space.sm }}>
              {['Tap the Share button at the bottom of Safari', 'Tap Add to Home Screen, then Add', 'Open UniCircle from your Home Screen and come back here'].map((step, i) => (
                <Row key={step} gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <Text style={[type.bodyStrong, { width: 18, color: colors.lavenderInk }]}>{i + 1}</Text>
                  <Text style={[type.body, { flex: 1 }]}>{step}</Text>
                </Row>
              ))}
            </View>
          </Card>
        ) : support === 'unsupported' ? (
          <Card>
            <Text style={type.bodyStrong}>This browser can’t show notifications</Text>
            <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>Use Safari on iPhone (from the Home Screen), or Chrome, Edge or Firefox.</Text>
          </Card>
        ) : perm === 'denied' ? (
          <Card>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconTile icon="notifications-off-outline" />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Notifications are blocked</Text>
                <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>
                  {isIPhone() ? 'Open Settings, tap Notifications, then UniCircle, and turn on Allow Notifications. Then come back here.' : 'Allow notifications for this site in your browser’s settings, then come back here.'}
                </Text>
              </View>
            </Row>
            <Button label="Check again" icon="refresh" small variant="secondary" style={{ marginTop: space.lg, alignSelf: 'flex-start' }} onPress={check} />
          </Card>
        ) : on ? (
          <Card tone="blue">
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>On for {here}</Text>
                <Text style={[type.caption, { marginTop: 2, lineHeight: 21 }]}>
                  {remoteReady ? 'Only while you’re not using UniCircle, and only for what’s switched on below.' : 'Deadline reminders come from this phone. Message notifications come with the App Store version.'}
                </Text>
              </View>
            </Row>
            <Row gap={space.sm} style={{ marginTop: space.lg, flexWrap: 'wrap' }}>
              <Button label="Send a test" icon="paper-plane-outline" small variant="secondary" loading={busy === 'test'} disabled={!!busy} onPress={test} />
              <Button label="Turn off" small variant="ghost" loading={busy === 'off'} disabled={!!busy} onPress={turnOff} />
            </Row>
          </Card>
        ) : (
          <Card>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconTile icon="notifications-outline" />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Get notified</Text>
                <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>Messages, groups, friend requests, classes and deadline reminders.</Text>
              </View>
            </Row>
            <Button label="Turn on notifications" icon="notifications-outline" style={{ marginTop: space.lg }} loading={busy === 'on'} disabled={perm === null || !!busy} onPress={turnOn} />
          </Card>
        )}
        {error ? (
          <Text style={[type.caption, { color: colors.danger, marginTop: space.md, lineHeight: 21 }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>What to tell you about</Text>
        <Group style={{ marginHorizontal: 0 }}>
          {CHOICES.map((c) => (
            <ListItem
              key={c.key}
              title={c.title}
              subtitle={c.subtitle}
              subtitleLines={3}
              left={<IconTile icon={c.icon} />}
              right={<Switch value={prefs[c.key]} onValueChange={(v) => choose(c.key, v)} accessibilityLabel={c.title} />}
            />
          ))}
        </Group>
        {prefs.classes ? (
          <View style={{ marginTop: space.lg }}>
            <Text style={[type.caption, { marginBottom: space.sm, fontWeight: '600' }]}>Remind me before a class</Text>
            <Segmented
              options={LEAD_LABELS}
              value={leadLabel(CLASS_LEADS.includes(s.classLead ?? 0) ? s.classLead! : DEFAULT_CLASS_LEAD)}
              onChange={(label) => setState((x) => ({ ...x, classLead: CLASS_LEADS[LEAD_LABELS.indexOf(label)] }))}
            />
          </View>
        ) : null}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>On the lock screen</Text>
        <Group style={{ marginHorizontal: 0 }}>
          <ListItem
            title="Show message text"
            subtitle={prefs.preview ? 'Shows what the message says' : 'Shows who it’s from, not what it says'}
            left={<IconTile icon={prefs.preview ? 'eye-outline' : 'eye-off-outline'} />}
            right={<Switch value={prefs.preview} onValueChange={(v) => choose('preview', v)} accessibilityLabel="Show message text" />}
          />
        </Group>

        <Text style={[type.caption, { marginTop: space.lg, lineHeight: 21 }]}>
          These choices apply on all your devices, apart from how long before a class, which is just for {here}. University and course groups start muted. To change one group, open it and tap its name.
        </Text>
      </ScrollView>
    </View>
  );
}
