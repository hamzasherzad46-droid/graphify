import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanionSettingsDto, CompanionStateDto } from '@undo/shared';
import { del, errorMessage, fieldErrors, get, put } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useSession } from '../../lib/session';
import { Button, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { CompanionForm, type CompanionChoices } from '../../features/companion/CompanionForm';
import { spacing } from '../../ui/theme';

export default function CompanionSettings() {
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const on = !!capabilities?.features.aiBestFriend;
  const state = useQuery({
    queryKey: keys.companion,
    queryFn: () => get<CompanionStateDto>('/v1/companion'),
    enabled: on,
  });
  const settings = state.data?.settings ?? null;
  const [choices, setChoices] = useState<CompanionChoices | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<null | 'save' | 'reset'>(null);
  const [confirm, setConfirm] = useState<null | 'memory' | 'reset'>(null);

  useEffect(() => {
    if (settings && !choices) {
      setChoices({ nickname: settings.nickname, tone: settings.tone, humour: settings.humour, memoryEnabled: settings.memoryEnabled });
    }
  }, [settings, choices]);

  // Nothing to change until it's set up (or it's switched off): back to the chat screen, which explains.
  useEffect(() => {
    if (state.isSuccess && !settings) router.replace('/companion');
  }, [state.isSuccess, settings]);

  async function save() {
    if (!choices) return;
    setConfirm(null);
    setBusy('save');
    setError(null);
    setErrors({});
    setSaved(false);
    try {
      const next = await put<CompanionSettingsDto>('/v1/companion/settings', { ...choices });
      qc.setQueryData<CompanionStateDto>(keys.companion, (s) => (s ? { ...s, settings: next } : s));
      if (!next.memoryEnabled) qc.setQueryData(keys.companionMemories, []);
      setSaved(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function startOver() {
    setBusy('reset');
    setError(null);
    try {
      await del('/v1/companion');
      qc.removeQueries({ queryKey: keys.companionMessages });
      qc.removeQueries({ queryKey: keys.companionMemories });
      await qc.invalidateQueries({ queryKey: keys.companion });
      setConfirm(null);
      router.replace('/companion');
    } catch (err) {
      setError(errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(null);
    }
  }

  if (!choices || !settings) {
    return (
      <Screen>
        <Header title="Name and personality" onBack={() => goBack('/companion')} />
        {!on ? (
          <Notice>AI Best Friend isn’t switched on for this copy of UNDO.</Notice>
        ) : state.isError ? (
          <Notice tone="danger">{errorMessage(state.error)}</Notice>
        ) : (
          <Loading />
        )}
      </Screen>
    );
  }

  const forgetting = settings.memoryEnabled && !choices.memoryEnabled;

  return (
    <Screen>
      <Header title="Name and personality" onBack={() => goBack('/companion')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {saved ? <Notice tone="success">Saved. Its next reply uses these settings.</Notice> : null}
      <CompanionForm
        value={choices}
        onChange={(next) => {
          setSaved(false);
          setChoices(next);
        }}
        errors={errors}
      />
      <Button
        label="Save"
        onPress={() => (forgetting ? setConfirm('memory') : void save())}
        loading={busy === 'save'}
        disabled={!choices.nickname.trim() || !!busy}
        style={{ marginTop: spacing.lg, marginBottom: spacing.xxl }}
        testID="companion-save"
      />

      <Section title="Start over">
        <Text muted style={{ marginBottom: spacing.md }}>
          Deletes the chat, everything it remembers and these settings, so you can set it up again from scratch. Today’s message count
          stays the same.
        </Text>
        <Button label="Start over" kind="danger" onPress={() => setConfirm('reset')} disabled={!!busy} testID="companion-start-over" />
      </Section>

      <ConfirmSheet
        visible={confirm === 'memory'}
        title="Turn memory off?"
        message={`${settings.nickname} will forget everything it remembers about you. This can’t be undone.`}
        confirmLabel="Turn off and forget"
        danger
        busy={busy === 'save'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void save()}
      />
      <ConfirmSheet
        visible={confirm === 'reset'}
        title="Start over?"
        message="Your chat, everything it remembers and its settings are deleted. This can’t be undone."
        confirmLabel="Delete and start over"
        danger
        busy={busy === 'reset'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void startOver()}
      />
    </Screen>
  );
}
