import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@undo/shared';
import type { AppDeps } from './context';
import { HttpError } from './errors';
import { createGuards } from './auth/guards';
import { registerAuthRoutes } from './auth/routes';
import { registerAgeRoutes } from './age/routes';
import { registerProfileRoutes } from './profiles/routes';
import { registerMediaRoutes } from './media/routes';
import { registerDiscoveryRoutes } from './discovery/routes';
import { registerWheelRoutes } from './wheel/routes';
import { registerMutualsRoutes } from './mutuals/routes';
import { registerSensitiveRoutes } from './sensitive/routes';
import { registerMatchingRoutes } from './matching/routes';
import { registerLikesRoutes } from './likes/routes';
import { registerMessagingRoutes } from './messaging/routes';
import { registerPlannerRoutes } from './planner/routes';
import { registerPushRoutes } from './push/routes';
import { registerCompanionRoutes } from './companion/routes';
import { registerCoachRoutes } from './coach/routes';
import { registerSparkRoutes } from './spark/routes';
import { registerSafetyRoutes } from './safety/routes';
import { registerCheckInRoutes } from './safety/checkins';
import { registerPlacesRoutes } from './places/routes';
import { registerMeetupRoutes } from './meetups/routes';
import { registerMatchmakerRoutes } from './matchmaker/routes';
import { registerRightNowRoutes } from './rightnow/routes';
import { registerEventRoutes } from './irl/events-routes';
import { registerGroupPlanRoutes } from './irl/plans-routes';
import { registerAdminRoutes } from './admin/routes';
import { registerConsoleRoutes } from './admin/console';
import { registerStaffTwoStepRoutes } from './staff/two-step';
import { registerAccountRoutes } from './account/routes';
import { registerRealtime } from './realtime/socket';
import { registerPremiumRoutes } from './premium/routes';
import { capabilities } from './capabilities';
import { registerDevInbox } from './dev-inbox';
import { registerPreviewGate } from './preview-gate';
import { registerWebApp } from './web-app';
import { MAX_UPLOAD_BYTES } from './media/images';

export interface BuildOptions {
  logger?: boolean;
}

function errorBody(code: string, message: string, fields?: Record<string, string>): ApiErrorBody {
  return { error: fields ? { code, message, fields } : { code, message } };
}

export async function buildApp(deps: AppDeps, options: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: deps.config.logLevel,
            redact: ['req.headers.authorization', 'req.headers.cookie', 'mail.text', '*.password', '*.token'],
          },
    trustProxy: deps.config.trustProxy,
    bodyLimit: 64 * 1024,
  });

  app.decorateRequest('auth', null);
  // First, so nothing else answers before the password has been given.
  registerPreviewGate(app, deps);

  await app.register(cors, {
    origin: deps.config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['authorization', 'content-type'],
    maxAge: 600,
  });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 1 } });
  await app.register(websocket, { options: { maxPayload: 4096 } });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err: FastifyError | HttpError | ZodError, req, reply) => {
    if (err instanceof HttpError) {
      if (err.headers) reply.headers(err.headers);
      return reply.code(err.status).send(errorBody(err.code, err.message, err.fields));
    }
    if (err instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of err.issues) {
        const key = issue.path.join('.') || '_';
        fields[key] ??= issue.message;
      }
      return reply.code(400).send(errorBody('validation_error', 'Check the highlighted fields.', fields));
    }
    const status = (err as FastifyError).statusCode;
    if (status && status >= 400 && status < 500) {
      const code = (err as FastifyError).code?.toLowerCase() ?? 'bad_request';
      const message =
        status === 413 ? 'That upload is too large.' : status === 415 ? 'Unsupported content type.' : err.message;
      return reply.code(status).send(errorBody(code, message));
    }
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send(errorBody('internal_error', 'Something went wrong on our side. Please try again.'));
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send(errorBody('not_found', 'Not found.'));
  });

  app.get('/health', async () => {
    await deps.pool.query('select 1');
    return { ok: true };
  });
  app.get('/v1/capabilities', async () => capabilities(deps));

  const guards = createGuards(deps);
  registerAuthRoutes(app, deps, guards);
  registerAgeRoutes(app, deps, guards);
  registerProfileRoutes(app, deps, guards);
  registerMediaRoutes(app, deps, guards);
  registerDiscoveryRoutes(app, deps, guards);
  registerWheelRoutes(app, deps, guards);
  registerMutualsRoutes(app, deps, guards);
  registerSensitiveRoutes(app, deps, guards);
  registerMatchingRoutes(app, deps, guards);
  registerLikesRoutes(app, deps, guards);
  registerMessagingRoutes(app, deps, guards);
  registerPlannerRoutes(app, deps, guards);
  registerSparkRoutes(app, deps, guards);
  registerCoachRoutes(app, deps, guards);
  registerPushRoutes(app, deps, guards);
  registerCompanionRoutes(app, deps, guards);
  registerPremiumRoutes(app, deps, guards);
  registerSafetyRoutes(app, deps, guards);
  registerCheckInRoutes(app, deps, guards);
  registerPlacesRoutes(app, deps, guards);
  registerMeetupRoutes(app, deps, guards);
  registerMatchmakerRoutes(app, deps, guards);
  registerRightNowRoutes(app, deps, guards);
  registerEventRoutes(app, deps, guards);
  registerGroupPlanRoutes(app, deps, guards);
  registerAdminRoutes(app, deps, guards);
  registerConsoleRoutes(app, deps, guards);
  registerStaffTwoStepRoutes(app, deps, guards);
  registerAccountRoutes(app, deps, guards);
  registerRealtime(app, deps);
  registerDevInbox(app, deps, guards);
  if (deps.config.webAppDir) await registerWebApp(app, deps.config.webAppDir);

  return app;
}
