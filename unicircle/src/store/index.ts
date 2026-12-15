/**
 * App state: one connected store for timetable, study, social and campus data,
 * persisted on-device with AsyncStorage.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState, Assignment, ClassSession, Deck, Exam, Lecture, Module, MoneyLine, MyFlatmateProfile, Person, Profile, ProfilePhoto, Quiz, ReportReason, Spend } from '@/data/types';
import { buildSeed } from '@/data/seed';
import { uid } from '@/lib/id';
import { addDays, isSameDay, startOfDay } from '@/lib/date';
import { moduleColors } from '@/lib/theme';

const KEY = 'unicircle:v1';

let state: AppState = buildSeed(true);
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch((e) => console.warn('[store] save failed', e));
  }, 250);
}

export function setState(fn: (s: AppState) => AppState) {
  state = fn(state);
  emit();
  persist();
}

export function getState() {
  return state;
}

export async function hydrate() {
  if (hydrated) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const seed = buildSeed(false);
      const saved = JSON.parse(raw) as AppState;
      // Bring in students added in later versions (e.g. flatmate listings) without touching saved data.
      // Saved fields win; seed fills in fields added since (bios, friend graph).
      const savedPeople = saved.people || [];
      const known = new Set(savedPeople.map((p) => p.id));
      const seedById = new Map(seed.people.map((p) => [p.id, p]));
      const people = [...savedPeople.map((p) => ({ ...seedById.get(p.id), ...p })), ...seed.people.filter((p) => !known.has(p.id))];
      // Older saves named module groups by code ("PSYC2010 Cognitive Neuroscience"); keep just the name.
      const communities = saved.communities?.map((c) => ({ ...c, name: c.name.replace(/^[A-Z]{2,5}\d{3,5}\s+/, '') }));
      state = { ...seed, ...saved, people, ...(communities ? { communities } : {}) };
    }
  } catch (e) {
    console.warn('[store] load failed', e);
  }
  hydrated = true;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useApp(): AppState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hydrated,
    () => hydrated,
  );
}

const patch = <K extends keyof AppState>(key: K, fn: (v: AppState[K]) => AppState[K]) => setState((s) => ({ ...s, [key]: fn(s[key]) }));
const replaceById = <T extends { id: string }>(list: T[], id: string, fn: (x: T) => T) => list.map((x) => (x.id === id ? fn(x) : x));

/** Marks study activity today and maintains the streak. */
function touchStudy() {
  setState((s) => {
    const now = new Date();
    if (s.lastStudyDay && isSameDay(new Date(s.lastStudyDay), now)) return s;
    const yesterday = addDays(startOfDay(now), -1);
    const continued = s.lastStudyDay && isSameDay(new Date(s.lastStudyDay), yesterday);
    return { ...s, studyStreak: continued ? s.studyStreak + 1 : 1, lastStudyDay: now.toISOString() };
  });
}

export const actions = {
  completeOnboarding(profile: Omit<Profile, 'onboarded'>, sample: boolean) {
    const seed = buildSeed(sample);
    setState(() => ({
      ...seed,
      profile: { ...profile, onboarded: true },
      communities: seed.communities.map((c) => {
        if (c.id === 'c_uni') return { ...c, name: profile.university };
        if (c.id === 'c_course') return { ...c, name: profile.course };
        if (c.id === 'c_year') return { ...c, name: `${profile.course} · ${profile.year}` };
        return c;
      }),
    }));
  },
  updateProfile(p: Partial<Profile>) {
    patch('profile', (x) => ({ ...x, ...p }));
  },
  setPhoto(photo: ProfilePhoto | undefined) {
    setState((s) => ({ ...s, profile: { ...s.profile, photo } }));
  },
  setPhotoVisibility(photoVisibility: 'friends' | 'everyone') {
    setState((s) => ({ ...s, profile: { ...s.profile, photoVisibility } }));
  },
  addPhotoStrike() {
    setState((s) => ({ ...s, photoStrikes: [...(s.photoStrikes || []).filter((t) => Date.now() - t < 86_400_000), Date.now()] }));
  },
  report(personId: string, reason: ReportReason) {
    setState((s) => ({ ...s, reports: [...(s.reports || []).filter((r) => r.personId !== personId), { personId, reason, at: Date.now() }] }));
  },
  setAppearance(appearance: 'system' | 'light' | 'dark') {
    setState((s) => ({ ...s, appearance }));
  },
  reset() {
    setState((s) => ({ ...buildSeed(true), appearance: s.appearance }));
  },

  // Modules & timetable
  addModule(code: string, name: string): Module {
    const m: Module = { id: uid('mod'), code: code.toUpperCase(), name, color: moduleColors[state.modules.length % moduleColors.length] };
    patch('modules', (l) => [...l, m]);
    return m;
  },
  addSession(s: Omit<ClassSession, 'id'>): string {
    const id = uid('ses');
    patch('sessions', (l) => [...l, { ...s, id }]);
    return id;
  },
  removeSession(id: string) {
    patch('sessions', (l) => l.filter((x) => x.id !== id));
  },
  /** Put back a class that was just deleted (Undo). */
  restoreSession(s: ClassSession) {
    patch('sessions', (l) => (l.some((x) => x.id === s.id) ? l : [...l, s]));
  },
  importCalendar(url: string, sessions: ClassSession[]) {
    setState((s) => ({ ...s, calendarUrl: url, sessions: [...s.sessions.filter((x) => x.source !== 'calendar'), ...sessions] }));
  },

  // Assignments
  addAssignment(a: Omit<Assignment, 'id'>): string {
    const id = uid('as');
    patch('assignments', (l) => [...l, { ...a, id }]);
    return id;
  },
  updateAssignment(id: string, fn: (a: Assignment) => Assignment) {
    patch('assignments', (l) => replaceById(l, id, fn));
  },
  toggleMilestone(assignmentId: string, milestoneId: string) {
    actions.updateAssignment(assignmentId, (a) => ({ ...a, milestones: a.milestones.map((m) => (m.id === milestoneId ? { ...m, done: !m.done } : m)) }));
  },
  removeAssignment(id: string) {
    patch('assignments', (l) => l.filter((x) => x.id !== id));
  },

  // Lectures
  addLecture(l: Omit<Lecture, 'id' | 'highlights'>): string {
    const id = uid('lec');
    patch('lectures', (list) => [{ ...l, id, highlights: [] }, ...list]);
    touchStudy();
    return id;
  },
  updateLecture(id: string, fn: (l: Lecture) => Lecture) {
    patch('lectures', (l) => replaceById(l, id, fn));
  },
  toggleHighlight(id: string, sentence: string) {
    actions.updateLecture(id, (l) => ({
      ...l,
      highlights: l.highlights.includes(sentence) ? l.highlights.filter((h) => h !== sentence) : [...l.highlights, sentence],
    }));
  },
  removeLecture(id: string) {
    patch('lectures', (l) => l.filter((x) => x.id !== id));
  },

  // Study tools
  addDeck(d: Omit<Deck, 'id'>): string {
    const id = uid('deck');
    patch('decks', (l) => [{ ...d, id }, ...l]);
    return id;
  },
  /** Leitner spaced repetition: correct moves a card up a box (longer interval), wrong resets it. */
  reviewCard(deckId: string, cardId: string, correct: boolean) {
    const intervals = [0, 1, 3, 7, 16];
    patch('decks', (l) =>
      replaceById(l, deckId, (d) => ({
        ...d,
        cards: d.cards.map((c) => {
          if (c.id !== cardId) return c;
          const box = correct ? Math.min(4, c.box + 1) : 0;
          return { ...c, box, due: addDays(startOfDay(new Date()), intervals[box]).toISOString() };
        }),
      })),
    );
    touchStudy();
  },
  addQuiz(q: Omit<Quiz, 'id'>): string {
    const id = uid('quiz');
    patch('quizzes', (l) => [{ ...q, id }, ...l]);
    return id;
  },
  recordQuizAttempt(id: string, score: number, total: number) {
    patch('quizzes', (l) => replaceById(l, id, (q) => ({ ...q, attempts: [...q.attempts, { date: new Date().toISOString(), score, total }] })));
    touchStudy();
  },

  // Exams
  addExam(e: Omit<Exam, 'id'>): string {
    const id = uid('exam');
    patch('exams', (l) => [...l, { ...e, id }]);
    return id;
  },
  updateExam(id: string, fn: (e: Exam) => Exam) {
    patch('exams', (l) => replaceById(l, id, fn));
  },
  toggleRevisionTask(examId: string, taskId: string) {
    actions.updateExam(examId, (e) => ({ ...e, plan: e.plan.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)) }));
    touchStudy();
  },

  // Assistant
  addAssistantMessage(role: 'user' | 'assistant', text: string, sources?: string[]) {
    patch('assistant', (l) => [...l, { id: uid('msg'), role, text, at: new Date().toISOString(), sources }]);
  },
  clearAssistant() {
    patch('assistant', () => []);
  },

  // Social
  addPost(text: string, communityId?: string, tag?: string) {
    patch('posts', (l) => [{ id: uid('post'), authorId: 'me', text, communityId, tag, at: new Date().toISOString(), reactions: {}, comments: [] }, ...l]);
  },
  react(postId: string, emoji: string) {
    patch('posts', (l) =>
      replaceById(l, postId, (p) => {
        const reactions: Record<string, string[]> = {};
        for (const [k, v] of Object.entries(p.reactions)) reactions[k] = v.filter((x) => x !== 'me');
        const had = (p.reactions[emoji] || []).includes('me');
        if (!had) reactions[emoji] = [...(reactions[emoji] || []), 'me'];
        for (const k of Object.keys(reactions)) if (!reactions[k].length) delete reactions[k];
        return { ...p, reactions };
      }),
    );
  },
  comment(postId: string, text: string) {
    patch('posts', (l) => replaceById(l, postId, (p) => ({ ...p, comments: [...p.comments, { id: uid('cm'), authorId: 'me', text, at: new Date().toISOString() }] })));
  },
  sendMessage(threadId: string, text: string) {
    patch('threads', (l) => replaceById(l, threadId, (t) => ({ ...t, messages: [...t.messages, { id: uid('dm'), fromId: 'me', text, at: new Date().toISOString() }] })));
  },
  openThread(threadId: string) {
    patch('threads', (l) => replaceById(l, threadId, (t) => ({ ...t, unread: 0 })));
  },
  threadWith(personId: string): string {
    const existing = state.threads.find((t) => t.participantIds.length === 1 && t.participantIds[0] === personId);
    if (existing) return existing.id;
    const id = uid('th');
    patch('threads', (l) => [{ id, participantIds: [personId], messages: [], unread: 0 }, ...l]);
    return id;
  },
  /** Friendships are mutual: both people have to agree. Accepting makes you friends with each other. */
  acceptFriend(id: string) {
    setState((s) => ({
      ...s,
      friends: s.friends.includes(id) ? s.friends : [...s.friends, id],
      friendRequests: s.friendRequests.filter((x) => x !== id),
    }));
  },
  declineFriend(id: string) {
    patch('friendRequests', (l) => l.filter((x) => x !== id));
  },
  /** Sends a request. If they already asked you, this accepts it instead. */
  requestFriend(id: string) {
    if (state.friendRequests.includes(id)) return actions.acceptFriend(id);
    patch('sentRequests', (l) => (l.includes(id) ? l : [...l, id]));
  },
  cancelRequest(id: string) {
    patch('sentRequests', (l) => l.filter((x) => x !== id));
  },
  removeFriend(id: string) {
    patch('friends', (l) => l.filter((x) => x !== id));
  },
  toggleCommunity(id: string) {
    patch('communities', (l) => replaceById(l, id, (c) => ({ ...c, joined: !c.joined })));
  },

  // Campus
  toggleGoing(id: string) {
    patch('events', (l) => replaceById(l, id, (e) => ({ ...e, going: !e.going })));
  },
  toggleSpace(id: string) {
    patch('spaces', (l) => replaceById(l, id, (e) => ({ ...e, saved: !e.saved })));
  },
  toggleSociety(id: string) {
    patch('societies', (l) => replaceById(l, id, (e) => ({ ...e, joined: !e.joined })));
  },

  // Flatmates
  saveFlatmateProfile(p: Omit<MyFlatmateProfile, 'updatedAt'>) {
    setState((s) => ({ ...s, myFlatmate: { ...p, updatedAt: new Date().toISOString() } }));
  },
  removeFlatmateProfile() {
    setState((s) => ({ ...s, myFlatmate: undefined }));
  },
  // Money
  setMoneyLine(line: MoneyLine) {
    patch('money', (m) => ({ ...m, lines: m.lines.some((l) => l.id === line.id) ? m.lines.map((l) => (l.id === line.id ? line : l)) : [...m.lines, line] }));
  },
  removeMoneyLine(id: string) {
    patch('money', (m) => ({ ...m, lines: m.lines.filter((l) => l.id !== id) }));
  },
  setSaving(saveMonthly: number) {
    patch('money', (m) => ({ ...m, saveMonthly }));
  },
  logSpend(x: Omit<Spend, 'id' | 'at'>) {
    patch('money', (m) => ({ ...m, spends: [{ ...x, id: uid('sp'), at: new Date().toISOString() }, ...m.spends] }));
  },
  removeSpend(id: string) {
    patch('money', (m) => ({ ...m, spends: m.spends.filter((x) => x.id !== id) }));
  },
  toggleSavedFlatmate(id: string) {
    patch('savedFlatmates', (l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  },
};

// Selectors shared across screens
export const moduleById = (s: AppState, id?: string): Module => s.modules.find((m) => m.id === id) || { id: 'mod_other', code: '—', name: 'General', color: '#5E6A8F' };

export const personById = (s: AppState, id: string): Person =>
  id === 'me'
    ? { id: 'me', name: s.profile.name || 'You', course: s.profile.course, year: s.profile.year, color: '#5B4FB3', friendIds: s.friends, photo: s.profile.photo?.uri }
    : s.people.find((p) => p.id === id) || { id, name: 'Student', course: '', year: '', color: '#9CA1B8' };

/** The photo to show for someone, or undefined for initials. Photos of people you reported are hidden for you. */
export const photoOf = (s: AppState, id: string): string | undefined => {
  if (id === 'me') return s.profile.photo?.uri;
  if (s.reports?.some((r) => r.personId === id)) return undefined;
  return s.people.find((p) => p.id === id)?.photo;
};

const DAY = 86_400_000;
/** Uploads pause for a day after 3 photos are turned down within 24 hours. */
export const photoPausedUntil = (s: AppState): number | undefined => {
  const recent = (s.photoStrikes || []).filter((t) => Date.now() - t < DAY);
  return recent.length >= 3 ? Math.max(...recent) + DAY : undefined;
};

export type Relationship = 'me' | 'friends' | 'incoming' | 'sent' | 'none';
export const relationship = (s: AppState, id: string): Relationship =>
  id === 'me' ? 'me' : s.friends.includes(id) ? 'friends' : s.friendRequests.includes(id) ? 'incoming' : s.sentRequests.includes(id) ? 'sent' : 'none';

/** Your friends who are also friends with this person. Shown instead of any follower or friend count. */
export const mutualFriends = (s: AppState, id: string): Person[] => {
  const theirs = new Set(personById(s, id).friendIds || []);
  return s.people.filter((p) => p.id !== id && s.friends.includes(p.id) && theirs.has(p.id));
};

/** "Friends with Jay", "Friends with Jay and Mia", "Friends with Jay, Mia and 2 others". */
export const mutualLabel = (people: Person[]) => {
  const n = people.map((p) => p.name.split(' ')[0]);
  if (!n.length) return '';
  if (n.length === 1) return `Friends with ${n[0]}`;
  if (n.length === 2) return `Friends with ${n[0]} and ${n[1]}`;
  const rest = n.length - 2;
  return `Friends with ${n[0]}, ${n[1]} and ${rest} other${rest > 1 ? 's' : ''}`;
};

export function sessionsOn(s: AppState, date: Date): ClassSession[] {
  const wd = (date.getDay() + 6) % 7;
  return s.sessions.filter((x) => (x.day !== undefined ? x.day === wd : x.date ? isSameDay(new Date(x.date), date) : false)).sort((a, b) => a.start.localeCompare(b.start));
}

export const assignmentProgress = (a: Assignment) => (a.milestones.length ? a.milestones.filter((m) => m.done).length / a.milestones.length : 0);

export const dueCards = (d: Deck) => d.cards.filter((c) => new Date(c.due) <= new Date()).length;

export const examReadiness = (e: Exam) => {
  const conf = e.topics.length ? e.topics.reduce((a, t) => a + t.confidence, 0) / (e.topics.length * 3) : 0;
  const done = e.plan.length ? e.plan.filter((t) => t.done).length / e.plan.length : 0;
  return Math.round((conf * 0.6 + done * 0.4) * 100);
};
