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
          <Avatar name={author.name} color={author.color} size={42} photo={photoOf(s, author.id)} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong} onPress={() => openPerson(post.authorId)}>
            {author.name}
          </Text>
          <Text style={[type.caption, { fontSize: 12 }]} numberOfLines={1}>
            {community ? `${community.name} · ` : `${author.course}${author.year ? ` · ${author.year}` : ''} · `}
            {timeAgo(post.at)}
          </Text>
        </View>
        {post.tag ? <Tag label={post.tag} /> : null}
      </Row>
      <Text style={[type.body, { marginTop: space.md }]}>{post.text}</Text>

      <Row style={{ marginTop: space.md, flexWrap: 'wrap' }} gap={6}>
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
                gap: 4,
                paddingHorizontal: 10,
                height: 32,
                borderRadius: radius.pill,
                backgroundColor: active ? colors.lavenderSoft : colors.surfaceAlt,
                borderWidth: 1,
                borderColor: active ? colors.lavenderInk : 'transparent',
              }}
            >
              <Text style={{ fontSize: 15 }}>{e}</Text>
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
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt }}
        >
          <Ionicons name={open ? 'close' : mine ? 'happy' : 'happy-outline'} size={16} color={colors.textMuted} />
          <Ionicons name="chatbubble-outline" size={15} color={colors.textMuted} />
          {post.comments.length ? <Text style={[type.caption, { fontSize: 12 }]}>{post.comments.length}</Text> : null}
        </PressableScale>
      </Row>

      {(open || post.comments.length > 0) && (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          {post.comments.map((c) => {
            const p = personById(s, c.authorId);
            return (
              <Row key={c.id} gap={space.sm} style={{ alignItems: 'flex-start' }}>
                <Avatar name={p.name} color={p.color} size={26} photo={photoOf(s, p.id)} />
                <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text style={[type.caption, { color: colors.ink, fontWeight: '700' }]}>{p.name}</Text>
                  <Text style={[type.body, { fontSize: 14 }]}>{c.text}</Text>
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
                style={{ flex: 1, height: 40, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, paddingHorizontal: 14, fontSize: 14, color: colors.text }}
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
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}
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
