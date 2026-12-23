import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthProvider';
import { dayOf, toIso, type LogEntry, type Money, type MoneyItem } from './calculator';

interface Row {
  settings: {
    balance_pence: number | null; balance_on: string | null; balance_at: string | null;
    food_weekly_pence: number; cushion_pence: number; term_starts_on: string | null;
  } | null;
  items: {
    id: string; direction: MoneyItem['direction']; name: string; amount_pence: number;
    due_on: string; repeats: MoneyItem['repeats']; ends_on: string | null;
  }[];
  log: { id: string; kind: LogEntry['kind']; amount_pence: number; spent_on: string }[];
  confirmations: { item_id: string; due_on: string; in_balance: boolean }[];
}

const moneyKey = (userId: string | undefined) => ['money', userId] as const;

export function fromRows({ settings: s, items, log, confirmations }: Row): Money {
  return {
    balance: s && s.balance_pence !== null && s.balance_on !== null
      ? { amount: s.balance_pence, on: s.balance_on, typedAt: s.balance_at } : null,
    foodWeekly: s?.food_weekly_pence ?? 0,
    cushion: s?.cushion_pence ?? 0,
    termStartsOn: s?.term_starts_on ?? null,
    items: items.map((i) => ({
      id: i.id, direction: i.direction, name: i.name, amount: i.amount_pence,
      dueOn: i.due_on, repeats: i.repeats, endsOn: i.ends_on,
    })),
    log: log.map((l) => ({ id: l.id, kind: l.kind, amount: l.amount_pence, spentOn: l.spent_on })),
    confirmed: Object.fromEntries(confirmations.map((c) => [`${c.item_id}@${c.due_on}`, c.in_balance])),
  };
}

async function fetchMoney(userId: string): Promise<Money> {
  const recent = toIso(dayOf(new Date()) - 8); // this week's food shops, last weekend's questions
  const [settings, items, log, confirmations] = await Promise.all([
    supabase
      .from('money_settings')
      .select('balance_pence, balance_on, balance_at, food_weekly_pence, cushion_pence, term_starts_on')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase.from('money_items').select('id, direction, name, amount_pence, due_on, repeats, ends_on').eq('user_id', userId),
    supabase.from('money_log').select('id, kind, amount_pence, spent_on').eq('user_id', userId).gte('spent_on', recent).order('created_at'),
    supabase.from('money_confirmations').select('item_id, due_on, in_balance').eq('user_id', userId).gte('due_on', recent),
  ]);
  for (const r of [settings, items, log, confirmations]) if (r.error) throw r.error;
  return fromRows({
    settings: settings.data, items: items.data ?? [], log: log.data ?? [], confirmations: confirmations.data ?? [],
  } as Row);
}

export function useMoney() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({ queryKey: moneyKey(userId), queryFn: () => fetchMoney(userId as string), enabled: !!userId });
}

/** Today's day number. Moves on by itself if the app is left open past midnight. */
export function useToday(): number {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    const check = () => setToday(dayOf(new Date()));
    const timer = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  return today;
}

/** One change to save. Each function below makes one; useSaveMoney() sends them. */
export type Change = (userId: string) => PromiseLike<{ error: unknown }>;

/** `amount` is what the bank says now. Anything logged today is already in that, so it's added back. */
export const setBalance = (amount: number, today: number, loggedToday: number): Change => (user_id) =>
  supabase.from('money_settings').upsert({
    user_id, balance_pence: amount + loggedToday, balance_on: toIso(today), balance_at: new Date().toISOString(),
  });

export const setKeptBack = (k: Pick<Money, 'foodWeekly' | 'cushion' | 'termStartsOn'>): Change => (user_id) =>
  supabase.from('money_settings').upsert({
    user_id, food_weekly_pence: k.foodWeekly, cushion_pence: k.cushion, term_starts_on: k.termStartsOn,
  });

export const saveItem = (item: Omit<MoneyItem, 'id'>, id?: string): Change => (user_id) => {
  const row = {
    user_id, direction: item.direction, name: item.name, amount_pence: item.amount,
    due_on: item.dueOn, repeats: item.repeats, ends_on: item.endsOn,
  };
  return id
    ? supabase.from('money_items').update(row).eq('id', id)
    : supabase.from('money_items').insert(row);
};

export const deleteItem = (id: string): Change => () => supabase.from('money_items').delete().eq('id', id);

export const logSpend = (kind: LogEntry['kind'], amount: number, today: number): Change => (user_id) =>
  supabase.from('money_log').insert({ user_id, kind, amount_pence: amount, spent_on: toIso(today) });

export const removeLog = (id: string): Change => () => supabase.from('money_log').delete().eq('id', id);

export const confirmItem = (itemId: string, day: number, inBalance: boolean): Change => (user_id) =>
  supabase.from('money_confirmations').upsert({ user_id, item_id: itemId, due_on: toIso(day), in_balance: inBalance });

/** Saves changes in order, stopping at the first failure. */
export function useSaveMoney() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const userId = session?.user.id;
  return useMutation({
    mutationFn: async (changes: Change[]) => {
      if (!userId) throw new Error('Not signed in');
      for (const change of changes) {
        const { error } = await change(userId);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: moneyKey(userId) }),
    // Reload here too (an earlier change may have saved), but don't make the error message wait for it.
    onError: () => { void qc.invalidateQueries({ queryKey: moneyKey(userId) }); },
  });
}

export const SAVE_FAILED = 'Couldn’t save. Check your connection and try again.';
