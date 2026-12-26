import Anthropic, { APIError } from '@anthropic-ai/sdk';

export interface Asked {
  system: string;
  user: string;
  image: string | null;
  schema: Record<string, unknown>;
}

export type Reply = { micros: number } & (
  | { kind: 'answer'; data: unknown }
  /** Declined, cut short or not in the right shape. Asking again is unlikely to help. */
  | { kind: 'refusal' | 'unfinished' }
  /** Too many requests, or a problem at the other end. */
  | { kind: 'busy' }
);

export const MODEL = 'claude-opus-5-6';

/**
 * Millionths of a dollar for each token. If the first model declines, an older one that costs
 * more may answer, so these are the older one's prices. The total errs on the high side.
 */
const COST = { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 };

type Usage = Anthropic.Beta.Messages.BetaUsage;

export const costOf = (usage: Usage): number =>
  Math.ceil(
    usage.input_tokens * COST.input +
      usage.output_tokens * COST.output +
      (usage.cache_creation_input_tokens ?? 0) * COST.cacheWrite +
      (usage.cache_read_input_tokens ?? 0) * COST.cacheRead,
  );

export const makeAsk =
  (client: Anthropic, model = MODEL) =>
  async ({ system, user, image, schema }: Asked): Promise<Reply> => {
    let message: Anthropic.Beta.Messages.BetaMessage;
    try {
      message = await client.beta.messages.create({
        model,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [
          {
            role: 'user',
            content: [
              ...(image
                ? [
                    {
                      type: 'image' as const,
                      source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: image },
                    },
                  ]
                : []),
              { type: 'text', text: user },
            ],
          },
        ],
      });
    } catch (error) {
      if (!(error instanceof APIError)) throw error;
      // A request the AI service won't accept is our mistake. Anything else is worth trying later.
      const ours = error.status !== undefined && error.status < 500 && error.status !== 429 && error.status !== 408;
      return { kind: ours ? 'unfinished' : 'busy', micros: 0 };
    }

    const micros = costOf(message.usage);
    if (message.stop_reason === 'refusal') return { kind: 'refusal', micros };
    if (message.stop_reason !== 'end_turn') return { kind: 'unfinished', micros };
    const text = message.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    try {
      return { kind: 'answer', data: JSON.parse(text), micros };
    } catch {
      return { kind: 'unfinished', micros };
    }
  };
