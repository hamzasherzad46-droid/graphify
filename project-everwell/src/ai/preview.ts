import { type AiFailure, type AiRequest, buildPrompt, SCHEMAS } from '../../supabase/functions/_shared/contract';
import { AiError } from './failures';

/**
 * Only used by the private web preview, where the page itself can ask Claude.
 * On a phone `window.claude` does not exist and requests go to our own server.
 */
interface ClaudeHost {
  use(name: string, options?: unknown): unknown;
}

const host = (): ClaudeHost | undefined => (globalThis as { claude?: ClaudeHost }).claude;

export const hasPreviewAi = (): boolean => process.env.EXPO_PUBLIC_MODE === 'preview' && host() !== undefined;

const toBlob = (base64: string): Blob => {
  const bytes = atob(base64);
  const data = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
  return new Blob([data], { type: 'image/jpeg' });
};

export const askPreview = async (request: AiRequest): Promise<unknown> => {
  const { system, user, image } = buildPrompt(request);
  const input = `${system}\n\nReply with one JSON object only, matching this schema:\n${JSON.stringify(SCHEMAS[request.task])}\n\n${user}`;
  try {
    const sample = (await host()!.use('sample')) as {
      json(input: string, options: unknown): Promise<unknown>;
    } | null;
    // Null means this page can't ask Claude here, for instance when it's opened by someone else.
    if (!sample) throw new AiError('off');
    return await sample.json(input, {
      cache: false,
      ...(image ? { images: [toBlob(image)] } : {}),
    });
  } catch (error) {
    if (error instanceof AiError) throw error;
    const code = (error as { code?: string }).code ?? '';
    const why: AiFailure =
      code === 'rate_limited' ? 'busy' : /not_granted|not_declared|unavailable|unsupported/.test(code) ? 'off' : 'failed';
    throw new AiError(why);
  }
};
