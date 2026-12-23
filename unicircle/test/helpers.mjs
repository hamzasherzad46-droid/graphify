/** Short ways to write made-up money for the tests. */
import assert from 'node:assert/strict';
import * as S from '../src/lib/safe-spend.ts';

process.env.TZ = 'Europe/London';
export const at = (ymd, h = 9, min = 0) => new Date(`${ymd}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`);
export const iso = (ymd, h = 8, min = 0) => at(ymd, h, min).toISOString();
export const money = (x = {}) => ({ lines: [], saveMonthly: 0, spends: [], ...x });
export const flow = (id, kind, amount, date, every = 'once', extra = {}) => ({ id, kind, label: id, amount, date, every, ...extra });
export const check = (amount, ymd, h = 8, extra = {}) => ({ id: 'c', amount, at: iso(ymd, h), ...extra });
export const spend = (amount, ymd, h, category = 'Other') => ({ id: `s${Math.random()}`, amount, category, at: iso(ymd, h) });
export const near = (a, b, msg, by = 0.011) => assert.ok(Math.abs(a - b) <= by, `${msg ?? ''} expected ${b}, got ${a}`);
export const day = S.dayNoOf;
