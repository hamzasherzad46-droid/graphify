import type { ComponentType } from 'react';
import { Ask, EmergencyScreen } from '../screens/ask';
import {
  Bones,
  CheckUps,
  Diary,
  Falls,
  HomeCheck,
  Pacing,
  PageScreen,
  Pain,
  StepsScreen,
} from '../screens/care';
import { ContactEdit } from '../screens/contact';
import { Games, GameScreen } from '../screens/games';
import { Devices, Guides, GuideScreen, Lessons, LessonScreen } from '../screens/learn';
import { NoteEdit, Notes, People, PersonEdit, Remember, RemindersTab } from '../screens/reminders';
import { Check, Finish, MoveTab, Ready, Session, Sessions, WeekScreen } from '../screens/move';
import {
  About,
  Answers,
  BackupScreen,
  PrivacyScreen,
  Settings,
  SubscriptionScreen,
  TextSizeScreen,
  VoiceScreen,
} from '../screens/settings';
import { Setup } from '../screens/setup';
import { Real, RealResult, Report, ScamCheck, ScamResult, ScamsTab, Story } from '../screens/scams';
import { ShowMe, TechTab } from '../screens/tech';
import { Today } from '../screens/today';
import type { Routes } from './nav';

/** Each screen is a plain component that takes its route's params as props. */
type ScreenFor<T extends keyof Routes> = ComponentType<
  NonNullable<Routes[T]> extends never ? Record<string, never> : NonNullable<Routes[T]>
>;

export const SCREENS: { [T in keyof Routes]: ScreenFor<T> } = {
  Setup,
  Today,
  Move: MoveTab,
  Reminders: RemindersTab,
  Scams: ScamsTab,
  Tech: TechTab,
  Ask,
  Emergency: EmergencyScreen,
  Check,
  Ready,
  Session,
  Finish,
  Sessions,
  Page: PageScreen,
  Falls,
  HomeCheck,
  CheckUps,
  Steps: StepsScreen,
  Bones,
  Pain,
  Pacing,
  Diary,
  Week: WeekScreen,
  Remember,
  Notes,
  NoteEdit,
  People,
  PersonEdit,
  Games,
  Game: GameScreen,
  ShowMe,
  Real,
  RealResult,
  ScamCheck,
  ScamResult,
  Report,
  Story,
  Devices,
  Guides,
  Guide: GuideScreen,
  Lessons,
  Lesson: LessonScreen,
  Settings,
  TextSize: TextSizeScreen,
  Voice: VoiceScreen,
  ContactEdit,
  Answers,
  Subscription: SubscriptionScreen,
  Backup: BackupScreen,
  Privacy: PrivacyScreen,
  About,
};
