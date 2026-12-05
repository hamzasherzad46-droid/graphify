import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { MAX_PHOTOS, PhotoOrderInput } from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError, conflict, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadMe } from '../profiles/me';
import { MAX_UPLOAD_BYTES, processPhoto } from './images';
import { isValidMediaKey } from './storage';
import { parseRange } from './audio';
import { verifyMediaSignature } from './signing';

export function registerMediaRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, storage, limiter } = deps;

  app.post('/v1/me/photos', { preHandler: guards.member }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('photo-upload', auth.userId, 30, 3600);
    if (!req.isMultipart()) throw new HttpError(415, 'multipart_required', 'Upload the photo as multipart form data.');
    const file = await req.file({ limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } });
    if (!file || file.fieldname !== 'photo') {
      throw new HttpError(400, 'photo_missing', 'Attach a photo in the "photo" field.');
    }
    let buffer: Buffer;
    try {
      buffer = await file.toBuffer();
    } catch {
      throw new HttpError(413, 'photo_too_large', 'Photos must be 15 MB or smaller.');
    }
    const processed = await processPhoto(buffer);

    const photoId = randomUUID();
    const storageKey = `photos/${auth.userId}/${photoId}.jpg`;
    const thumbKey = `photos/${auth.userId}/${photoId}_thumb.jpg`;
    const status = config.photoModeration === 'auto_approve_development' ? 'approved' : 'pending';

    await withTransaction(pool, async (db) => {
      await db.query(`select 1 from users where id = $1 for update`, [auth.userId]);
      const existing = await db.query<{ n: number; dup: boolean }>(
        `select count(*)::int as n, coalesce(bool_or(sha256 = $2), false) as dup from photos where user_id = $1`,
        [auth.userId, processed.sha256],
      );
      const { n, dup } = existing.rows[0]!;
      if (dup) throw conflict('duplicate_photo', 'You have already uploaded this photo.');
      if (n >= MAX_PHOTOS) throw conflict('photo_limit', `You can have up to ${MAX_PHOTOS} photos.`);
      await storage.put(storageKey, processed.full);
      await storage.put(thumbKey, processed.thumb);
      await db.query(
        `insert into photos (id, user_id, storage_key, thumb_key, width, height, sha256, position, moderation_status,
                             reviewed_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9::moderation_status,
                 case when $9::moderation_status = 'approved' then now() end)`,
        [photoId, auth.userId, storageKey, thumbKey, processed.width, processed.height, processed.sha256, n, status],
      );
    }).catch(async (err) => {
      await storage.delete(storageKey).catch(() => undefined);
      await storage.delete(thumbKey).catch(() => undefined);
      throw err;
    });

    reply.code(201);
    return loadMe(pool, config, auth.userId);
  });

  app.delete<{ Params: { id: string } }>('/v1/me/photos/:id', { preHandler: guards.auth }, async (req) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Photo not found.');
    const removed = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ storage_key: string; thumb_key: string }>(
        `delete from photos where id = $1 and user_id = $2 returning storage_key, thumb_key`,
        [req.params.id, auth.userId],
      );
      if (!rows[0]) throw notFound('Photo not found.');
      // Close the gap so positions stay 0..n-1.
      await db.query(`set constraints all deferred`);
      await db.query(
        `update photos p set position = o.rn - 1
           from (select id, row_number() over (order by position) as rn from photos where user_id = $1) o
          where p.id = o.id`,
        [auth.userId],
      );
      return rows[0];
    });
    await storage.delete(removed.storage_key);
    await storage.delete(removed.thumb_key);
    return loadMe(pool, config, auth.userId);
  });

  app.put('/v1/me/photos/order', { preHandler: guards.auth }, async (req) => {
    const auth = authOf(req);
    const { photoIds } = parse(PhotoOrderInput, req.body);
    await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ id: string }>(`select id from photos where user_id = $1 for update`, [
        auth.userId,
      ]);
      const owned = new Set(rows.map((r) => r.id));
      if (owned.size !== photoIds.length || !photoIds.every((id) => owned.has(id))) {
        throw new HttpError(400, 'order_mismatch', 'Send every one of your photos, each once, in the new order.');
      }
      await db.query(`set constraints all deferred`);
      await db.query(
        `update photos p set position = o.ord - 1
           from unnest($2::uuid[]) with ordinality as o(id, ord)
          where p.id = o.id and p.user_id = $1`,
        [auth.userId, photoIds],
      );
    });
    return loadMe(pool, config, auth.userId);
  });

  // Serves media to holders of a valid signed URL (issued only to people allowed to see it).
  app.get<{ Params: { '*': string }; Querystring: { exp?: string; sig?: string } }>(
    '/v1/media/*',
    async (req, reply) => {
      const key = req.params['*'];
      if (!isValidMediaKey(key)) throw notFound();
      const check = verifyMediaSignature(config.appSecret, key, req.query.exp, req.query.sig);
      if (!check.ok) throw new HttpError(403, 'invalid_signature', 'This link has expired.');
      const data = await storage.get(key);
      if (!data) throw notFound();
      reply
        .header('content-type', key.endsWith('.wav') ? 'audio/wav' : 'image/jpeg')
        .header('cache-control', `private, max-age=${check.secondsLeft}`)
        .header('x-content-type-options', 'nosniff')
        .header('accept-ranges', 'bytes');
      // Audio players (Safari in particular) fetch recordings in byte ranges.
      const range = parseRange(req.headers.range, data.length);
      if (range === 'unsatisfiable') {
        return reply.code(416).header('content-range', `bytes */${data.length}`).send();
      }
      if (range) {
        return reply
          .code(206)
          .header('content-range', `bytes ${range.start}-${range.end}/${data.length}`)
          .send(data.subarray(range.start, range.end + 1));
      }
      return reply.send(data);
    },
  );
}

