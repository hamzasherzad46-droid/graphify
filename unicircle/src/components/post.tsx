import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { openPerson } from './people';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Card, PressableScale, Row, Tag } from './ui';
import { actions, personById, useApp, photoOf } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { timeAgo } from '@/lib/date';
import type { Post } from '@/data/types';

const EMOJI = ['🔥', '🙏', '😂', '💯', '🙋'];

/**
 * A post. Reactions show *who* in your circle reacted (small avatars), never a public tally —
 * UniCircle deliberately has no follower or like counts.
 */
export function PostCard({ post }: { post: Post }) {
  const s = useApp();
  const author = personById(s, post.authorId);
  const community = s.communities.find((c) => c.id === post.communityId);
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState('');
  const mine = Object.entries(post.reactions).find(([, who]) => who.includes('me'))?.[0];

  return (
    <Card style={{ padding: space.lg }}>
      <Row gap={space.md}>
        <Pressable onPress={() => openPerson(post.authorId)} accessibilityRole="button" accessibilityLabel={`${author.name}'s profile`}>
          <Avatar name={author.name} color={author.color} size={44} photo={photoOf(s, author.id)} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong} onPress={() => openPerson(post.authorId)} numberOfLines={1}>
            {author.name}
          </Text>
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
            {community ? `${community.name} · ` : `${author.course}${author.year ? ` · ${author.year}` : ''} · `}
            {timeAgo(post.at)}
          </Text>
        </View>
      </Row>
      {/* The tag gets its own line above the post, so names and details are never squeezed. */}
      {post.tag ? (
        <View style={{ alignItems: 'flex-start', marginTop: space.md }}>
          <Tag label={post.tag} />
        </View>
      ) : null}
      <Text style={[type.body, { marginTop: post.tag ? space.sm : space.md }]}>{post.text}</Text>

      <Row style={{ marginTop: space.lg, flexWrap: 'wrap' }} gap={8}>
        {EMOJI.map((e) => {
          const who = post.reactions[e] || [];
          const active = who.includes('me');
          if (!who.length && !open) return null;
          return (
            <PressableScale
              key={e}
              onPress={() => actions.react(post.id, e)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 12,
                height: 36,
                borderRadius: radius.pill,
                backgroundColor: active ? colors.lavenderSoft : colors.surfaceAlt,
                borderWidth: 1,
                borderColor: active ? colors.lavenderInk : 'transparent',
              }}
            >
              <Text style={{ fontSize: 16 }}>{e}</Text>
              <Row gap={0}>
                {who
                  .filter((w) => w !== 'me')
                  .slice(0, 3)
                  .map((w, i) => (
                    <View key={w} style={{ marginLeft: i ? -6 : 0 }}>
                      <Avatar name={personById(s, w).name} color={personById(s, w).color} size={18} ring photo={photoOf(s, w)} />
                    </View>
                  ))}
              </Row>
            </PressableScale>
          );
        })}
        <PressableScale
          onPress={() => setOpen(!open)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt }}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close reactions and replies' : 'React or reply'}
        >
          <Ionicons name={open ? 'close' : mine ? 'happy' : 'happy-outline'} size={17} color={colors.textMuted} />
          <Ionicons name="chatbubble-outline" size={16} color={colors.textMuted} />
          {post.comments.length ? <Text style={[type.caption, { color: colors.ink, fontWeight: '600' }]}>{post.comments.length}</Text> : null}
        </PressableScale>
      </Row>

      {(open || post.comments.length > 0) && (
        <View style={{ marginTop: space.lg, gap: space.md }}>
          {post.comments.map((c) => {
            const p = personById(s, c.authorId);
            return (
              <Row key={c.id} gap={space.sm} style={{ alignItems: 'flex-start' }}>
                <Avatar name={p.name} color={p.color} size={30} photo={photoOf(s, p.id)} />
                <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <Text style={[type.caption, { color: colors.ink, fontWeight: '700' }]}>{p.name}</Text>
                  <Text style={[type.body, { fontSize: 15, lineHeight: 22, marginTop: 2 }]}>{c.text}</Text>
                </View>
              </Row>
            );
          })}
          {open && (
            <Row gap={space.sm}>
              <TextInput
                value={reply}
                onChangeText={setReply}
                placeholder="Write a reply…"
                placeholderTextColor={colors.textFaint}
                style={{ flex: 1, height: 44, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, paddingHorizontal: 16, fontSize: 16, color: colors.text }}
                onSubmitEditing={() => {
                  if (reply.trim()) actions.comment(post.id, reply.trim());
                  setReply('');
                }}
              />
              <PressableScale
                onPress={() => {
                  if (reply.trim()) actions.comment(post.id, reply.trim());
                  setReply('');
                }}
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}
                accessibilityRole="button"
                accessibilityLabel="Send reply"
              >
                <Ionicons name="arrow-up" size={18} color={colors.white} />
              </PressableScale>
            </Row>
          )}
        </View>
      )}
    </Card>
  );
}
