import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { OFFERED_PROMPTS, PHOTO_ISSUES } from '@undo/shared';
import {
  AiError,
  type AiResult,
  type CoachOutput,
  type CoachRequest,
  type DatingAi,
  type SparkDateOutput,
  type SparkDateRequest,
  type SparkQuestionOutput,
  type SparkQuestionRequest,
} from './model';
import { COACH_SYSTEM, coachUserText, SPARK_DATE_SYSTEM, SPARK_SYSTEM, sparkDateText, sparkQuestionText } from './prompts';

// The shapes Claude must answer in (structured outputs). Lengths and other rules the schema
// language can't express are checked by the routes afterwards.
const CoachSchema = z.object({
  summary: z.string(),
  photos: z.array(
    z.object({
      photo: z.number().int(),
      score: z.number().int(),
      strengths: z.string(),
      improvements: z.string(),
      issues: z.array(z.enum(PHOTO_ISSUES)),
    }),
  ),
  order: z.array(z.number().int()),
  orderReason: z.string(),
  variety: z.string(),
  bios: z.array(z.string()),
  prompts: z.array(
    z.object({
      promptId: z.enum(OFFERED_PROMPTS.map((p) => p.id) as [string, ...string[]]),
      answer: z.string(),
      tip: z.string(),
    }),
  ),
});

const SparkQuestionSchema = z.object({
  question: z.string(),
  optionA: z.string().nullable(),
  optionB: z.string().nullable(),
});

const SparkDateSchema = z.object({ title: z.string(), idea: z.string(), why: z.string() });

export interface ClaudeOptions {
  apiKey: string;
  coachModel: string;
  sparkModel: string;
  /** Tests only: a stand-in for Anthropic's API, and no retries. */
  baseURL?: string;
  maxRetries?: number;
}

/** Spark and Profile Coach on Claude, through Anthropic's official SDK. Only this server calls it. */
export class ClaudeDatingAi implements DatingAi {
  private readonly client: Anthropic;

  constructor(private readonly options: ClaudeOptions) {
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: options.maxRetries ?? 2,
      timeout: 120_000,
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    });
  }

  coachProfile(r: CoachRequest, signal?: AbortSignal): Promise<AiResult<CoachOutput>> {
    const text = coachUserText(r);
    const content: Anthropic.ContentBlockParam[] = [{ type: 'text', text: text.before }];
    r.photos.forEach((jpeg, i) => {
      content.push({ type: 'text', text: `Photo ${i + 1}` });
      content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } });
    });
    content.push({ type: 'text', text: text.after });
    return this.structured({
      model: this.options.coachModel,
      system: COACH_SYSTEM,
      content,
      schema: CoachSchema,
      maxTokens: 16_000,
      effort: 'medium',
      signal,
    });
  }

  sparkQuestion(r: SparkQuestionRequest, signal?: AbortSignal): Promise<AiResult<SparkQuestionOutput>> {
    return this.structured({
      model: this.options.sparkModel,
      system: SPARK_SYSTEM,
      content: [{ type: 'text', text: sparkQuestionText(r) }],
      schema: SparkQuestionSchema,
      maxTokens: 4_000,
      effort: 'low',
      signal,
    });
  }

  sparkDateIdea(r: SparkDateRequest, signal?: AbortSignal): Promise<AiResult<SparkDateOutput>> {
    return this.structured({
      model: this.options.sparkModel,
      system: SPARK_DATE_SYSTEM,
      content: [{ type: 'text', text: sparkDateText(r) }],
      schema: SparkDateSchema,
      maxTokens: 4_000,
      effort: 'low',
      signal,
    });
  }

  private async structured<S extends z.ZodType>(args: {
    model: string;
    system: string;
    content: Anthropic.ContentBlockParam[];
    schema: S;
    maxTokens: number;
    effort: 'low' | 'medium' | 'high';
    signal?: AbortSignal;
  }): Promise<AiResult<z.infer<S>>> {
    let message: Anthropic.Message;
    try {
      const stream = this.client.messages.stream(
        {
          model: args.model,
          max_tokens: args.maxTokens,
          system: args.system,
          messages: [{ role: 'user', content: args.content }],
          // Only the JSON schema: the answer is parsed below, after the stop reason is checked, so a
          // refusal or a cut-off answer is reported as such rather than as a parse error.
          output_config: { effort: args.effort, format: { type: 'json_schema', schema: zodOutputFormat(args.schema).schema } },
        },
        { signal: args.signal },
      );
      message = await stream.finalMessage();
    } catch (err) {
      if (err instanceof Anthropic.APIUserAbortError) throw err;
      if (err instanceof Anthropic.BadRequestError) throw new AiError('invalid', `Claude refused the request: ${err.message}`);
      if (err instanceof Anthropic.APIError) throw new AiError('unavailable', `Claude API error ${err.status ?? ''}: ${err.message}`);
      throw new AiError('unavailable', err instanceof Error ? err.message : String(err));
    }
    if (message.stop_reason === 'refusal') throw new AiError('refused', 'Claude declined to answer.');
    if (message.stop_reason !== 'end_turn') throw new AiError('invalid', `Claude stopped early (${message.stop_reason ?? 'unknown'}).`);
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new AiError('invalid', 'Claude’s answer was not valid JSON.');
    }
    const parsed = args.schema.safeParse(json);
    if (!parsed.success) throw new AiError('invalid', `Claude’s answer didn’t fit the schema: ${parsed.error.message}`);
    return {
      value: parsed.data,
      model: message.model,
      tokensIn:
        message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0),
      tokensOut: message.usage.output_tokens,
    };
  }
}
