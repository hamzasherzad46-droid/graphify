import { addDays, longDate } from '../lib/dates';
import type { PainEntry, PainFeeling } from '../state/types';

export const FEELINGS: readonly { id: PainFeeling; name: string }[] = [
  { id: 'none', name: 'No pain' },
  { id: 'mild', name: 'Mild' },
  { id: 'moderate', name: 'Moderate' },
  { id: 'severe', name: 'Severe' },
];

const WINDOW = 28;

const recent = (entries: PainEntry[], now: Date) =>
  entries.filter((entry) => new Date(entry.at) > addDays(now, -WINDOW));

/** Counts, and nothing more. It never explains a pattern or suggests a treatment. */
export const countPain = (entries: PainEntry[], now: Date): [string, number][] =>
  FEELINGS.map(({ id, name }) => [name, recent(entries, now).filter((e) => e.feeling === id).length]);

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One printed page for a GP: the counts, then the newest entries that fit. */
export const diaryPage = (entries: PainEntry[], name: string, now: Date): string => {
  const all = recent(entries, now).reverse();
  const fits = all.slice(0, 24);
  const rows = fits
    .map(
      (entry) =>
        `<tr><td>${longDate(entry.at, now)}</td><td>${FEELINGS.find((f) => f.id === entry.feeling)!.name}</td><td>${escape(entry.note.slice(0, 140))}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>Pain diary</title><style>
@page{size:A4;margin:16mm}body{font:12pt/1.4 Georgia,serif;color:#23271f}h1{font-size:20pt;margin:0 0 4pt}
table{width:100%;border-collapse:collapse;margin-top:12pt}td,th{text-align:left;vertical-align:top;padding:4pt 8pt 4pt 0;border-top:1px solid #d8ccb4}
td:first-child{white-space:nowrap}</style></head><body>
<h1>Pain diary${name ? ` for ${escape(name)}` : ''}</h1>
<p>${longDate(addDays(now, -WINDOW + 1), now)} to ${longDate(now, now)}. Written by the person themselves in the Everwell app. Counts only.</p>
<p>${countPain(entries, now)
    .map(([label, n]) => `${label}: <strong>${n}</strong>`)
    .join(' &nbsp; ')}</p>
<table><tr><th>Day</th><th>Pain</th><th>In their words</th></tr>${rows}</table>
${all.length > fits.length ? `<p>The newest ${fits.length} of ${all.length} entries.</p>` : ''}
</body></html>`;
};
