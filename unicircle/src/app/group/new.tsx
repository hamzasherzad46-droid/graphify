import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Row, Segmented, SheetHeader } from '@/components/ui';
import { GroupTile } from '@/components/groups-panel';
import { useApp } from '@/store';
import { createGroup, groupError } from '@/lib/groups';
import { colors, space, type } from '@/lib/theme';

type Kind = 'Study group' | 'Society';

/** Start a private study group (joined by code) or a society (open to your university). */
export default function NewGroup() {
  const params = useLocalSearchParams<{ kind?: string; name?: string }>();
  const s = useApp();
  const [kind, setKind] = useState<Kind>(params.kind === 'society' ? 'Society' : 'Study group');
  const [name, setName] = useState(typeof params.name === 'string' ? params.name.slice(0, 50) : '');
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const society = kind === 'Society';
  const ready = name.trim().length >= 3;

  const create = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const g = await createGroup(society ? 'society' : 'study', name.trim(), about.trim());
      router.replace({ pathname: '/group/[id]', params: { id: g.id } });
    } catch (e) {
      setError(groupError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="New group" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.xl, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Segmented options={['Study group', 'Society'] as Kind[]} value={kind} onChange={setKind} />
        <Card style={{ marginTop: space.xl, padding: space.lg }}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <GroupTile kind={society ? 'society' : 'study'} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{society ? 'Open to your university' : 'Private, by invite code'}</Text>
              <Text style={[type.caption, { marginTop: 2 }]}>
                {society
                  ? `Anyone at ${s.profile.university} can find it and join. You run it: you can remove people and delete messages.`
                  : 'Only people you give the code to can join, up to 30. Good for revision, a project or a lab group.'}
              </Text>
            </View>
          </Row>
        </Card>
        <View style={{ marginTop: space.xl }}>
          <Input
            label="Name"
            value={name}
            onChangeText={(t) => {
              setName(t.slice(0, 50));
              setError('');
            }}
            placeholder={society ? 'e.g. Chess Society' : 'e.g. Stats revision'}
            maxLength={50}
            returnKeyType="next"
            accessibilityLabel="Group name"
          />
          <Input
            label={society ? 'What it’s about' : 'What it’s for (optional)'}
            value={about}
            onChangeText={(t) => setAbout(t.slice(0, 300))}
            placeholder={society ? 'When you meet, who it’s for, anything people should know' : 'e.g. Weekly revision before the January exam'}
            multiline
            maxLength={300}
            accessibilityLabel="What the group is about"
          />
        </View>
        {error ? (
          <Row gap={6} style={{ marginBottom: space.lg, alignItems: 'flex-start' }}>
            <Ionicons name="alert-circle" size={16} color={colors.danger} style={{ marginTop: 2 }} />
            <Text style={[type.caption, { color: colors.danger, flex: 1 }]}>{error}</Text>
          </Row>
        ) : null}
        <Button label={society ? 'Start society' : 'Start study group'} loading={busy} disabled={!ready} onPress={create} />
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg, fontSize: 13 }]}>Keep it friendly: groups follow UniCircle’s community rules, and anyone can report a message.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
