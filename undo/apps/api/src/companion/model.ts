/** One earlier message in the conversation, as plain text. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ReplyRequest {
  /** The persona, rules and memories (stable for a person, so it can be cached). */
  system: string;
  /** Extra instructions for this reply only (the crisis protocol in force). */
  extra: string | null;
  /** The conversation so far, oldest first, ending with the person's newest message. */
  history: ChatTurn[];
  signal?: AbortSignal;
}

export interface ReplyResult {
  text: string;
  /** The model declined to answer (its safety systems); the text is then not shown. */
  refused: boolean;
  model: string;
  tokensIn: number;
  tokensOut: number;
}

/**
 * The AI behind AI Best Friend. The real one calls the Claude API; tests use a scripted one.
 */
export interface CompanionModel {
  /** Writes a reply, passing each new piece of text to `onText` as it arrives. */
  reply(request: ReplyRequest, onText: (delta: string) => void): Promise<ReplyResult>;
  /**
   * A second check for crisis signals in the newest message (with a little context), for what a
   * word list misses. Errs on the side of yes.
   */
  checkCrisis(recent: ChatTurn[], signal?: AbortSignal): Promise<boolean>;
  /** Up to three new, durable facts worth remembering, given what's already remembered. */
  extractMemories(existing: string[], recent: ChatTurn[], signal?: AbortSignal): Promise<string[]>;
}
