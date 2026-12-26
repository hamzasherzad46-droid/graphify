import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/** One plugin can quietly undo another's permission, so this checks what the phones will really be told. */
describe('what the phones are told', () => {
  const settings = JSON.parse(
    execFileSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], {
      encoding: 'utf8',
      env: { ...process.env, EXPO_OFFLINE: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const results = settings._internal.modResults;
  const plist: Record<string, unknown> = results.ios.infoPlist;
  const manifest = results.android.manifest.manifest;
  const asked = (name: string) =>
    manifest['uses-permission'].find((p: { $: Record<string, string> }) => p.$['android:name'] === `android.permission.${name}`)?.$;

  it('explains the microphone, speech, camera and photos on an iPhone', () => {
    for (const what of ['Microphone', 'SpeechRecognition', 'Camera', 'PhotoLibrary'])
      expect(plist[`NS${what}UsageDescription`], what).toMatch(/^Everwell .+\.$/);
  });

  it('can use the microphone on Android', () => {
    expect(asked('RECORD_AUDIO')).toBeDefined();
    expect(asked('RECORD_AUDIO')?.['tools:node']).not.toBe('remove');
  });

  it('never asks where someone is, or to draw over other apps', () => {
    for (const name of ['ACCESS_FINE_LOCATION', 'SYSTEM_ALERT_WINDOW']) expect(asked(name)?.['tools:node']).toBe('remove');
    expect(asked('ACCESS_COARSE_LOCATION')).toBeUndefined();
  });

  it('keeps health answers out of Android’s own backup', () => {
    expect(manifest.application[0].$['android:allowBackup']).toBe('false');
  });
});
