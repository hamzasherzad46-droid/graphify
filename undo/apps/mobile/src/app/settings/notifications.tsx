import { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationSettingsDto, PushTestResultDto } from '@undo/shared';
import { ApiError, errorMessage, get, patch, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { deviceState, isIosDevice, pushSupport, syncPush, turnOffPush, turnOnPush, type DeviceState } from '../../lib/push';
import { useMe, useSession } from '../../lib/session';
import { Button, Header, Loading, Notice, Screen, Section, Text, ToggleRow } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

type Busy = null | 'on' | 'off' | 'test' | 'settings';

export default function Notifications() {
  const me = useMe();
  const { capabilities } = useSession();
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: keys.notificationSettings,
    queryFn: () => get<NotificationSettingsDto>('/v1/me/notifications'),
  });
  const support = pushSupport();
  const vapidKey = capabilities?.push?.web ? capabilities.push.vapidPublicKey : null;
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);

  const checkDevice = useCallback(() => {
    deviceState(me.user.id)
      .then(setDevice)
      .catch(() => setDevice('off'));
  }, [me.user.id]);

  useEffect(() => {
    checkDevice();
    // Someone may allow notifications in their browser's settings and come back.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkDevice();
    });
    return () => sub.remove();
  }, [checkDevice]);

  // Called straight from the tap, so the browser shows its permission prompt.
  function turnOn() {
    if (!vapidKey) return;
    setBusy('on');
    setError(null);
    setResult(null);
    turnOnPush(vapidKey, me.user.id)
      .then(() => {
        setDevice('on');
        void qc.invalidateQueries({ queryKey: keys.notificationSettings });
      })
      .catch((err: unknown) => {
        setError(errorMessage(err));
        checkDevice();
      })
      .finally(() => setBusy(null));
  }

  async function turnOff() {
    setBusy('off');
    setError(null);
    setResult(null);
    try {
      await turnOffPush();
      setDevice('off');
      void qc.invalidateQueries({ queryKey: keys.notificationSettings });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy('test');
    setError(null);
    setResult(null);
    try {
      let res: PushTestResultDto;
      try {
        res = await post<PushTestResultDto>('/v1/push/test');
      } catch (err) {
        // The server forgot this device (its push service said so once): give it the address again.
        if (!(err instanceof ApiError && err.code === 'not_subscribed') || !vapidKey) throw err;
        await syncPush(vapidKey, me.user.id, true);
        res = await post<PushTestResultDto>('/v1/push/test');
      }
      if (res.sent > 0) {
        setResult({
          tone: 'success',
          text: 'Sent. It should appear in a few seconds. If it doesn’t, check that your phone allows notifications from your browser.',
        });
      } else {
        // The address is no good (the server may already have dropped it): start again from off, so
        // turning on gets a fresh one from the browser.
        await turnOffPush();
        void qc.invalidateQueries({ queryKey: keys.notificationSettings });
        setResult({
          tone: 'warning',
          text: 'Your browser’s notification service didn’t accept it, so notifications are off on this device for now. Turn them on again, then send another test.',
        });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
      checkDevice();
    }
  }

  async function update(change: Partial<Omit<NotificationSettingsDto, 'devices'>>) {
    setBusy('settings');
    setError(null);
    try {
      qc.setQueryData(keys.notificationSettings, await patch<NotificationSettingsDto>('/v1/me/notifications', change));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const s = settings.data;

  return (
    <Screen>
      <Header title="Notifications" onBack={() => goBack()} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}

      <Section title="This device">
        <DeviceStatus
          support={support}
          device={device}
          available={!!vapidKey}
          busy={busy}
          onTurnOn={turnOn}
          onTurnOff={() => void turnOff()}
          onTest={() => void sendTest()}
          onCheckAgain={checkDevice}
        />
      </Section>

      {settings.isPending ? (
        <Loading />
      ) : settings.isError || !s ? (
        <>
          <Notice tone="danger">{errorMessage(settings.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void settings.refetch()} />
        </>
      ) : (
        <>
          <Section title="Notify me about">
            <ToggleRow
              label="Messages"
              description="New messages from your matches."
              value={s.messages}
              onChange={(v) => void update({ messages: v })}
              disabled={busy === 'settings'}
            />
            <ToggleRow
              label="Matches"
              description="When someone you liked likes you back."
              value={s.matches}
              onChange={(v) => void update({ matches: v })}
              disabled={busy === 'settings'}
            />
            <ToggleRow
              label="Plans"
              description="When a match starts, changes, confirms or cancels a plan, and a reminder 2 hours before a confirmed plan."
              value={s.plans}
              onChange={(v) => void update({ plans: v })}
              disabled={busy === 'settings'}
            />
          </Section>
          <Section title="What they show">
            <ToggleRow
              label="Show names and messages"
              description="When this is off, notifications only say what happened, like “You have a new message”, so nobody who glances at your screen sees who it’s from or what it says."
              value={s.previews}
              onChange={(v) => void update({ previews: v })}
              disabled={busy === 'settings'}
            />
          </Section>
          <Text variant="secondary" muted style={{ marginBottom: spacing.xl }}>
            These choices apply on every device where notifications are on
            {s.devices ? ` (${s.devices === 1 ? 'one device' : `${s.devices} devices`} now)` : ''}. You won’t get them while UNDO
            is open on your screen, except plan reminders. Signing out of a device turns its notifications off.
          </Text>
        </>
      )}
    </Screen>
  );
}

function DeviceStatus({
  support,
  device,
  available,
  busy,
  onTurnOn,
  onTurnOff,
  onTest,
  onCheckAgain,
}: {
  support: ReturnType<typeof pushSupport>;
  device: DeviceState | null;
  available: boolean;
  busy: Busy;
  onTurnOn: () => void;
  onTurnOff: () => void;
  onTest: () => void;
  onCheckAgain: () => void;
}) {
  if (support === 'native') {
    return (
      <Notice>
        Notifications in the iPhone and Android apps come with their App Store and Google Play versions, which aren’t out yet. For now,
        open UNDO in Chrome on Android, or add it to your iPhone’s Home Screen from Safari, and turn them on there.
      </Notice>
    );
  }
  if (support === 'ios-home-screen') {
    return (
      <View testID="push-ios-steps">
        <Notice>On iPhone and iPad, notifications work once UNDO is on your Home Screen (iOS 16.4 or later).</Notice>
        <Text style={{ marginBottom: spacing.xs }}>1. In Safari, tap the Share button.</Text>
        <Text style={{ marginBottom: spacing.xs }}>2. Tap “Add to Home Screen”, then Add.</Text>
        <Text style={{ marginBottom: spacing.xs }}>3. Open UNDO from your Home Screen and sign in.</Text>
        <Text>4. Come back here and turn notifications on.</Text>
      </View>
    );
  }
  if (support === 'insecure') {
    return <Notice tone="warning">Notifications need a secure connection. Open UNDO from its https:// address.</Notice>;
  }
  if (support === 'unsupported') {
    return (
      <Notice tone="warning">
        {isIosDevice()
          ? 'Notifications need iOS 16.4 or later. You can update in Settings › General › Software Update.'
          : 'This browser can’t show notifications from websites. Chrome, Edge, Firefox and Safari can.'}
      </Notice>
    );
  }
  if (!available) return <Notice tone="warning">Notifications aren’t switched on for this copy of UNDO.</Notice>;
  if (device === null) return <Loading />;
  if (device === 'blocked') {
    return (
      <View testID="push-blocked">
        <Notice tone="warning">
          Notifications are blocked for UNDO in this browser. To allow them, open the site’s settings (tap the icon next to the address,
          or your phone’s Settings if UNDO is on your Home Screen), allow Notifications, then come back.
        </Notice>
        <Button label="Check again" kind="secondary" onPress={onCheckAgain} testID="push-check-again" />
      </View>
    );
  }
  if (device === 'off') {
    return (
      <View style={{ gap: spacing.md }} testID="push-off">
        <Text muted>Off on this device. Turn them on to hear about new messages, matches and plans when UNDO isn’t open.</Text>
        <Button label="Turn on notifications" icon="bell" onPress={onTurnOn} loading={busy === 'on'} disabled={!!busy} testID="push-on" />
      </View>
    );
  }
  return (
    <View style={{ gap: spacing.md }} testID="push-is-on">
      <Text>On for this device.</Text>
      <Button label="Send a test notification" kind="secondary" onPress={onTest} loading={busy === 'test'} disabled={!!busy} testID="push-test" />
      <Button label="Turn off on this device" kind="ghost" onPress={onTurnOff} loading={busy === 'off'} disabled={!!busy} testID="push-off-button" />
    </View>
  );
}
