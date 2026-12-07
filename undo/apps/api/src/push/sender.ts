/** One HTTP request to a browser's push service, already encrypted and signed. */
export interface PushRequest {
  endpoint: string;
  headers: Record<string, string>;
  body: Buffer;
}

export interface PushSender {
  /** Returns the push service's HTTP status, or 0 when it couldn't be reached. */
  send(request: PushRequest): Promise<number>;
}

export class HttpPushSender implements PushSender {
  constructor(private readonly timeoutMs = 10_000) {}

  async send(request: PushRequest): Promise<number> {
    try {
      const res = await fetch(request.endpoint, {
        method: 'POST',
        headers: request.headers,
        body: new Uint8Array(request.body),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      await res.arrayBuffer().catch(() => undefined);
      return res.status;
    } catch {
      return 0;
    }
  }
}

/** Records requests instead of sending them (tests). Answers with `status`, 201 by default. */
export class MemoryPushSender implements PushSender {
  readonly sent: PushRequest[] = [];
  status: number | ((request: PushRequest) => number) = 201;

  async send(request: PushRequest): Promise<number> {
    this.sent.push(request);
    return typeof this.status === 'function' ? this.status(request) : this.status;
  }
}
