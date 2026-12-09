import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MAX_COMPANION_MEMORIES, type CompanionMemoryDto, type CompanionStateDto } from '@undo/shared';
import { del, errorMessage, get, patch, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useSession } from '../../lib/session';
import { Button, Field, Header, IconButton, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { radii, spacing, useColors } from '../../ui/theme';

export default function CompanionMemories() {
  const c = useColors();
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const on = !!capabilities?.features.aiBestFriend;
  const state = useQuery({ queryKey: keys.companion, queryFn: () => get<CompanionStateDto>('/v1/companion'), enabled: on });
  const settings = state.data?.settings ?? null;
  const memories = useQuery({
    queryKey: keys.companionMemories,
    queryFn: () => get<CompanionMemoryDto[]>('/v1/companion/memories'),
    enabled: on && !!settings?.memoryEnabled,
  });
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forgetAll, setForgetAll] = useState(false);

  useEffect(() => {
    if (state.isSuccess && !settings) router.replace('/companion');
  }, [state.isSuccess, settings]);

  async function run(what: string, work: () => Promise<void>) {
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    run('add', async () => {
      const added = await post<CompanionMemoryDto>('/v1/companion/memories', { text: text.trim() });
      qc.setQueryData<CompanionMemoryDto[]>(keys.companionMemories, (list) => [...(list ?? []), added]);
      setText('');
    });

  const saveEdit = () =>
    run('edit', async () => {
      if (!editing) return;
      const changed = await patch<CompanionMemoryDto>(`/v1/companion/memories/${editing.id}`, { text: editing.text.trim() });
      qc.setQueryData<CompanionMemoryDto[]>(keys.companionMemories, (list) => (list ?? []).map((m) => (m.id === changed.id ? changed : m)));
      setEditing(null);
    });

  const remove = (id: string) =>
    run(id, async () => {
      await del(`/v1/companion/memories/${id}`);
      qc.setQueryData<CompanionMemoryDto[]>(keys.companionMemories, (list) => (list ?? []).filter((m) => m.id !== id));
    });

  const removeAll = () =>
    run('all', async () => {
      await del('/v1/companion/memories');
      qc.setQueryData(keys.companionMemories, []);
      setForgetAll(false);
    });

  const nickname = settings?.nickname ?? 'AI Best Friend';
  const list = memories.data ?? [];

  return (
    <Screen>
      <Header title="What it remembers" onBack={() => goBack('/companion')} />
      {!on ? (
        <Notice>AI Best Friend isn’t switched on for this copy of UNDO.</Notice>
      ) : !settings ? (
        state.isError ? <Notice tone="danger">{errorMessage(state.error)}</Notice> : <Loading />
      ) : !settings.memoryEnabled ? (
        <>
          <Notice>Memory is off, so {nickname} doesn’t remember anything between chats beyond the conversation itself.</Notice>
          <Button label="Turn it on in settings" kind="secondary" onPress={() => router.push('/companion/settings')} />
        </>
      ) : memories.isPending ? (
        <Loading />
      ) : memories.isError ? (
        <>
          <Notice tone="danger">{errorMessage(memories.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void memories.refetch()} />
        </>
      ) : (
        <>
          <Text muted style={{ marginBottom: spacing.lg }}>
            {nickname} notes things you mention so chats feel more personal, and uses them in its replies. You can add, change or delete
            anything here. It remembers up to {MAX_COMPANION_MEMORIES} things.
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}

          <Section title={`Remembered (${list.length} of ${MAX_COMPANION_MEMORIES})`}>
            {list.length === 0 ? (
              <Text muted>Nothing yet. It notes things every few messages, or you can add something below.</Text>
            ) : (
              <View style={{ gap: spacing.xs }}>
                {list.map((m) =>
                  editing?.id === m.id ? (
                    <View key={m.id} style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md }}>
                      <Field
                        label="Change it"
                        value={editing.text}
                        onChangeText={(t) => setEditing({ id: m.id, text: t })}
                        maxLength={200}
                        multiline
                        autoFocus
                        testID="memory-edit"
                      />
                      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                        <Button label="Save" onPress={() => void saveEdit()} loading={busy === 'edit'} disabled={!editing.text.trim()} style={{ flex: 1 }} />
                        <Button label="Cancel" kind="secondary" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                      </View>
                    </View>
                  ) : (
                    <View
                      key={m.id}
                      testID="memory"
                      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text>{m.text}</Text>
                        <Text variant="caption" muted>
                          {m.source === 'ai' ? `Noted by ${nickname}` : 'Added or changed by you'}
                        </Text>
                      </View>
                      <Button label="Edit" kind="ghost" onPress={() => setEditing({ id: m.id, text: m.text })} style={{ paddingHorizontal: spacing.sm }} />
                      <IconButton icon="trash" label={`Delete: ${m.text}`} tone="plain" onPress={() => void remove(m.id)} disabled={busy === m.id} />
                    </View>
                  ),
                )}
              </View>
            )}
          </Section>

          {list.length < MAX_COMPANION_MEMORIES ? (
            <Section title="Add something">
              <Field
                label={`Something ${nickname} should know`}
                value={text}
                onChangeText={setText}
                placeholder="I’m training for a half marathon"
                maxLength={200}
                testID="memory-new"
              />
              <Button label="Add" kind="secondary" onPress={() => void add()} loading={busy === 'add'} disabled={!text.trim()} testID="memory-add" />
            </Section>
          ) : (
            <Notice>That’s the most it can remember. Delete something to add another.</Notice>
          )}

          {list.length ? (
            <Button label="Forget everything" kind="danger" onPress={() => setForgetAll(true)} style={{ marginBottom: spacing.xl }} testID="memory-forget-all" />
          ) : null}
        </>
      )}
      <ConfirmSheet
        visible={forgetAll}
        title="Forget everything?"
        message={`${nickname} will forget everything listed here. Memory stays on, so it can start noting things again.`}
        confirmLabel="Forget everything"
        danger
        busy={busy === 'all'}
        onCancel={() => setForgetAll(false)}
        onConfirm={() => void removeAll()}
      />
    </Screen>
  );
}
