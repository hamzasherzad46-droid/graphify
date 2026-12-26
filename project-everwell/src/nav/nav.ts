import { createNavigationContainerRef } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { PREVIEW } from '../config';
import type { Device } from '../content/guides';
import type { Area } from '../content/routines';
import type { Emergency } from '../rules/emergency';
import type { SignId } from '../rules/scam';
import type { GameId, When } from '../state/types';
import type { IconName } from '../ui/icons';
import { clearOldNotice } from '../state/live';
import { subscribed } from '../state/subscription';

export type Routes = {
  Setup: undefined;
  Today: undefined;
  Move: undefined;
  Reminders: undefined;
  Scams: undefined;
  Tech: undefined;

  Ask: undefined;
  Emergency: { which: Exclude<Emergency, null> | 'unwell' };

  Check: { area: Area };
  Ready: { routine: string };
  Session: { routine: string };
  Finish: { log: string };
  Sessions: undefined;
  Page: { id: string };
  Falls: undefined;
  HomeCheck: undefined;
  CheckUps: undefined;
  Steps: { id: 'getting-up' | 'cant-get-up' | 'safe-phrase' };
  Bones: undefined;
  Pain: undefined;
  Pacing: undefined;
  Diary: undefined;
  Week: undefined;

  Remember: (Partial<When> & { text?: string }) | undefined;
  Notes: undefined;
  NoteEdit: { id: string };
  People: undefined;
  PersonEdit: { id?: string };
  Games: undefined;
  Game: { id: GameId };

  ShowMe: undefined;
  Real: undefined;
  RealResult: { message: string; signs: SignId[]; aiHelped: boolean };
  ScamCheck: undefined;
  ScamResult: { yes: boolean };
  Report: undefined;
  Story: { id: string };
  Devices: undefined;
  Guides: { device: Device };
  Guide: { id: string };
  Lessons: undefined;
  Lesson: { id: string };

  Settings: undefined;
  TextSize: undefined;
  Voice: undefined;
  ContactEdit: undefined;
  Answers: undefined;
  Subscription: undefined;
  Backup: undefined;
  Privacy: undefined;
  About: undefined;
};

export type Tab = 'Today' | 'Move' | 'Reminders' | 'Scams' | 'Tech';
export const TABS: readonly { id: Tab; label: string; icon: IconName }[] = [
  { id: 'Today', label: 'Today', icon: 'today' },
  { id: 'Move', label: 'Exercise', icon: 'exercise' },
  { id: 'Reminders', label: 'Reminders', icon: 'reminders' },
  { id: 'Scams', label: 'Scams', icon: 'scams' },
  { id: 'Tech', label: 'Tech', icon: 'tech' },
];

export const nav = createNavigationContainerRef<Routes>();

/** Screens for doing one thing from start to finish. The tabs would only get in the way. */
export const WHOLE: ReadonlySet<string> = new Set<keyof Routes>([
  'Ask',
  'Emergency',
  'Check',
  'Ready',
  'Session',
  'Finish',
  'Steps',
  'Pacing',
  'Remember',
  'NoteEdit',
  'PersonEdit',
  'Game',
  'ShowMe',
  'Real',
  'RealResult',
  'ScamCheck',
  'ScamResult',
  'Guide',
  'Lesson',
]);

/** The tab underneath, and the screen on top of it. */
export const useRoute = (): { root: string; top: string } => {
  const [route, setRoute] = useState({ root: 'Today', top: 'Today' });
  useEffect(() => {
    const read = () => {
      const state = nav.isReady() ? nav.getRootState() : undefined;
      if (state) setRoute({ root: state.routes[0]!.name, top: state.routes[state.index]!.name });
    };
    read();
    return nav.addListener('state', () => {
      read();
      clearOldNotice();
    });
  }, []);
  return route;
};

/**
 * What the subscription pays for. Everything to do with safety stays open to everyone:
 * emergencies, the scam check, getting up after a fall, calling someone, and people's own notes.
 */
const PAID: ReadonlySet<keyof Routes> = new Set([
  'Ready',
  'Session',
  'Game',
  'ShowMe',
  'Lesson',
  'Guide',
  'Pacing',
]);

export const isLocked = (screen: keyof Routes): boolean => !PREVIEW && PAID.has(screen) && !subscribed();

type Args<T extends keyof Routes> = undefined extends Routes[T]
  ? [params?: Routes[T]]
  : [params: Routes[T]];

export const go = <T extends keyof Routes>(name: T, ...[params]: Args<T>): void => {
  if (!nav.isReady()) return;
  if (isLocked(name)) nav.navigate('Subscription');
  else (nav.navigate as (name: string, params?: object) => void)(name, params);
};

/** Opens a new copy on top, even when that screen is already open. */
export const push = <T extends keyof Routes>(name: T, ...[params]: Args<T>): void => {
  if (nav.isReady()) nav.dispatch({ type: 'PUSH', payload: { name, params } });
};

/** Swaps this screen for another, so Back skips it. */
export const swap = <T extends keyof Routes>(name: T, ...[params]: Args<T>): void => {
  if (nav.isReady()) nav.dispatch({ type: 'REPLACE', payload: { name, params } });
};

export const back = (): void => {
  if (nav.isReady() && nav.canGoBack()) nav.goBack();
};

export const openTab = (tab: Tab | 'Setup'): void => {
  if (nav.isReady()) nav.reset({ index: 0, routes: [{ name: tab }] });
};
