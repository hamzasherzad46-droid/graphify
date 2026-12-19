/**
 * A lecture's notes as plain text, to share or keep: the summary, key points, terms, starred lines
 * and the transcript. Phones open the share sheet; a browser opens its own share sheet where it
 * has one (Safari on iPhone does), and otherwise saves a .txt file.
 */
import { Platform, Share } from 'react-native';
import type { Lecture } from '@/data/types';
import { fmtDate } from '@/lib/date';

export function notesText(l: Lecture, moduleName: string): string {
  const parts: string[] = [l.title, [moduleName, fmtDate(l.date)].filter(Boolean).join(' · ')];
  const sum = l.summary;
  const list = (title: string, items: string[]) => {
    const clean = items.map((x) => x.trim()).filter(Boolean);
    if (clean.length) parts.push(`${title}\n${clean.map((x) => `• ${x}`).join('\n')}`);
  };
  if (sum?.overview?.trim()) parts.push(`SUMMARY\n${sum.overview.trim()}`);
  if (sum) {
    list('KEY POINTS', sum.keyPoints || []);
    list('IMPORTANT', sum.important || []);
    const terms = (sum.terms || []).filter((t) => t.term?.trim());
    if (terms.length) parts.push(`KEY TERMS\n${terms.map((t) => `${t.term.trim()}: ${t.definition.trim()}`).join('\n')}`);
  }
  list('STARRED', l.highlights || []);
  if (l.transcript.trim()) parts.push(`TRANSCRIPT\n${l.transcript.trim()}`);
  parts.push('Made with UniCircle');
  return parts.join('\n\n');
}

const fileName = (title: string) => `${title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'lecture-notes'}.txt`;

/** Shares the notes. Returns how: 'shared', 'saved' (a file was downloaded) or 'cancelled'. */
export async function shareNotes(l: Lecture, moduleName: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const text = notesText(l, moduleName);
  if (Platform.OS !== 'web') {
    const r = await Share.share({ title: l.title, message: text });
    return r.action === Share.dismissedAction ? 'cancelled' : 'shared';
  }
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> }) : undefined;
  if (nav?.share) {
    try {
      await nav.share({ title: l.title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
      // Some browsers refuse very long text: save a file instead.
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(l.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
