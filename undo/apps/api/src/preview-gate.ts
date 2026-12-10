import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppDeps } from './context';
import { HttpError } from './errors';

const COOKIE = 'undo_preview';
const THIRTY_DAYS = 30 * 24 * 60 * 60;

/**
 * Public files a browser fetches on its own, often without the cookie: the Home Screen manifest and
 * icons, the notification icons and the service worker. They hold nothing private. Also Stripe's
 * payment notifications.
 */
const OPEN_PATHS = new Set([
  '/health',
  '/_preview',
  '/manifest.webmanifest',
  '/sw.js',
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/badge-96.png',
  // Payment notifications from Stripe, which can't know the password. Each one is signature-checked.
  '/v1/webhooks/stripe',
]);

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time comparison of two strings of any length. */
function sameText(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/** Only same-site paths, so the form can never send someone to another website. */
function safeNext(value: string | null | undefined): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function page(next: string, error: string | null): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>UNDO test copy</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #F6F3EE; color: #121216; }
  @media (prefers-color-scheme: dark) { body { background: #121216; color: #F6F3EE; } input { background: #1d1d22; color: #F6F3EE; } }
  main { width: 100%; max-width: 360px; padding: 24px; }
  h1 { font-size: 40px; letter-spacing: -0.03em; margin: 0 0 4px; }
  p { line-height: 1.5; margin: 0 0 20px; opacity: 0.75; }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input { width: 100%; box-sizing: border-box; font-size: 17px; padding: 14px; border-radius: 12px; border: 1px solid #8884; }
  button { width: 100%; margin-top: 16px; font-size: 17px; font-weight: 600; padding: 15px; border: 0; border-radius: 999px;
           background: #3A3DFF; color: #fff; }
  .error { color: #d6361c; font-weight: 600; }
</style>
</head>
<body>
<main>
  <h1>UNDO</h1>
  <p>This is a private test copy. Enter its password to continue.</p>
  ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
  <form method="post" action="/_preview">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
    <button type="submit">Continue</button>
  </form>
</main>
</body>
</html>`;
}

/**
 * A password in front of the whole service (web app, API and realtime) for a private test copy
 * on a public address. Once entered, a cookie keeps the browser in for 30 days. Changing the
 * password signs every browser out of the copy.
 */
export function registerPreviewGate(app: FastifyInstance, deps: AppDeps): void {
  const password = deps.config.previewPassword;
  if (!password) return;
  const token = createHmac('sha256', deps.config.appSecret).update(`preview:${password}`).digest('base64url');
  const hasAccess = (req: FastifyRequest) => {
    const value = readCookie(req.headers.cookie, COOKIE);
    return value !== null && sameText(value, token);
  };
  const showPage = (reply: FastifyReply, status: number, next: string, error: string | null) =>
    reply.code(status).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(page(next, error));

  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-robots-tag', 'noindex, nofollow');
    const path = req.url.split('?')[0]!;
    // A trusted contact's safety page: they have no password, and the link itself is the key.
    if (OPEN_PATHS.has(path) || path.startsWith('/safe/') || hasAccess(req)) return;
    if (path.startsWith('/v1/')) {
      return reply.code(403).send({
        error: { code: 'preview_locked', message: 'This test copy needs its password. Reload the page to enter it.' },
      });
    }
    return showPage(reply, 403, safeNext(req.url), null);
  });

  app.register(async (scope) => {
    scope.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string', bodyLimit: 4096 },
      (_req, body, done) => done(null, new URLSearchParams(body as string)),
    );

    scope.get('/_preview', async (req, reply) =>
      hasAccess(req) ? reply.redirect('/', 303) : showPage(reply, 200, '/', null),
    );

    scope.post('/_preview', async (req, reply) => {
      const form = req.body instanceof URLSearchParams ? req.body : new URLSearchParams();
      const next = safeNext(form.get('next'));
      try {
        await deps.limiter.hit('preview-password', req.ip, 20, 900);
      } catch (err) {
        if (err instanceof HttpError && err.status === 429) {
          return showPage(reply, 429, next, 'Too many attempts. Wait 15 minutes and try again.');
        }
        throw err;
      }
      if (!sameText(form.get('password') ?? '', password)) {
        return showPage(reply, 403, next, 'That password is not right.');
      }
      const secure = req.protocol === 'https' ? '; Secure' : '';
      reply.header('set-cookie', `${COOKIE}=${token}; Path=/; Max-Age=${THIRTY_DAYS}; HttpOnly; SameSite=Lax${secure}`);
      return reply.redirect(next, 303);
    });
  });
}
