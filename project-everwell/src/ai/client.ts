import {
  type AiRequest,
  readResult,
  type Results,
  type Task,
} from '../../supabase/functions/_shared/contract';
import { AiError } from './failures';
import { askPreview, hasPreviewAi } from './preview';
import { askServer } from './server';

export type Ai = <T extends Task>(
  request: Extract<AiRequest, { task: T }>,
) => Promise<Results[T]>;

/** Answers are checked here as well as on the server, so both routes behave the same. */
export const ai: Ai = async (request) => {
  const raw = hasPreviewAi() ? await askPreview(request) : await askServer(request);
  const result = readResult(request, raw);
  if (!result) throw new AiError('failed');
  return result as never;
};
