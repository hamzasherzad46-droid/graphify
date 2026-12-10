import { promptQuestion, type ProfilePromptDto } from '@undo/shared';
import type { Queryable } from '../db';

/**
 * A SQL expression giving the prompt answers of the profile whose user id is `userIdSql`, in order,
 * as a JSON array of { promptId, answer } (empty when there are none).
 */
export function promptsJson(userIdSql: string): string {
  return `coalesce((
    select json_agg(json_build_object('promptId', pp.prompt_id, 'answer', pp.answer) order by pp.position)
      from profile_prompts pp where pp.user_id = ${userIdSql}
  ), '[]'::json)`;
}

/** Adds each question's wording, leaving out answers to prompts that are no longer offered. */
export function toPromptDtos(rows: ReadonlyArray<{ promptId: string; answer: string }>): ProfilePromptDto[] {
  return rows.flatMap((r) => {
    const question = promptQuestion(r.promptId);
    return question ? [{ promptId: r.promptId, question, answer: r.answer }] : [];
  });
}

/** Replaces someone's prompts with these, in this order. Run inside the transaction that saves the profile. */
export async function replacePrompts(
  db: Queryable,
  userId: string,
  prompts: ReadonlyArray<{ promptId: string; answer: string }>,
): Promise<void> {
  await db.query(`delete from profile_prompts where user_id = $1`, [userId]);
  if (!prompts.length) return;
  await db.query(
    `insert into profile_prompts (user_id, position, prompt_id, answer)
     select $1, t.ord - 1, t.prompt_id, t.answer
       from unnest($2::text[], $3::text[]) with ordinality as t(prompt_id, answer, ord)`,
    [userId, prompts.map((p) => p.promptId), prompts.map((p) => p.answer)],
  );
}
