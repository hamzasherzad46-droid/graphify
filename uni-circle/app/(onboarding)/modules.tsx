import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AppText, Button, Card, ChoiceRow, ErrorText, Loading, Screen, StepHeader, TextField } from '@/components/ui';
import { filterModules, useModuleMutations, useMyModuleIds, useUniModules } from '@/features/modules/api';
import { moduleCodeError } from '@/features/onboarding/validation';
import { profileKey, useProfile } from '@/features/profile/api';
import { useAuth } from '@/features/auth/AuthProvider';
import { spacing } from '@/theme/tokens';

export default function Modules() {
  const uniId = useProfile().data?.profile.uni_id ?? null;
  const { session } = useAuth();
  const qc = useQueryClient();
  const [finishing, setFinishing] = useState(false);
  const modules = useUniModules();
  const mine = useMyModuleIds();
  const { enrol, unenrol, create } = useModuleMutations();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => filterModules(modules.data ?? [], query), [modules.data, query]);
  const myIds = mine.data ?? new Set<string>();

  if (modules.isPending || mine.isPending) return <Loading />;

  async function toggle(id: string) {
    setError(null);
    try {
      if (myIds.has(id)) await unenrol.mutateAsync(id);
      else await enrol.mutateAsync({ moduleId: id, colourIndex: myIds.size });
    } catch {
      setError('Couldn’t update your modules. Try again.');
    }
  }

  async function addModule() {
    const problem = moduleCodeError(code) ?? (title.trim() ? null : 'Enter the module name.');
    if (problem) return setError(problem);
    if (!uniId) return setError('Choose your university first.');
    try {
      await create.mutateAsync({ code, title, uniId, colourIndex: myIds.size });
      setAdding(false);
      setCode('');
      setTitle('');
    } catch (e) {
      setError(e instanceof Error && e.message.includes('already exists') ? e.message : 'Couldn’t add that module. Try again.');
    }
  }

  // Re-reading the profile lets the root layout see onboarding is complete
  // and open the main app.
  async function finish() {
    setFinishing(true);
    await qc.invalidateQueries({ queryKey: profileKey(session?.user.id) });
    setFinishing(false);
  }

  return (
    <Screen
      scroll
      footer={
        <Button
          title={myIds.size === 0 ? 'Pick at least one module' : `Finish (${myIds.size} selected)`}
          onPress={finish}
          disabled={myIds.size === 0}
          loading={finishing}
        />
      }
    >
      <StepHeader step={4} total={4} title="Your modules" subtitle="Pick the modules you’re taking this year. You can change them later." />
      <TextField label="Search" value={query} onChangeText={setQuery} placeholder="Code or name, e.g. BIO101" autoCapitalize="none" />
      {shown.map((m) => (
        <ChoiceRow key={m.id} title={m.code} subtitle={m.title} selected={myIds.has(m.id)} onPress={() => toggle(m.id)} />
      ))}
      {shown.length === 0 ? (
        <AppText muted>{query ? 'No modules match. Add it below.' : 'No one at your uni has added modules yet. Add yours below.'}</AppText>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {adding ? (
        <Card>
          <TextField label="Module code" value={code} onChangeText={setCode} placeholder="BIO101" autoCapitalize="characters" maxLength={30} />
          <TextField label="Module name" value={title} onChangeText={setTitle} placeholder="Cell Biology" maxLength={200} />
          <View style={{ gap: spacing.sm }}>
            <Button title="Add and select" onPress={addModule} loading={create.isPending} />
            <Button title="Cancel" variant="secondary" onPress={() => setAdding(false)} />
          </View>
        </Card>
      ) : (
        <Button title="Add a module that isn’t listed" variant="secondary" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}
