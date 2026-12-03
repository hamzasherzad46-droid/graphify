import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  ForgotPasswordInput,
  LoginInput,
  MINIMUM_AGE,
  RegisterInput,
  ResetPasswordInput,
  VerifyCodeInput,
  isAdult,
  type SessionDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { audit } from '../audit';
import { withTransaction, isUniqueViolation } from '../db';
import { HttpError, conflict, forbidden, tooManyRequests } from '../errors';
import { emails } from '../mail';
import { parse } from '../lib/validate';
import { hmac } from '../lib/crypto';
import { loadMe } from '../profiles/me';
import { consumeCode, issueCode } from './codes';
import { authOf, type Guards } from './guards';
import { burnPasswordCheck, hashPassword, verifyPassword } from './passwords';
import { createSession, revokeAllSessions, revokeSession } from './sessions';

export function emailIdentifierHash(secret: string, email: string): Buffer {
  return hmac(secret, `banned-email:${email.trim().toLowerCase()}`);
}

export function registerAuthRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, mailer, limiter, pubsub } = deps;

  async function sendMail(to: string, message: { subject: string; text: string }, req: FastifyRequest) {
    try {
      await mailer.send({ to, ...message });
    } catch (err) {
      // Mail failures must not break the request; users can ask for the code again.
      req.log.error({ err }, 'mail delivery failed');
    }
  }

  async function sessionResponse(userId: string, req: FastifyRequest): Promise<SessionDto> {
    const session = await createSession(pool, userId, req.headers['user-agent']);
    return {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      me: await loadMe(pool, config, userId),
    };
  }

  app.post('/v1/auth/register', async (req, reply) => {
    await limiter.hit('register', req.ip, 10, 3600);
    const input = parse(RegisterInput, req.body);
    if (!isAdult(input.dateOfBirth)) {
      // Nothing is stored about people under 18.
      throw forbidden('underage', `UNDO is only for adults aged ${MINIMUM_AGE} and over.`);
    }
    const banned = await pool.query(`select 1 from banned_identifiers where kind = 'email' and value_hash = $1`, [
      emailIdentifierHash(config.appSecret, input.email),
    ]);
    if (banned.rows[0]) {
      throw forbidden('registration_blocked', 'This email address cannot be used to create an account.');
    }

    const passwordHash = await hashPassword(input.password);
    let userId: string;
    try {
      userId = await withTransaction(pool, async (db) => {
        const { rows } = await db.query<{ id: string }>(
          `insert into users (email, password_hash, date_of_birth, terms_version, privacy_version)
           values ($1, $2, $3, $4, $5) returning id`,
          [input.email, passwordHash, input.dateOfBirth, config.termsVersion, config.privacyVersion],
        );
        const id = rows[0]!.id;
        await db.query(`insert into privacy_settings (user_id) values ($1)`, [id]);
        await audit(db, {
          actorKind: 'user',
          actorId: id,
          action: 'account.registered',
          targetKind: 'user',
          targetId: id,
          metadata: { termsVersion: config.termsVersion, privacyVersion: config.privacyVersion },
        });
        return id;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('email_taken', 'An account with this email already exists. Sign in instead.');
      }
      throw err;
    }

    const issued = await issueCode(pool, config.appSecret, userId, 'verify_email');
    if ('code' in issued) await sendMail(input.email, emails.verifyEmail(issued.code), req);

    reply.code(201);
    return sessionResponse(userId, req);
  });

  app.post('/v1/auth/login', async (req) => {
    const input = parse(LoginInput, req.body);
    await limiter.hit('login-ip', req.ip, 50, 900);
    await limiter.hit('login', `${req.ip}:${input.email}`, 10, 900);

    const { rows } = await pool.query<{ id: string; password_hash: string; status: string }>(
      `select id, password_hash, status from users where email = $1`,
      [input.email],
    );
    const user = rows[0];
    if (!user) {
      await burnPasswordCheck(input.password);
      throw new HttpError(401, 'invalid_credentials', 'That email and password do not match.');
    }
    if (!(await verifyPassword(user.password_hash, input.password))) {
      throw new HttpError(401, 'invalid_credentials', 'That email and password do not match.');
    }
    if (user.status === 'banned') throw forbidden('account_banned', 'This account has been closed.');
    return sessionResponse(user.id, req);
  });

  app.post('/v1/auth/logout', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await revokeSession(pool, auth.sessionId);
    await pubsub.publish(auth.userId, { kind: 'revoke', sessionId: auth.sessionId });
    reply.code(204);
  });

  app.post('/v1/auth/logout-all', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await revokeAllSessions(pool, auth.userId);
    await pubsub.publish(auth.userId, { kind: 'revoke', sessionId: null });
    reply.code(204);
  });

  app.post('/v1/auth/email/verify', { preHandler: guards.auth }, async (req) => {
    const auth = authOf(req);
    await limiter.hit('verify-email', auth.userId, 20, 900);
    const input = parse(VerifyCodeInput, req.body);
    if (!auth.emailVerified) {
      await consumeCode(pool, config.appSecret, auth.userId, 'verify_email', input.code);
      await pool.query(`update users set email_verified_at = now(), updated_at = now() where id = $1`, [auth.userId]);
      await audit(pool, { actorKind: 'user', actorId: auth.userId, action: 'account.email_verified' });
    }
    return loadMe(pool, config, auth.userId);
  });

  app.post('/v1/auth/email/resend', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    if (auth.emailVerified) {
      reply.code(204);
      return;
    }
    const issued = await issueCode(pool, config.appSecret, auth.userId, 'verify_email');
    if ('retryAfterSeconds' in issued) {
      throw tooManyRequests(issued.retryAfterSeconds, 'We just sent a code. Wait a minute before asking again.');
    }
    await sendMail(auth.email, emails.verifyEmail(issued.code), req);
    reply.code(204);
  });

  app.post('/v1/auth/password/forgot', async (req, reply) => {
    const input = parse(ForgotPasswordInput, req.body);
    await limiter.hit('forgot-ip', req.ip, 20, 3600);
    await limiter.hit('forgot', input.email, 5, 3600);
    const { rows } = await pool.query<{ id: string; status: string }>(
      `select id, status from users where email = $1`,
      [input.email],
    );
    const user = rows[0];
    if (user && user.status !== 'banned') {
      const issued = await issueCode(pool, config.appSecret, user.id, 'reset_password');
      if ('code' in issued) await sendMail(input.email, emails.resetPassword(issued.code), req);
    }
    // Same response whether or not the account exists.
    reply.code(202);
    return { message: 'If an account exists for that email, we have sent a reset code.' };
  });

  app.post('/v1/auth/password/reset', async (req) => {
    const input = parse(ResetPasswordInput, req.body);
    await limiter.hit('reset-ip', req.ip, 30, 900);
    const { rows } = await pool.query<{ id: string; status: string }>(
      `select id, status from users where email = $1`,
      [input.email],
    );
    const user = rows[0];
    if (!user || user.status === 'banned') {
      throw new HttpError(400, 'code_invalid', 'That code is incorrect or has expired. Request a new one.');
    }
    await consumeCode(pool, config.appSecret, user.id, 'reset_password', input.code);
    const passwordHash = await hashPassword(input.newPassword);
    await withTransaction(pool, async (db) => {
      await db.query(`update users set password_hash = $2, updated_at = now() where id = $1`, [user.id, passwordHash]);
      await revokeAllSessions(db, user.id);
      await audit(db, { actorKind: 'user', actorId: user.id, action: 'account.password_reset' });
    });
    await pubsub.publish(user.id, { kind: 'revoke', sessionId: null });
    await sendMail(input.email, emails.passwordChanged(), req);
    return { message: 'Your password has been changed. Sign in with your new password.' };
  });
}
