/**
 * App state: one connected store for timetable, study, social and campus data,
 * persisted on-device with AsyncStorage.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState, Assignment, ClassSession, Deck, Exam, FocusSession, FocusTimer, HomeNation, Lecture, MockExam, Module, Money, MoneyFlow, MyFlatmateProfile, Person, Profile, ProfilePhoto, Quiz, Reminder, ReportReason, SaveEntry, SavedCampus, Spend, StudyPrefs, TermBreak } from '@/data/types';
import { buildSeed } from '@/data/seed';
import { uid } from '@/lib/id';
import { addDays, isSameDay, startOfDay } from '@/lib/date';
import { moduleColors } from '@/lib/theme';
import { calendarKey } from '@/lib/ics';
import { classesOn } from '@/lib/classes';
import { nextRepeat } from '@/lib/repeat';
import { dayNo, dayNoOf, freezePast, makeCheck, markLanded } from '@/lib/safe-spend';

const KEY = 'unicircle:v1';
const DATA_VERSION = 2;

let state: AppState = { ...buildSeed(true), dataVersion: DATA_VERSION };
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

/** Saves at once rather than a moment later: for changes that must survive the app closing
 *  straight away, such as which account this phone is signed in to. */
export function saveNow() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  return AsyncStorage.setItem(KEY, JSON.stringify(state)).catch((e) => console.warn('[store] save failed', e));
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
      const saved = JSON.parse(raw) as AppState & { posts?: unknown; communities?: unknown; events?: unknown; spaces?: unknown; societies?: unknown; info?: unknown };
      // Features that were removed: drop their saved data.
      delete saved.posts;
      delete saved.communities;
      delete saved.events;
      delete saved.spaces;
      delete saved.societies;
      delete saved.info;
      state = { ...seed, ...saved };
      // Version 2: friends, messages and flatmate listings are real accounts now, so the demo ones go.
      // Reminders ticked off more than a fortnight ago are only clutter.
      state.reminders = (state.reminders || []).filter((r) => !r.done || !r.doneAt || Date.now() - new Date(r.doneAt).getTime() < 14 * 86_400_000);
      if ((saved.dataVersion ?? 1) < DATA_VERSION) {
        state = { ...state, people: [], friends: [], friendRequests: [], sentRequests: [], threads: [], flatmates: [], savedFlatmates: [], reports: [], dataVersion: DATA_VERSION };
      }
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
/** Runs `l` after every change to the app's data. Returns a function that stops it. */
export const subscribeStore = subscribe;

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

/** How the store reaches the server. Set by src/lib/social.ts; every hook is optional so the app works offline. */
export interface NetHooks {
  send(threadId: string, text: string, clientId: string): void;
  read(personId: string): void;
  friends(action: 'request' | 'accept' | 'decline' | 'cancel' | 'remove', id: string): void;
  profile(p: Profile): void;
  flatmate(p: MyFlatmateProfile | null): void;
}
let net: Partial<NetHooks> = {};
export function registerNet(hooks: NetHooks) {
  net = hooks;
}

/** A local calendar day as YYYY-MM-DD. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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

/** Ids used by the made-up semester (they're fixed, so they can be found and taken out again). */
export function sampleIds(): Set<string> {
  const x = buildSeed(true);
  const all = [...x.modules, ...x.sessions, ...x.assignments, ...x.lectures, ...x.decks, ...x.quizzes, ...x.exams, ...x.reminders, ...x.money.lines, ...x.money.spends, ...(x.money.saves ?? []), ...(x.money.flows ?? []), ...(x.money.checks ?? [])];
  return new Set(all.map((i) => i.id));
}

/** True while any of the made-up semester is still in the app. */
export function hasSample(s: AppState): boolean {
  const ids = sampleIds();
  return [...s.modules, ...s.sessions, ...s.lectures, ...s.exams, ...s.assignments, ...s.money.spends, ...(s.money.flows ?? [])].some((i) => ids.has(i.id));
}

export const actions = {
  completeOnboarding(profile: Omit<Profile, 'onboarded'>, sample: boolean) {
    const seed = buildSeed(sample);
    setState((s) => ({ ...seed, dataVersion: DATA_VERSION, appearance: s.appearance, profile: { ...profile, onboarded: true } }));
  },
  updateProfile(p: Partial<Profile>) {
    patch('profile', (x) => ({ ...x, ...p }));
    net.profile?.(state.profile);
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
  setAiConsent(aiConsent: boolean) {
    setState((s) => ({ ...s, aiConsent }));
  },
  setAppearance(appearance: 'system' | 'light' | 'dark') {
    setState((s) => ({ ...s, appearance }));
  },
  reset() {
    setState((s) => ({ ...buildSeed(true), dataVersion: DATA_VERSION, appearance: s.appearance }));
  },
  /** Takes out the made-up semester, keeping everything the student added themselves. */
  clearSample() {
    const x = buildSeed(true);
    const ids = sampleIds();
    const keep = <T extends { id: string }>(list: T[] = []) => list.filter((i) => !ids.has(i.id));
    setState((s) => {
      const sessions = keep(s.sessions);
      const lectures = keep(s.lectures);
      const assignments = keep(s.assignments);
      const decks = keep(s.decks);
      const quizzes = keep(s.quizzes);
      const exams = keep(s.exams);
      // A sample module stays if the student has put something of their own in it.
      const used = new Set([...sessions, ...lectures, ...assignments, ...decks, ...quizzes, ...exams].map((i) => i.moduleId));
      const modules = s.modules.filter((m) => !ids.has(m.id) || used.has(m.id));
      const g = s.money.goal;
      const sampleGoal = !!g && !!x.money.goal && g.name === x.money.goal.name && g.amount === x.money.goal.amount;
      return {
        ...s,
        modules,
        sessions,
        lectures,
        assignments,
        decks,
        quizzes,
        exams,
        reminders: keep(s.reminders),
        money: {
          ...s.money,
          lines: keep(s.money.lines),
          spends: keep(s.money.spends),
          saves: keep(s.money.saves),
          flows: keep(s.money.flows),
          checks: keep(s.money.checks),
          foodWeekly: keep(s.money.checks).length ? s.money.foodWeekly : undefined,
          goal: sampleGoal ? undefined : g,
        },
        studyStreak: 0,
        lastStudyDay: undefined,
        ticks: undefined,
      };
    });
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
    setState((s) => {
      const gone = s.sessions.find((x) => x.id === id);
      const hidden = gone?.source === 'calendar' ? [...new Set([...(s.calendarHidden || []), calendarKey(gone)])].slice(-500) : s.calendarHidden;
      return { ...s, sessions: s.sessions.filter((x) => x.id !== id), calendarHidden: hidden };
    });
  },
  /** Put back a class that was just deleted (Undo). */
  restoreSession(c: ClassSession) {
    setState((s) => ({
      ...s,
      sessions: s.sessions.some((x) => x.id === c.id) ? s.sessions : [...s.sessions, c],
      calendarHidden: c.source === 'calendar' ? (s.calendarHidden || []).filter((k) => k !== calendarKey(c)) : s.calendarHidden,
    }));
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
        reviewedAt: new Date().toISOString(),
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

  // Focus timer and mock exams
  setTimer(t: FocusTimer | undefined) {
    setState((s) => ({ ...s, timer: t }));
  },
  /** Logs a focus session (keeps the latest 500) and counts as studying today. */
  logFocus(f: FocusSession) {
    setState((s) => ({ ...s, focus: [f, ...(s.focus || []).filter((x) => x.id !== f.id)].slice(0, 500) }));
    if (f.minutes >= 1) touchStudy();
  },
  addMock(m: MockExam) {
    setState((s) => ({ ...s, mocks: [m, ...(s.mocks || [])] }));
  },
  updateMock(id: string, fn: (m: MockExam) => MockExam) {
    setState((s) => ({ ...s, mocks: replaceById(s.mocks || [], id, fn) }));
  },
  deleteMock(id: string) {
    setState((s) => ({ ...s, mocks: (s.mocks || []).filter((m) => m.id !== id) }));
  },
  /** A mock exam was handed in: counts as studying today. */
  studied() {
    touchStudy();
  },

  /** "How much is left?", as the student sees it: replaces our estimate. Leave out `min` to go back to it. */
  setWorkLeft(kind: 'coursework' | 'exam', id: string, min?: number) {
    const own = (list: { done: boolean }[]) => (min === undefined ? undefined : { min, at: new Date().toISOString(), done: list.length ? list.filter((x) => x.done).length / list.length : 0 });
    if (kind === 'exam') actions.updateExam(id, (e) => ({ ...e, workLeft: own(e.plan) }));
    else actions.updateAssignment(id, (a) => ({ ...a, workLeft: own(a.milestones) }));
  },
  setStudyPrefs(p: StudyPrefs) {
    setState((s) => ({ ...s, studyPrefs: { ...s.studyPrefs, ...p } }));
  },
  /** Weekly classes stop from one day to another (both included). Breaks that are long over are dropped. */
  addBreak(from: string, to: string): TermBreak {
    const b: TermBreak = { id: uid('brk'), from, to };
    const old = dayKey(addDays(new Date(), -120));
    setState((s) => ({ ...s, breaks: [...(s.breaks || []).filter((x) => x.to >= old && (x.to < from || x.from > to)), b].sort((x, y) => x.from.localeCompare(y.from)) }));
    return b;
  },
  removeBreak(id: string) {
    setState((s) => ({ ...s, breaks: (s.breaks || []).filter((b) => b.id !== id) }));
  },
  restoreBreaks(breaks: TermBreak[] | undefined) {
    setState((s) => ({ ...s, breaks }));
  },
  /** Not now: a suggestion on Today stays away for some days. */
  hush(key: string, days: number) {
    const today = dayKey(new Date());
    setState((s) => ({ ...s, hush: { ...Object.fromEntries(Object.entries(s.hush || {}).filter(([, until]) => until > today)), [key]: dayKey(addDays(new Date(), days)) } }));
  },

  // Reminders
  addReminder(text: string, due?: string, timed?: boolean, repeat?: Reminder['repeat']): string {
    const id = uid('rem');
    patch('reminders', (l) => [...(l || []), { id, text, due, timed: due ? timed : undefined, repeat: due ? repeat : undefined, done: false, createdAt: new Date().toISOString() }]);
    return id;
  },
  updateReminder(id: string, p: Partial<Pick<Reminder, 'text' | 'due' | 'timed' | 'repeat'>>) {
    patch('reminders', (l) => replaceById(l || [], id, (r) => ({ ...r, ...p, repeat: (p.due ?? r.due) ? ('repeat' in p ? p.repeat : r.repeat) : undefined })));
  },
  /** Ticks a reminder off (or back on). A repeating one moves to its next day or week instead. */
  toggleReminder(id: string) {
    patch('reminders', (l) =>
      replaceById(l || [], id, (r) =>
        r.repeat && r.due && !r.done
          ? { ...r, due: nextRepeat(r), doneAt: new Date().toISOString() }
          : { ...r, done: !r.done, doneAt: r.done ? undefined : new Date().toISOString() },
      ),
    );
  },
  /** Puts a reminder back exactly as it was (Undo after ticking off a repeating one). */
  putReminder(r: Reminder) {
    patch('reminders', (l) => replaceById(l || [], r.id, () => r));
  },
  removeReminder(id: string) {
    patch('reminders', (l) => (l || []).filter((r) => r.id !== id));
  },
  /** Put back a reminder that was just deleted (Undo). */
  restoreReminder(r: Reminder) {
    patch('reminders', (l) => ((l || []).some((x) => x.id === r.id) ? l : [...(l || []), r]));
  },

  /** Remembers that a priority was ticked off today, so Today keeps showing it as done until tomorrow. */
  tick(key: string, on: boolean) {
    setState((s) => {
      const day = dayKey(new Date());
      const keys = s.ticks?.day === day ? s.ticks.keys : [];
      const next = on ? (keys.includes(key) ? keys : [...keys, key]) : keys.filter((k) => k !== key);
      return { ...s, ticks: { day, keys: next } };
    });
  },

  // Assistant
  addAssistantMessage(role: 'user' | 'assistant', text: string, sources?: string[], quotes?: { title: string; quote: string }[]) {
    patch('assistant', (l) => [...l, { id: uid('msg'), role, text, at: new Date().toISOString(), sources, ...(quotes?.length ? { quotes } : {}) }]);
  },
  clearAssistant() {
    patch('assistant', () => []);
  },

  // Friends and messages. Each change shows straight away here, then goes to the server,
  // which confirms it and tells the other person's phone.
  sendMessage(threadId: string, text: string) {
    const clientId = uid('c');
    patch('threads', (l) =>
      replaceById(l, threadId, (t) => ({ ...t, messages: [...t.messages, { id: clientId, clientId, fromId: 'me', text, at: new Date().toISOString(), pending: true }] })),
    );
    net.send?.(threadId, text, clientId);
  },
  /** Try a message that didn't go through again. */
  retryMessage(threadId: string, clientId: string) {
    const msg = state.threads.find((t) => t.id === threadId)?.messages.find((m) => m.clientId === clientId);
    if (!msg) return;
    patch('threads', (l) =>
      replaceById(l, threadId, (t) => ({ ...t, messages: t.messages.map((m) => (m.clientId === clientId ? { ...m, pending: true, failed: false, error: undefined } : m)) })),
    );
    net.send?.(threadId, msg.text, clientId);
  },
  openThread(threadId: string) {
    patch('threads', (l) => replaceById(l, threadId, (t) => ({ ...t, unread: 0 })));
    const t = state.threads.find((x) => x.id === threadId);
    if (t?.participantIds.length === 1) net.read?.(t.participantIds[0]);
  },
  /** The conversation with someone, started if there isn't one yet. */
  threadWith(personId: string): string {
    const id = `dm_${personId}`;
    if (!state.threads.some((t) => t.id === id)) patch('threads', (l) => [{ id, participantIds: [personId], messages: [], unread: 0 }, ...l]);
    return id;
  },
  /** Friendships are mutual: both people have to agree. Accepting makes you friends with each other. */
  acceptFriend(id: string) {
    setState((s) => ({
      ...s,
      friends: s.friends.includes(id) ? s.friends : [...s.friends, id],
      friendRequests: s.friendRequests.filter((x) => x !== id),
    }));
    net.friends?.('accept', id);
  },
  declineFriend(id: string) {
    patch('friendRequests', (l) => l.filter((x) => x !== id));
    net.friends?.('decline', id);
  },
  /** Sends a request. If they already asked you, this accepts it instead. */
  requestFriend(id: string) {
    if (state.friendRequests.includes(id)) return actions.acceptFriend(id);
    patch('sentRequests', (l) => (l.includes(id) ? l : [...l, id]));
    net.friends?.('request', id);
  },
  cancelRequest(id: string) {
    patch('sentRequests', (l) => l.filter((x) => x !== id));
    net.friends?.('cancel', id);
  },
  removeFriend(id: string) {
    patch('friends', (l) => l.filter((x) => x !== id));
    net.friends?.('remove', id);
  },
  /** People the server told us about (search results, listings): remembered so their names show everywhere. */
  rememberPeople(people: Person[]) {
    if (!people.length) return;
    setState((s) => {
      const byId = new Map(s.people.map((p) => [p.id, p]));
      for (const p of people) byId.set(p.id, { ...byId.get(p.id), ...p });
      return { ...s, people: [...byId.values()] };
    });
  },

  // Campus
  setCampus(campus?: SavedCampus) {
    setState((s) => ({ ...s, campus }));
  },

  // Flatmates
  saveFlatmateProfile(p: Omit<MyFlatmateProfile, 'updatedAt'>) {
    setState((s) => ({ ...s, myFlatmate: { ...p, updatedAt: new Date().toISOString() } }));
    net.flatmate?.(state.myFlatmate ?? null);
  },
  removeFlatmateProfile() {
    setState((s) => ({ ...s, myFlatmate: undefined }));
    net.flatmate?.(null);
  },
  // Money
  /** Adds or changes money in or a bill. What an old bill has already taken stays taken. */
  saveFlow(f: Omit<MoneyFlow, 'id'> & { id?: string }): MoneyFlow {
    const flow: MoneyFlow = { ...f, id: f.id ?? uid('mf') };
    patch('money', (m) => ({ ...m, checks: freezePast(m, flow.id, new Date()), flows: (m.flows || []).some((x) => x.id === flow.id) ? replaceById(m.flows!, flow.id, () => flow) : [...(m.flows || []), flow] }));
    return flow;
  },
  removeFlow(id: string) {
    patch('money', (m) => ({ ...m, checks: freezePast(m, id, new Date()), flows: (m.flows || []).filter((x) => x.id !== id) }));
  },
  /** A balance read from the bank. `gone` are the dated bills and payments already in it. */
  recordBalance(amount: number, gone: string[] = [], food?: number) {
    const now = new Date();
    patch('money', (m) => ({
      ...m,
      checks: [makeCheck(m, now, amount, gone, uid('bc'), food), ...(m.checks || [])].slice(0, 60),
      // One-off money that has been and gone is only clutter.
      flows: (m.flows || []).filter((f) => f.every !== 'once' || dayNoOf(f.date) >= dayNo(now) - 45),
    }));
  },
  /** Money that was due has landed (or, with 0, isn't coming). */
  landed(key: string, amount: number) {
    patch('money', (m) => ({ ...m, checks: markLanded(m, key, amount) }));
  },
  setPlan(p: Partial<Pick<Money, 'foodWeekly' | 'keep' | 'overdraft' | 'useOverdraft' | 'lastUntil'>>) {
    patch('money', (m) => ({ ...m, ...p }));
  },
  /** Puts Money back as it was, for Undo. */
  restoreMoney(money: Money) {
    patch('money', () => money);
  },
  logSpend(x: Omit<Spend, 'id' | 'at'> & { at?: string }): Spend {
    const spend: Spend = { ...x, id: uid('sp'), at: x.at ?? new Date().toISOString() };
    patch('money', (m) => ({ ...m, spends: [spend, ...m.spends] }));
    return spend;
  },
  updateSpend(id: string, p: Partial<Omit<Spend, 'id'>>) {
    patch('money', (m) => ({ ...m, spends: replaceById(m.spends, id, (x) => ({ ...x, ...p })) }));
  },
  removeSpend(id: string) {
    patch('money', (m) => ({ ...m, spends: m.spends.filter((x) => x.id !== id) }));
  },
  restoreSpend(x: Spend) {
    patch('money', (m) => (m.spends.some((y) => y.id === x.id) ? m : { ...m, spends: [x, ...m.spends].sort((a, z) => z.at.localeCompare(a.at)) }));
  },
  /** Put money in the savings pot, or take it out with a negative amount. */
  addSaving(amount: number): SaveEntry {
    const e: SaveEntry = { id: uid('sv'), amount, at: new Date().toISOString() };
    patch('money', (m) => ({ ...m, saves: [e, ...(m.saves || [])] }));
    return e;
  },
  removeSaving(id: string) {
    patch('money', (m) => ({ ...m, saves: (m.saves || []).filter((x) => x.id !== id) }));
  },
  setGoal(goal?: { name: string; amount: number }) {
    patch('money', (m) => ({ ...m, goal }));
  },
  setHome(home: HomeNation) {
    patch('money', (m) => ({ ...m, home }));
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

/**
 * Whether you can message someone: friends can, anyone can contact a student with a flatmate listing,
 * and you can always reply to someone who messaged you first. The server applies the same rule.
 */
export const canMessage = (s: AppState, id: string): boolean =>
  !s.blocked?.includes(id) &&
  (s.friends.includes(id) || s.flatmates.some((l) => l.personId === id) || !!s.threads.find((t) => t.id === `dm_${id}`)?.messages.some((m) => m.fromId === id));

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

/** Classes on a day, in time order. Weekly ones stop during a break. */
export const sessionsOn = classesOn;

export const assignmentProgress = (a: Assignment) => (a.milestones.length ? a.milestones.filter((m) => m.done).length / a.milestones.length : 0);

export const dueCards = (d: Deck) => d.cards.filter((c) => new Date(c.due) <= new Date()).length;

export const examReadiness = (e: Exam) => {
  const conf = e.topics.length ? e.topics.reduce((a, t) => a + t.confidence, 0) / (e.topics.length * 3) : 0;
  const done = e.plan.length ? e.plan.filter((t) => t.done).length / e.plan.length : 0;
  return Math.round((conf * 0.6 + done * 0.4) * 100);
};
