import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CONNECT_CODE_PATTERN, formatConnectCode, normalizeConnectCode, type ConnectResultDto } from '@undo/shared';
import { errorMessage, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Header, Notice, Screen, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

/** Opened from someone's shared link: /connect/ABCDEF23. */
export default function ConnectFromLink() {
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ code: string }>();
  const code = normalizeConnectCode(String(params.code ?? ''));
  const valid = CONNECT_CODE_PATTERN.test(code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConnectResultDto | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const res = await post<ConnectResultDto>('/v1/connections', { code });
      setResult(res);
      void qc.invalidateQueries({ queryKey: keys.connections });
      void qc.invalidateQueries({ queryKey: keys.mutuals });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Connect" onBack={() => goBack('/discover/mutuals')} />
      {!valid ? (
        <Notice tone="danger">This link doesn’t contain a valid code. Ask for the link again.</Notice>
      ) : result ? (
        <>
          <Notice tone="success">
            {result.status === 'connected'
              ? `You’re now connected with ${result.person.displayName}.`
              : `Request sent to ${result.person.displayName}. You’ll be connected when they accept.`}
          </Notice>
          <Button label="Go to Mutuals" onPress={() => router.replace('/discover/mutuals')} />
        </>
      ) : (
        <>
          <Text variant="displayS" style={{ marginBottom: spacing.sm }}>
            Connect with the person who shared {formatConnectCode(code)}?
          </Text>
          <Text muted style={{ marginBottom: spacing.lg }}>
            Only do this if you know them. Once they accept, you’ll each see people the other knows in Mutuals.
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button label="Send request" onPress={send} loading={busy} testID="send-link-request" />
          <Button label="Not now" kind="ghost" onPress={() => router.replace('/discover/mutuals')} style={{ marginTop: spacing.sm }} />
        </>
      )}
    </Screen>
  );
}
