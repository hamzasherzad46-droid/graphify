import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, FadeIn, IconButton, PressableScale, Row, SheetHeader } from '@/components/ui';
import { ConnectionHint } from '@/components/connection';
import { GroupTile } from '@/components/groups-panel';
import { REASONS, blockPerson } from '@/components/safety';
import { openPerson } from '@/components/people';
import { actions, personById, setState, useApp } from '@/store';
import { setActiveGroup } from '@/lib/social';
import {
  KIND_LABEL,
  deleteGroupMessage,
  groupError,
  joinGroup,
  openGroup,
  refreshOpenGroups,
  removeFromGroup,
  reportInGroup,
  retryGroupMessage,
  sendToGroup,
  useRoom,
} from '@/lib/groups';
import { confirm } from '@/lib/confirm';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { fmtTime } from '@/lib/date';
import type { GroupMessage, GroupSummary, ReportReason } from '@/data/types';

const LIMIT = 2000;
const BOX_MIN = 46;
const BOX_MAX = 136;
const enterSends =
  Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
const cutToLimit = (t: string) => {
  const s = t.slice(0, LIMIT);
  return /[\uD800-\uDBFF]$/.test(s) ? s.slice(0, -1) : s;
};
const first = (name: string) => name.split(' ')[0] || name;

type Action = { label: string; danger?: boolean; go: () => void };

export default function GroupChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const room = useRoom(id);
  const g: GroupSummary | undefined = (s.groups || []).find((x) => x.id === id) ?? room.group;
  const [text, setText] = useState('');
  const [wasCut, setWasCut] = useState(false);
  const [menu, setMenu] = useState<{ m: GroupMessage; actions: Action[] } | null>(null);
  const [reporting, setReporting] = useState<GroupMessage | null>(null);
  const [joining, setJoining] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const box = useRef<TextInputInstance>(null);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLTextAreaElement | null;
    if (!el?.style) return;
    el.style.height = '0px';
    const full = el.scrollHeight;
    el.style.height = `${Math.min(Math.max(full, BOX_MIN), BOX_MAX)}px`;
    el.style.overflowY = full > BOX_MAX ? 'auto' : 'hidden';
  }, [text]);

  useEffect(() => {
    if (!id) return;
    setActiveGroup(id);
    openGroup(id);
    return () => setActiveGroup(null);
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [room.messages.length, room.status]);

  const close = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/circle', params: { tab: 'Groups' } }));
  const admin = !!s.account?.admin;
  const runs = !!g && g.role === 'owner';
  const member = !!g && (g.role === 'owner' || g.role === 'member');
  const canRemove = (runs && (g?.kind === 'society' || g?.kind === 'study')) || admin;

  const send = () => {
    const t = text.replace(/\n{3,}/g, '\n\n').trim();
    if (!t || !id) return;
    sendToGroup(id, t);
    setText('');
    setWasCut(false);
  };
  const change = (t: string) => {
    if (t.length > LIMIT) {
      setText(cutToLimit(t));
      setWasCut(true);
    } else {
      setText(t);
      if (t.length < LIMIT) setWasCut(false);
    }
  };

  const del = (m: GroupMessage) =>
    confirm(m.fromId === 'me' ? 'Delete your message?' : 'Delete this message?', 'It’s taken away for everyone in the group.', 'Delete', async () => {
      try {
        await deleteGroupMessage(id, m.id);
      } catch (e) {
        showToast({ title: 'Couldn’t delete it', body: groupError(e), icon: 'alert-circle-outline', quiet: true });
      }
    });
  const remove = (personId: string, name: string) =>
    confirm(`Remove ${first(name)}?`, `${first(name)} leaves the group and can’t join again. Their earlier messages stay unless you delete them.`, 'Remove', async () => {
      try {
        await removeFromGroup(id, personId);
        showToast({ title: `${first(name)} was removed`, icon: 'checkmark-circle', quiet: true });
      } catch (e) {
        showToast({ title: 'Couldn’t remove them', body: groupError(e), icon: 'alert-circle-outline', quiet: true });
      }
    });

  /** Press and hold a message: report, block, delete, remove. */
  const openMenu = (m: GroupMessage) => {
    if (m.pending) return;
    const mine = m.fromId === 'me';
    const p = mine ? null : personById(s, m.fromId);
    const list: Action[] = [];
    if (m.failed) list.push({ label: 'Try again', go: () => m.clientId && retryGroupMessage(id, m.clientId) });
    if (!mine && p) {
      list.push({ label: `View ${first(p.name)}’s profile`, go: () => openPerson(p.id) });
      list.push({ label: 'Report message', go: () => setReporting(m) });
      if (!s.blocked?.includes(p.id)) list.push({ label: `Block ${first(p.name)}`, danger: true, go: () => blockPerson(p.id, p.name) });
    }
    if (mine || runs || admin) list.push({ label: mine ? 'Delete for everyone' : 'Delete message', danger: true, go: () => del(m) });
    if (!mine && p && canRemove) list.push({ label: `Remove ${first(p.name)} from the group`, danger: true, go: () => remove(p.id, p.name) });
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...list.map((a) => a.label), 'Cancel'], cancelButtonIndex: list.length, destructiveButtonIndex: list.map((a, i) => (a.danger ? i : -1)).filter((i) => i >= 0) },
        (i) => list[i]?.go(),
      );
    } else setMenu({ m, actions: list });
  };

  const join = async () => {
    if (!g) return;
    setJoining(true);
    try {
      await joinGroup(g.id);
      await openGroup(g.id, true);
    } catch (e) {
      showToast({ title: 'Couldn’t join', body: groupError(e), icon: 'alert-circle-outline', quiet: true });
    } finally {
      setJoining(false);
    }
  };

  const subtitle = g ? (g.kind === 'society' && g.owner ? `Society · run by ${g.owner.name}` : admin && g.role === 'viewer' ? `${KIND_LABEL[g.kind]} · ${g.university}` : KIND_LABEL[g.kind]) : '';
  const near = text.length >= LIMIT - 200;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={g?.name || 'Group'}
        onClose={close}
        closeIcon="chevron-back"
        right={g && room.status !== 'gone' ? <IconButton icon="information-circle-outline" tone="clear" label="Group details" onPress={() => router.push({ pathname: '/group/info', params: { id: g.id } })} /> : undefined}
      />
      {g ? (
        <Row gap={6} style={{ justifyContent: 'center', marginBottom: space.sm, paddingHorizontal: space.xl }}>
          {g.muted ? <Ionicons name="notifications-off-outline" size={13} color={colors.textFaint} accessibilityLabel="Muted" /> : null}
          <Text style={[type.caption, { flexShrink: 1, textAlign: 'center' }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </Row>
      ) : null}
      <ConnectionHint />

      {room.status === 'gone' ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Empty icon="people-outline" title="This group isn’t available" body={room.error || 'It may have been deleted.'} action="Back to groups" onAction={close} />
        </View>
      ) : room.status === 'error' && !room.messages.length ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Empty icon="cloud-offline-outline" title="Couldn’t load this group" body={room.error || 'Check your connection and try again.'} action="Try again" onAction={() => openGroup(id)} />
        </View>
      ) : room.status === 'loading' && !room.messages.length ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.textMuted} />
          <Text style={[type.caption, { marginTop: space.md }]}>Loading messages…</Text>
        </View>
      ) : (
        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, gap: 6 }} keyboardShouldPersistTaps="handled">
          {!room.messages.length ? (
            <View style={{ alignItems: 'center', marginTop: space.xxl, paddingHorizontal: space.xl, gap: space.md }}>
              {g ? <GroupTile kind={g.kind} size={56} /> : null}
              <Text style={[type.subheading, { textAlign: 'center' }]}>No messages yet</Text>
              <Text style={[type.caption, { textAlign: 'center' }]}>
                {g?.kind === 'uni'
                  ? `Everyone at ${g.university} with a confirmed university email is here. Say hello.`
                  : g?.kind === 'course'
                    ? 'Students on your course and in your year are here. Ask about lectures, notes or deadlines.'
                    : g?.kind === 'study'
                      ? 'Invite people with the group’s code (tap ⓘ above). Only people with the code can join.'
                      : 'Start the conversation. Anyone at your university can find this society and join.'}
              </Text>
            </View>
          ) : (
            <Text style={[type.caption, { textAlign: 'center', fontSize: 13, marginBottom: space.sm }]}>Press and hold a message to report it, or to delete yours</Text>
          )}
          {g?.about && room.messages.length === 0 ? (
            <Card style={{ padding: space.lg, marginTop: space.lg }}>
              <Text style={type.micro}>About</Text>
              <Text style={[type.body, { marginTop: 6 }]}>{g.about}</Text>
            </Card>
          ) : null}
          {room.messages.map((m, i) => {
            const mine = m.fromId === 'me';
            const prev = room.messages[i - 1];
            const nextM = room.messages[i + 1];
            const firstOfRun = !prev || prev.fromId !== m.fromId;
            const lastOfRun = !nextM || nextM.fromId !== m.fromId || !!m.failed;
            const p = mine ? null : personById(s, m.fromId);
            return (
              <FadeIn key={m.clientId || m.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: firstOfRun && i ? space.sm : 0 }}>
                {!mine && firstOfRun && p ? (
                  <Pressable onPress={() => openPerson(p.id)} accessibilityRole="button" accessibilityLabel={`${p.name}’s profile`} style={{ marginLeft: 8, marginBottom: 3, minHeight: 24, justifyContent: 'center' }}>
                    <Text style={[type.caption, { fontSize: 13, fontWeight: '700', color: p.color || colors.textMuted }]}>{p.name}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={m.failed ? () => m.clientId && retryGroupMessage(id, m.clientId) : undefined}
                  onLongPress={() => openMenu(m)}
                  delayLongPress={350}
                  accessibilityRole="button"
                  accessibilityLabel={`${mine ? 'You' : p?.name || 'Someone'}: ${m.text}`}
                  accessibilityHint={m.failed ? 'Not sent. Tap to try again' : 'Press and hold for options'}
                  style={{
                    maxWidth: '80%',
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 20,
                    backgroundColor: mine ? colors.navy : colors.surface,
                    borderBottomRightRadius: mine ? 6 : 20,
                    borderBottomLeftRadius: mine ? 20 : 6,
                    opacity: m.pending ? 0.7 : 1,
                    borderWidth: m.failed ? 1.5 : 0,
                    borderColor: colors.danger,
                  }}
                >
                  <Text style={[type.body, { color: mine ? colors.white : colors.text }]}>{m.text}</Text>
                </Pressable>
                {m.failed ? (
                  <Row gap={4} style={{ marginTop: 3, marginHorizontal: 8, maxWidth: '85%' }}>
                    <Ionicons name="alert-circle" size={14} color={colors.danger} />
                    <Text style={[type.caption, { fontSize: 13, color: colors.danger, flexShrink: 1 }]}>{m.error || 'Not sent · tap to try again'}</Text>
                  </Row>
                ) : lastOfRun ? (
                  <Text style={[type.caption, { fontSize: 13, marginTop: 2, marginHorizontal: 8 }]}>{m.pending ? 'Sending…' : fmtTime(m.at)}</Text>
                ) : null}
              </FadeIn>
            );
          })}
        </ScrollView>
      )}

      {room.status === 'gone' ? null : member ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.lg), borderTopWidth: 1, borderTopColor: colors.border }}>
          {(near || wasCut) && (
            <Text
              accessibilityLiveRegion="polite"
              style={[type.caption, { fontSize: 13, marginBottom: 6, marginHorizontal: 8, textAlign: wasCut ? 'left' : 'right', color: wasCut || text.length >= LIMIT ? colors.danger : colors.textFaint }]}
            >
              {wasCut ? `Messages can be up to ${LIMIT.toLocaleString('en-GB')} characters, so the end was cut off.` : `${text.length.toLocaleString('en-GB')} / ${LIMIT.toLocaleString('en-GB')}`}
            </Text>
          )}
          <Row gap={space.sm} style={{ alignItems: 'flex-end' }}>
            <TextInput
              ref={box}
              value={text}
              onChangeText={change}
              placeholder={g ? `Message ${g.name}` : 'Message'}
              placeholderTextColor={colors.textFaint}
              multiline
              {...(Platform.OS === 'web' ? ({ rows: 1 } as object) : null)}
              blurOnSubmit={false}
              onKeyPress={(e) => {
                const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
                if (enterSends && k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              accessibilityLabel={g ? `Message ${g.name}` : 'Message'}
              style={{
                flex: 1,
                minHeight: BOX_MIN,
                maxHeight: BOX_MAX,
                borderRadius: 23,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                paddingHorizontal: space.lg,
                paddingTop: 11,
                paddingBottom: 11,
                fontSize: 16,
                lineHeight: 22,
                textAlignVertical: 'top',
                color: colors.text,
              }}
            />
            <PressableScale
              onPress={send}
              style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: text.trim() ? colors.blue : colors.lavender, alignItems: 'center', justifyContent: 'center' }}
              accessibilityLabel="Send"
            >
              <Ionicons name="arrow-up" size={20} color={colors.white} />
            </PressableScale>
          </Row>
        </View>
      ) : g ? (
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) + 4, borderTopWidth: 1, borderTopColor: colors.border, gap: space.md, alignItems: 'center' }}>
          <Text style={[type.caption, { textAlign: 'center' }]}>{g.role === 'viewer' && admin ? 'You’re looking in as the admin.' : 'Join to write in this group.'}</Text>
          {g.kind !== 'study' ? <Button label="Join group" small loading={joining} onPress={join} /> : null}
        </View>
      ) : null}

      {/* Drawn last, so they sit over the message box. */}
      {menu ? <MessageMenu actions={menu.actions} onClose={() => setMenu(null)} /> : null}
      {reporting ? <ReportMessage groupId={id} m={reporting} name={personById(s, reporting.fromId).name} onDone={() => setReporting(null)} /> : null}
    </KeyboardAvoidingView>
  );
}

/** The options for a message, on Android and the web (an iPhone shows its own action sheet). */
function MessageMenu({ actions: list, onClose }: { actions: Action[]; onClose: () => void }) {
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 10 }}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <FadeIn>
        <Card style={{ margin: space.lg, padding: 0, overflow: 'hidden' }}>
          {list.map((a, i) => (
            <PressableScale
              key={a.label}
              onPress={() => {
                onClose();
                a.go();
              }}
              accessibilityRole="button"
              style={{ minHeight: 52, paddingHorizontal: space.lg, justifyContent: 'center', borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}
            >
              <Text style={[type.body, { color: a.danger ? colors.danger : colors.text }]}>{a.label}</Text>
            </PressableScale>
          ))}
          <PressableScale onPress={onClose} accessibilityRole="button" style={{ minHeight: 52, paddingHorizontal: space.lg, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={[type.bodyStrong, { color: colors.textMuted }]}>Cancel</Text>
          </PressableScale>
        </Card>
      </FadeIn>
    </View>
  );
}

/** Report one message: the reason, and whether to block who wrote it. */
function ReportMessage({ groupId, m, name, onDone }: { groupId: string; m: GroupMessage; name: string; onDone: () => void }) {
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const who = first(name);
  const send = async (reason: ReportReason) => {
    if (busy) return;
    setBusy(true);
    try {
      await reportInGroup(groupId, reason, { messageId: m.id, block });
      actions.report(m.fromId, reason);
      if (block) {
        setState((s) => ({ ...s, blocked: [...new Set([...(s.blocked || []), m.fromId])], friends: s.friends.filter((x) => x !== m.fromId) }));
        refreshOpenGroups();
      }
      showToast({ title: 'Thanks for reporting', body: `We’ll review it${block ? `, and ${who} is blocked` : ''}. They won’t know it was you.`, icon: 'flag-outline', quiet: true });
      onDone();
    } catch (e) {
      showToast({ title: 'Couldn’t send the report', body: groupError(e), icon: 'alert-circle-outline', quiet: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 10 }}>
      <Pressable onPress={onDone} accessibilityLabel="Close" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <FadeIn>
        <Card style={{ margin: space.lg, padding: space.lg }}>
          <Text style={type.bodyStrong}>What’s wrong with this message?</Text>
          <Text style={[type.caption, { marginTop: 2, marginBottom: space.sm }]} numberOfLines={2}>
            “{m.text}”
          </Text>
          {REASONS.filter((r) => r.id !== 'fake' && r.id !== 'photo').map((r, i) => (
            <PressableScale
              key={r.id}
              onPress={() => send(r.id)}
              disabled={busy}
              accessibilityRole="button"
              style={{ minHeight: 46, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center' }}
            >
              <Text style={[type.body, { flex: 1 }]}>{r.label}</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
            </PressableScale>
          ))}
          <Pressable
            onPress={() => setBlock(!block)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: block }}
            style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border }}
          >
            <Ionicons name={block ? 'checkbox' : 'square-outline'} size={22} color={block ? colors.blue : colors.textFaint} />
            <Text style={[type.body, { flex: 1 }]}>Also block {who}</Text>
          </Pressable>
          <Text style={[type.caption, { fontSize: 13, marginTop: space.xs }]}>Reports go to the UniCircle team and are private.</Text>
          <Button label="Cancel" small variant="ghost" style={{ marginTop: space.sm }} onPress={onDone} />
        </Card>
      </FadeIn>
    </View>
  );
}
