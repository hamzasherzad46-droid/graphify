import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, FadeIn, Row, SheetHeader } from '@/components/ui';
import { PostCard } from '@/components/post';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';

export default function CommunityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const c = s.communities.find((x) => x.id === id);
  if (!c) return null;
  const posts = s.posts.filter((p) => p.communityId === c.id).sort((a, b) => b.at.localeCompare(a.at));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={c.kind} onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <FadeIn style={{ paddingHorizontal: space.xl }}>
          <View style={{ backgroundColor: colors.navy, borderRadius: 26, padding: space.xl }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(201,194,242,0.15)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="people" size={24} color={colors.lavender} />
            </View>
            <Text style={{ color: colors.white, fontSize: 24, fontWeight: '800', letterSpacing: -0.5, marginTop: space.lg }}>{c.name}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, marginTop: 4, lineHeight: 20 }}>{c.description}</Text>
            <Row style={{ marginTop: space.lg }}>
              <Button
                label={c.joined ? 'Joined' : 'Join community'}
                icon={c.joined ? 'checkmark' : 'add'}
                small
                variant={c.joined ? 'secondary' : 'accent'}
                onPress={() => {
                  if (!c.joined) showToast({ title: `Joined ${c.name}`, body: 'Its posts now show in your feed.' });
                  actions.toggleCommunity(c.id);
                }}
              />
              {c.joined && (
                <Button
                  label="Post"
                  icon="create-outline"
                  small
                  variant="ghost"
                  style={{ backgroundColor: colors.white }}
                  onPress={() => router.push({ pathname: '/compose', params: { communityId: c.id } })}
                />
              )}
            </Row>
          </View>
        </FadeIn>
        <View style={{ paddingHorizontal: space.xl, gap: space.md, marginTop: space.xl }}>
          <Text style={type.heading}>Posts</Text>
          {posts.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          {!posts.length && <Empty icon="chatbubbles-outline" title="No posts yet" body="Start the conversation — ask a question or share a resource." />}
        </View>
      </ScrollView>
    </View>
  );
}
