import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { makeAsk } from './claude.ts';
import { handle, type Outside, type Turn } from './handler.ts';

const need = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const number = (name: string, otherwise: number): number => {
  const value = Number(Deno.env.get(name) ?? '');
  return Number.isFinite(value) && value > 0 ? value : otherwise;
};

/** Supabase supplies these. Newer projects have named keys, older ones a single one. */
const secretKey = (): string => {
  const named = Deno.env.get('SUPABASE_SECRET_KEYS');
  const key = named ? (JSON.parse(named) as Record<string, string>).default : undefined;
  return key ?? need('SUPABASE_SERVICE_ROLE_KEY');
};

const database = createClient(need('SUPABASE_URL'), secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const limits = {
  /** Questions for each person, each day. */
  p_daily: number('AI_DAILY_LIMIT', 20),
  /** Millionths of a dollar for each person, each month. */
  p_month_micros: Math.round(number('AI_MONTHLY_DOLLARS', 2.5) * 1_000_000),
  /** Millionths of a dollar for everyone together, each day. */
  p_everyone_micros: Math.round(number('AI_EVERYONE_DAILY_DOLLARS', 20) * 1_000_000),
};

const askClaude = makeAsk(
  new Anthropic({ apiKey: need('ANTHROPIC_API_KEY'), timeout: 25_000, maxRetries: 1 }),
  Deno.env.get('AI_MODEL') || undefined,
);

const outside: Outside = {
  whoIs: async (token) => {
    const { data, error } = await database.auth.getUser(token);
    if (error && (error.status ?? 500) >= 500) throw error;
    return data.user?.id ?? null;
  },
  takeTurn: async (person) => {
    const { data, error } = await database.rpc('take_turn', { p_person: person, ...limits });
    if (error) throw new Error(error.code);
    return data as Turn;
  },
  finishTurn: async (person, micros, answered) => {
    const { error } = await database.rpc('finish_turn', { p_person: person, p_micros: micros, p_answered: answered });
    if (error) throw new Error(error.code);
  },
  askClaude,
  note: (what) => console.error(what),
};

Deno.serve((request) => handle(request, outside));
