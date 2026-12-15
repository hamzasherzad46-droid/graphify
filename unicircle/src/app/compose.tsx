import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Avatar, Button, Chip, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';

const TAGS = ['Question', 'Study group', 'Tip', 'Resource', 'Event', 'Lost & found'];

export default function Compose() {
  const s = useApp();
  const params = useLocalSearchParams<{ communityId?: string }>();
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<string>(params.communityId || 'friends');
  const [tag, setTag] = useState<string | undefined>();
  const joined = s.communities.filter((c) => c.joined);

  const post = () => {
    actions.addPost(text.trim(), audience === 'friends' ? undefined : audience, tag);
    showToast({ title: 'Posted', body: audience === 'friends' ? 'Your friends can see it now.' : `Shared in ${s.communities.find((c) => c.id === audience)?.name || 'the community'}.` });
    router.back();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="New post" onClose={() => router.back()} closeIcon="close" right={<Button label="Post" small variant="accent" disabled={!text.trim()} onPress={post} />} />
      <ScrollView contentContainerStyle={{ padding: space.xl }} keyboardShouldPersistTaps="handled">
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={42} photo={s.profile.photo?.uri} />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            placeholder="What’s happening on your course?"
            placeholderTextColor={colors.textFaint}
            style={{ flex: 1, minHeight: 140, fontSize: 18, lineHeight: 26, color: colors.text, textAlignVertical: 'top', paddingTop: 8 }}
          />
        </Row>
        <Text style={[type.micro, { marginTop: space.xl, marginBottom: 8 }]}>Share with</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="My friends" icon="people-outline" active={audience === 'friends'} onPress={() => setAudience('friends')} />
          {joined.map((c) => (
            <Chip key={c.id} label={c.name} active={audience === c.id} onPress={() => setAudience(c.id)} />
          ))}
        </View>
        <Text style={[type.micro, { marginTop: space.xl, marginBottom: 8 }]}>Tag (optional)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TAGS.map((t) => (
            <Chip key={t} label={t} active={tag === t} onPress={() => setTag(tag === t ? undefined : t)} />
          ))}
        </View>
        <Text style={[type.caption, { marginTop: space.xl, fontSize: 12 }]}>
          Posts are visible only to the people you choose. There are no like counts or followers on UniCircle.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
