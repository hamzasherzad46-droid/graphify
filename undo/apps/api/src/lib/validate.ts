import type { z } from 'zod';

/** Parses input with a Zod schema. ZodErrors are turned into 400 responses by the error handler. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  return schema.parse(value ?? {});
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** Matches URLs and bare domains so messages containing links can be flagged to the recipient. */
const LINK = /(https?:\/\/|www\.)|\b[a-z0-9-]+\.(com|net|org|io|co|uk|me|app|ly|gg|link|xyz|info|biz)\b/i;
export function containsLink(text: string): boolean {
  return LINK.test(text);
}
