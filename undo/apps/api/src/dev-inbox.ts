import type { FastifyInstance } from 'fastify';
import type { DevInboxDto } from '@undo/shared';
import type { AppDeps } from './context';
import { notFound } from './errors';
import { ConsoleMailer } from './mail';
import { authOf, type Guards } from './auth/guards';

/**
 * Development only. When email is not connected (MAIL_TRANSPORT=console), signed-in members can
 * read the emails that would have been sent to their own address, so a test copy can be used
 * from a phone without access to the server log. Production refuses console mail, so this route
 * never answers there.
 */
export function registerDevInbox(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  app.get('/v1/dev/inbox', { preHandler: guards.auth }, async (req): Promise<DevInboxDto> => {
    const mailer = deps.mailer;
    if (deps.config.env === 'production' || !(mailer instanceof ConsoleMailer)) throw notFound();
    const auth = authOf(req);
    return {
      messages: mailer.inbox(auth.email).map((m) => ({ subject: m.subject, text: m.text, sentAt: m.sentAt.toISOString() })),
    };
  });
}
