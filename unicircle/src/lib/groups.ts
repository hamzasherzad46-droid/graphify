/**
 * Groups: your university community, your course group, societies and private study groups.
 *
 * The list of your groups lives in the app's state (it comes with the live connection). Messages
 * don't: they're fetched when a group is opened and kept here while the app is open, with new ones
 * arriving over the live connection. Sending shows at once and is confirmed by the server.
 */
import { useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import { actions, getState, setState } from '@/store';
import { ApiError, getActiveGroup, onSocialEvent, serverCall, toPerson, wsSend, type ServerPerson } from '@/lib/social';
import { showToast } from '@/lib/toast';
import type { GroupFind, GroupKind, GroupMessage, GroupSummary } from '@/data/types';

interface ServerGroupMessage {
  id: string;
  from: string;
  text: string;
  at: string;
  clientId?: string;
}

export interface Member {
  id: string;
  name: string;
  color: string;
  course?: string;
  owner: boolean;
}

export interface Room {
  status: 'loading' | 'ready' | 'error' | 'gone';
  error?: string;
  messages: GroupMessage[];
  members?: Member[];
  admin?: boolean;
  /** The group as last loaded (the admin may look at groups that aren't in their list). */
  group?: GroupSummary;
}

export const KIND_LABEL: Record<GroupKind, string> = {
  uni: 'University community',
  course: 'Course group',
  society: 'Society',
  study: 'Private study group',
};
export const KIND_ICON: Record<GroupKind, 'school-outline' | 'book-outline' | 'people-outline' | 'lock-closed-outline'> = {
  uni: 'school-outline',
  course: 'book-outline',
  society: 'people-outline',
  study: 'lock-closed-outline',
};

// ---------------------------------------------------------------------------------------------
// Messages kept while the app is open

const rooms = new Map<string, Room>();
const listeners = new Set<() => void>();
let discover: { status: 'idle' | 'loading' | 'ready' | 'error'; list: GroupFind[] } = { status: 'idle', list: [] };
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const EMPTY: Room = { status: 'loading', messages: [] };

export const useRoom = (id: string) => useSyncExternalStore(subscribe, () => rooms.get(id) ?? EMPTY, () => rooms.get(id) ?? EMPTY);
export const useDiscover = () => useSyncExternalStore(subscribe, () => discover, () => discover);

function setRoom(id: string, change: (r: Room) => Room) {
  rooms.set(id, change(rooms.get(id) ?? EMPTY));
  emit();
}

const myId = () => getState().account?.id;
const toMessage = (m: ServerGroupMessage): GroupMessage => ({ id: m.id, fromId: m.from === myId() ? 'me' : m.from, text: m.text, at: m.at, clientId: m.clientId });

function setGroups(groups?: GroupSummary[]) {
  if (!Array.isArray(groups)) return;
  const open = getActiveGroup();
  setState((s) => ({ ...s, groups: groups.map((g) => (g.id === open ? { ...g, unread: 0 } : g)) }));
}

function patchGroup(id: string, change: (g: GroupSummary) => GroupSummary) {
  setState((s) => ({ ...s, groups: (s.groups || []).map((g) => (g.id === id ? change(g) : g)) }));
}

const message = (e: unknown, fallback = 'Try again in a moment.') => (e instanceof ApiError || e instanceof Error) && e.message ? e.message : fallback;

// ---------------------------------------------------------------------------------------------
// Live events

let started = false;
/** Listen for group messages over the live connection. Safe to call more than once. */
export function startGroups() {
  if (started) return;
  started = true;
  onSocialEvent((e) => {
    if (e.type === 'group-message') {
      const m = e.message as ServerGroupMessage;
      if (e.from) actions.rememberPeople([toPerson(e.from as ServerPerson)]);
      const gid = String(e.gid);
      const mine = m.from === myId();
      const room = rooms.get(gid);
      if (room && room.status === 'ready') {
        const at = room.messages.findIndex((x) => x.id === m.id || (mine && !!m.clientId && x.clientId === m.clientId));
        setRoom(gid, (r) => ({ ...r, messages: at >= 0 ? r.messages.map((x, i) => (i === at ? toMessage(m) : x)) : [...r.messages, toMessage(m)] }));
      }
      const open = getActiveGroup() === gid;
      const name = mine ? 'You' : (e.from?.name as string) || 'Someone';
      patchGroup(gid, (g) => ({ ...g, last: { from: m.from, name, text: m.text, at: m.at }, unread: mine || open ? g.unread : g.unread + 1 }));
      if (open) wsSend({ type: 'gread', id: gid });
      else if (!mine && !e.muted) {
        const g = (getState().groups || []).find((x) => x.id === gid);
        showToast(
          { title: g ? `${name} · ${g.name}` : name, body: m.text, icon: 'people-outline', quiet: true, action: { label: 'Open', onPress: () => router.push({ pathname: '/group/[id]', params: { id: gid } }) } },
          4000,
        );
      }
    } else if (e.type === 'group-unsend') {
      const gid = String(e.gid);
      if (rooms.has(gid)) setRoom(gid, (r) => ({ ...r, messages: r.messages.filter((x) => x.id !== e.id) }));
    } else if (e.type === 'group-gone') {
      const gid = String(e.gid);
      setRoom(gid, (r) => ({ ...r, status: 'gone', error: e.reason === 'removed' ? 'You were removed from this group.' : 'This group was deleted.' }));
      setState((s) => ({ ...s, groups: (s.groups || []).filter((g) => g.id !== gid) }));
    } else if (e.type === 'group-members') {
      const gid = String(e.gid);
      if (rooms.get(gid)?.status === 'ready') openGroup(gid, true);
    } else if (e.type === 'groups') {
      // Sent after blocking or unblocking someone (and joining, leaving, renaming): re-read open groups.
      refreshOpenGroups();
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Reading

/** Your groups and the ones you could join. */
export async function loadGroups() {
  discover = { ...discover, status: discover.list.length ? 'ready' : 'loading' };
  emit();
  try {
    const r = await serverCall<{ groups: GroupSummary[]; discover: GroupFind[] }>('/api/groups');
    setGroups(r.groups);
    discover = { status: 'ready', list: r.discover };
  } catch {
    discover = { ...discover, status: discover.list.length ? 'ready' : 'error' };
  }
  emit();
}

/** Loads a group's recent messages (and, for a study group, who is in it). `quiet` keeps what's showing meanwhile. */
export async function openGroup(id: string, quiet = false) {
  if (!quiet || !rooms.get(id)) setRoom(id, (r) => ({ ...r, status: r.messages.length ? r.status : 'loading', error: undefined }));
  try {
    const r = await serverCall<{ group: GroupSummary; messages: ServerGroupMessage[]; people: ServerPerson[]; members?: (ServerPerson & { owner: boolean })[]; admin?: boolean }>(`/api/groups/${id}`);
    actions.rememberPeople([...r.people, ...(r.members || [])].map(toPerson));
    // Keep anything this phone is still sending.
    const unsent = (rooms.get(id)?.messages || []).filter((m) => m.pending || m.failed);
    const fromServer = r.messages.map(toMessage);
    const messages = [...fromServer, ...unsent.filter((m) => !fromServer.some((x) => x.clientId && x.clientId === m.clientId))];
    rooms.set(id, {
      status: 'ready',
      messages,
      group: { ...r.group, unread: 0 },
      admin: !!r.admin,
      members: r.members?.map((m) => ({ id: m.id, name: m.name, color: m.color, course: m.course, owner: m.owner })),
    });
    emit();
    setState((s) => {
      const list = s.groups || [];
      const next = { ...r.group, unread: 0 };
      return { ...s, groups: list.some((g) => g.id === id) ? list.map((g) => (g.id === id ? next : g)) : r.group.role === 'viewer' ? list : [next, ...list] };
    });
    return r.group;
  } catch (e) {
    const gone = e instanceof ApiError && e.status === 404;
    setRoom(id, (x) => ({
      ...x,
      status: gone || x.status === 'gone' ? 'gone' : x.messages.length ? 'ready' : 'error',
      // Keep a clearer reason already given (removed, or deleted).
      error: x.status === 'gone' && x.error ? x.error : gone ? 'This group isn’t available any more.' : message(e, 'You’re offline. Check your connection and try again.'),
    }));
    if (gone) setState((s) => ({ ...s, groups: (s.groups || []).filter((g) => g.id !== id) }));
    return null;
  }
}

/** Details of a group you're looking at, from your list (or a placeholder while it loads). */
export function groupById(id: string): GroupSummary | undefined {
  return (getState().groups || []).find((g) => g.id === id);
}

// ---------------------------------------------------------------------------------------------
// Messages

let seq = 0;
async function post(id: string, clientId: string, text: string) {
  try {
    const r = await serverCall<{ message: ServerGroupMessage }>(`/api/groups/${id}/messages`, 'POST', { text, clientId });
    setRoom(id, (x) => {
      const has = x.messages.some((m) => m.id === r.message.id && m.clientId !== clientId);
      const messages = has ? x.messages.filter((m) => m.clientId !== clientId) : x.messages.map((m) => (m.clientId === clientId ? toMessage(r.message) : m));
      return { ...x, messages };
    });
    patchGroup(id, (g) => ({ ...g, last: { from: r.message.from, name: 'You', text: r.message.text, at: r.message.at } }));
  } catch (e) {
    const err = e instanceof ApiError && e.code === 'slow-down' ? 'You’re sending very quickly. Tap to try again.' : e instanceof ApiError && e.status >= 400 && e.status < 500 ? message(e) : 'Not sent · tap to try again';
    setRoom(id, (x) => ({ ...x, messages: x.messages.map((m) => (m.clientId === clientId ? { ...m, pending: false, failed: true, error: err } : m)) }));
    if (e instanceof ApiError && e.status === 404) openGroup(id, true);
  }
}

export function sendToGroup(id: string, text: string) {
  const clientId = `g${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  setRoom(id, (r) => ({ ...r, messages: [...r.messages, { id: clientId, clientId, fromId: 'me', text, at: new Date().toISOString(), pending: true }] }));
  post(id, clientId, text);
}

export function retryGroupMessage(id: string, clientId: string) {
  const m = rooms.get(id)?.messages.find((x) => x.clientId === clientId);
  if (!m) return;
  setRoom(id, (r) => ({ ...r, messages: r.messages.map((x) => (x.clientId === clientId ? { ...x, pending: true, failed: false, error: undefined } : x)) }));
  post(id, clientId, m.text);
}

/** Delete your message (or, if you run the group, anyone's) for everyone. */
export async function deleteGroupMessage(id: string, messageId: string) {
  const local = rooms.get(id)?.messages.find((m) => m.id === messageId);
  if (local?.failed) {
    setRoom(id, (r) => ({ ...r, messages: r.messages.filter((m) => m.id !== messageId) }));
    return;
  }
  await serverCall(`/api/groups/${id}/messages/${messageId}`, 'DELETE');
  setRoom(id, (r) => ({ ...r, messages: r.messages.filter((m) => m.id !== messageId) }));
}

// ---------------------------------------------------------------------------------------------
// Joining, leaving and running groups. Each throws ApiError with a message to show.

type GroupReply = { group: GroupSummary; groups: GroupSummary[]; discover: GroupFind[] };

function took(r: GroupReply | { groups: GroupSummary[]; discover: GroupFind[] }) {
  setGroups(r.groups);
  discover = { status: 'ready', list: r.discover };
  emit();
}

export async function createGroup(kind: 'study' | 'society', name: string, about: string) {
  const r = await serverCall<GroupReply>('/api/groups', 'POST', { kind, name, about });
  took(r);
  return r.group;
}

export async function joinGroup(id: string) {
  const r = await serverCall<GroupReply>(`/api/groups/${id}/join`, 'POST', {});
  took(r);
  return r.group;
}

export async function joinWithCode(code: string) {
  const r = await serverCall<GroupReply>('/api/groups/join', 'POST', { code });
  took(r);
  return r.group;
}

export async function leaveGroup(id: string) {
  took(await serverCall<{ groups: GroupSummary[]; discover: GroupFind[] }>(`/api/groups/${id}/leave`, 'POST', {}));
  rooms.delete(id);
  emit();
}

export async function setGroupMuted(id: string, muted: boolean) {
  patchGroup(id, (g) => ({ ...g, muted }));
  try {
    await serverCall(`/api/groups/${id}/mute`, 'POST', { muted });
  } catch (e) {
    patchGroup(id, (g) => ({ ...g, muted: !muted }));
    throw e;
  }
}

export async function editGroup(id: string, name: string, about: string) {
  const r = await serverCall<{ group: GroupSummary }>(`/api/groups/${id}`, 'PUT', { name, about });
  patchGroup(id, () => r.group);
}

export async function newInviteCode(id: string) {
  const r = await serverCall<{ code: string }>(`/api/groups/${id}/code`, 'POST', {});
  patchGroup(id, (g) => ({ ...g, code: r.code }));
  return r.code;
}

export async function removeFromGroup(id: string, personId: string) {
  await serverCall(`/api/groups/${id}/remove`, 'POST', { id: personId });
  await openGroup(id, true);
}

export async function deleteGroup(id: string) {
  took(await serverCall<{ groups: GroupSummary[]; discover: GroupFind[] }>(`/api/groups/${id}`, 'DELETE'));
  rooms.delete(id);
  emit();
}

/** Report a message (about who wrote it), or the group itself (about who runs it). */
export async function reportInGroup(id: string, reason: string, opts: { messageId?: string; note?: string; block?: boolean } = {}) {
  await serverCall(`/api/groups/${id}/report`, 'POST', { reason, message: opts.messageId, note: opts.note, block: !!opts.block });
}

/** Re-read a group after blocking or unblocking someone in it. */
export function refreshOpenGroups() {
  for (const [id, r] of rooms) if (r.status === 'ready') openGroup(id, true);
}

/** Your groups, most recent conversation first. */
export function sortedGroups(groups: GroupSummary[] = []) {
  return [...groups].sort((a, b) => (b.last?.at || b.created).localeCompare(a.last?.at || a.created));
}

export function groupError(e: unknown) {
  return message(e);
}
