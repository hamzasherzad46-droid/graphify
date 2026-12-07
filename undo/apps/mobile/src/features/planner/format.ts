import { Platform } from 'react-native';
import type { PlanDto, PlanIdeaDto } from '@undo/shared';
import { API_URL } from '../../lib/config';

/** "Sat 13 Dec, 19:30", in the phone's own time zone. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${formatTime(d)}`;
}

export function formatTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const isPast = (idea: PlanIdeaDto, now = Date.now()) => new Date(idea.startsAt).getTime() <= now;

export function chosenIdea(plan: PlanDto): PlanIdeaDto | null {
  return plan.ideas.find((i) => i.id === plan.chosenIdeaId) ?? null;
}

/** The next three weeks, starting today (local midnight of each day). */
export function upcomingDays(count = 21, now = new Date()): Date[] {
  return Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
}

export function dayLabel(day: Date, now = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((day.getTime() - today) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Half-hour slots from 07:00 to 23:30 as minutes after midnight. */
export const TIME_SLOTS = Array.from({ length: 34 }, (_, i) => 7 * 60 + i * 30);

export function atSlot(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
}

/** A slot can be picked if it's at least 30 minutes away. */
export const slotOpen = (day: Date, minutes: number, now = Date.now()) => atSlot(day, minutes).getTime() > now + 30 * 60_000;

/**
 * A search for the place in the phone's maps app (Apple Maps on iPhone, Google Maps elsewhere).
 * It only searches the text the two of you wrote: nothing is checked or booked.
 */
export function mapsUrl(place: string): string {
  const q = encodeURIComponent(place);
  return Platform.OS === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

/** The calendar link is signed over the plan, person and expiry, so it can use the host the app reaches the API on. */
export function calendarLink(url: string): string {
  const i = url.indexOf('/v1/plans/');
  return i >= 0 ? `${API_URL}${url.slice(i)}` : url;
}

/** What gets sent to a friend for safety: who, what, where and when. */
export function shareText(plan: PlanDto, idea: PlanIdeaDto): string {
  const who = plan.other.displayName ?? 'someone';
  return [
    `I’m meeting ${who} from UNDO.`,
    `What: ${idea.title}`,
    `When: ${formatWhen(idea.startsAt)}`,
    ...(idea.place ? [`Where: ${idea.place}`] : []),
    'I’ll check in with you after.',
  ].join('\n');
}

export function voteSummary(plan: PlanDto, idea: PlanIdeaDto): string {
  const name = plan.other.displayName ?? 'They';
  const mine = idea.myVote ? `You: ${idea.myVote === 'yes' ? 'Yes' : 'No'}` : 'You haven’t voted';
  const theirs = idea.theirVote ? `${name}: ${idea.theirVote === 'yes' ? 'Yes' : 'No'}` : `${name} hasn’t voted`;
  return `${mine} · ${theirs}`;
}
