import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  ImageMessageQuery,
  MessagesQuery,
  VoiceMessageQuery,
  ReactionInput,
  ReadInput,
  SendMessageInput,
  type ConversationSummaryDto,
  type MessageDto,
  type MatchOrigin,
  type MessagesPageDto,
  type Reaction,
  type VoiceSetting,
  VOICE_FIRST_MIN_MS,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { containsLink, isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { MAX_UPLOAD_BYTES, blurredPreview, processPhoto } from '../media/images';
import { MAX_VOICE_UPLOAD_BYTES, processVoice } from '../media/audio';
import { signMediaUrl } from '../media/signing';
import { notifyMessage } from '../push/notify';

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  client_id: string;
  kind: 'text' | 'image' | 'voice';
  body: string;
  has_link: boolean;
  created_at: Date;
  reactions: Array<{ userId: string; emoji: Reaction }>;
  image: {
    storage_key: string;
    preview_key: string;
    width: number;
    height: number;
    status: 'pending' | 'approved' | 'rejected';
    reason: string | null;
  } | null;
  voice: { storage_key: string; duration_ms: number; peaks: number[] } | null;
}

/** The photo behind an image message, as JSON (null for text). Expects the message as `m`. */
const IMAGE_JSON = `(select json_build_object('storage_key', mi.storage_key, 'preview_key', mi.preview_key, 'width', mi.width,
    'height', mi.height, 'status', mi.moderation_status, 'reason', mi.rejection_reason)
   from message_images mi where mi.message_id = m.id)`;

/** The recording behind a voice message, as JSON (null otherwise). Expects the message as `m`. */
const VOICE_JSON = `(select json_build_object('storage_key', mv.storage_key, 'duration_ms', mv.duration_ms, 'peaks', mv.peaks)
   from message_voice mv where mv.message_id = m.id)`;

export const MESSAGE_COLUMNS = `m.id::text as id, m.conversation_id, m.sender_id, m.client_id, m.kind, m.body, m.has_link, m.created_at,
  coalesce((select json_agg(json_build_object('userId', r.user_id, 'emoji', r.emoji) order by r.created_at)
              from message_reactions r where r.message_id = m.id), '[]'::json) as reactions,
  ${IMAGE_JSON} as image,
  ${VOICE_JSON} as voice`;

export type Signer = (key: string) => string;

export function signerFor(config: { publicApiUrl: string; appSecret: string }): Signer {
  return (key) => signMediaUrl(config.publicApiUrl, config.appSecret, key);
}

/**
 * A message as `viewerId` may see it. Photos: the sender can open their own photo while it is
 * being checked; the recipient gets links only once it is approved; a rejected photo has no link
 * for anyone, and only the sender is told why.
 */
export function toMessageDto(r: MessageRow, viewerId: string, sign: Signer): MessageDto {
  const img = r.image;
  const mine = r.sender_id === viewerId;
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    clientId: r.client_id,
    kind: r.kind,
    body: r.body,
    hasLink: r.has_link,
    createdAt: r.created_at.toISOString(),
    reactions: r.reactions,
    image: img
      ? {
          status: img.status,
          url: img.status === 'approved' || (mine && img.status === 'pending') ? sign(img.storage_key) : null,
          previewUrl: img.status === 'approved' ? sign(img.preview_key) : null,
          width: img.width,
          height: img.height,
          rejectionReason: mine ? img.reason : null,
        }
      : null,
    voice: r.voice ? { url: sign(r.voice.storage_key), durationMs: r.voice.duration_ms, peaks: r.voice.peaks } : null,
  };
}

export async function loadMessage(db: Queryable, messageId: string): Promise<MessageRow | null> {
  const { rows } = await db.query<MessageRow>(`select ${MESSAGE_COLUMNS} from messages m where m.id = $1`, [messageId]);
  return rows[0] ?? null;
}

/** Sends each member of the conversation their own view of a message. */
export async function publishMessage(
  deps: Pick<AppDeps, 'pubsub' | 'config'>,
  type: 'message.created' | 'message.updated',
  row: MessageRow,
  memberIds: string[],
): Promise<void> {
  const sign = signerFor(deps.config);
  for (const userId of memberIds) {
    await deps.pubsub.publish(userId, { kind: 'event', event: { type, message: toMessageDto(row, userId, sign) } });
  }
}

export interface Membership {
  conversationId: string;
  otherId: string;
  /** Both people have read receipts switched on. */
  receipts: boolean;
  /** Both people have typing indicators switched on. */
  typing: boolean;
}

/** Returns the caller's membership of a conversation, or null if they are not in it. */
export async function membershipOf(db: Queryable, userId: string, conversationId: string): Promise<Membership | null> {
  if (!isUuid(conversationId)) return null;
  const { rows } = await db.query<{ other_id: string; receipts: boolean; typing: boolean }>(
    `select o.user_id as other_id,
            coalesce(mine.read_receipts, true) and coalesce(theirs.read_receipts, true) as receipts,
            coalesce(mine.typing_indicators, true) and coalesce(theirs.typing_indicators, true) as typing
       from conversation_members me
       join conversation_members o on o.conversation_id = me.conversation_id and o.user_id <> me.user_id
       left join privacy_settings mine on mine.user_id = me.user_id
       left join privacy_settings theirs on theirs.user_id = o.user_id
      where me.conversation_id = $1 and me.user_id = $2`,
    [conversationId, userId],
  );
  const r = rows[0];
  return r ? { conversationId, otherId: r.other_id, receipts: r.receipts, typing: r.typing } : null;
}

export interface Recipient {
  status: string;
  voice: VoiceSetting;
  /** They have sent at least one message in this conversation. */
  replied: boolean;
}

/** What the sender needs to know about the other person before sending them something. */
export async function recipientOf(db: Queryable, otherId: string, conversationId: string): Promise<Recipient | null> {
  const { rows } = await db.query<Recipient>(
    `select u.status, coalesce(ps.voice_messages, 'on') as voice,
            exists (select 1 from messages where conversation_id = $2 and sender_id = $1) as replied
       from users u left join privacy_settings ps on ps.user_id = u.id
      where u.id = $1`,
    [otherId, conversationId],
  );
  return rows[0] ?? null;
}

/**
 * Voice First: they want a new match to say hi with a voice note, and they haven't written back
 * yet. Until they do, only voice notes of 5 to 60 seconds can be sent to them.
 */
export function voiceFirstApplies(r: Recipient): boolean {
  return r.voice === 'voice_first' && !r.replied;
}

export const VOICE_FIRST_MESSAGE = 'They use Voice First: say hi with a voice note of 5 to 60 seconds. Text unlocks when they reply.';

export const BLIND_PHOTOS_MESSAGE = 'It’s a blind date: photos unlock once you’ve both tapped reveal after the date.';

/** A blind date whose photos haven't been revealed by both people yet, in this conversation. */
export async function blindDateUnrevealed(db: Queryable, conversationId: string): Promise<boolean> {
  const { rows } = await db.query<{ hidden: boolean }>(
    `select exists (select 1 from conversations c join meetups bd on bd.match_id = c.match_id
                     where c.id = $1 and bd.kind = 'blind_date'
                       and (bd.low_reveal_at is null or bd.high_reveal_at is null)) as hidden`,
    [conversationId],
  );
  return rows[0]?.hidden ?? false;
}

export function registerMessagingRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub, storage } = deps;
  const sign = signerFor(config);

  async function requireMembership(userId: string, conversationId: string): Promise<Membership> {
    const m = await membershipOf(pool, userId, conversationId);
    if (!m) throw notFound('Conversation not found.');
    return m;
  }

  app.get('/v1/conversations', { preHandler: guards.member }, async (req): Promise<ConversationSummaryDto[]> => {
    const auth = authOf(req);
    const { rows } = await pool.query<{
      conversation_id: string;
      match_id: string;
      matched_at: Date;
      origin: MatchOrigin;
      other_id: string;
      unread: number;
      last: MessageRow | null;
    }>(
      `select c.id as conversation_id, c.match_id, mt.created_at as matched_at, mt.origin, o.user_id as other_id,
              (select count(*)::int from messages x
                where x.conversation_id = c.id and x.id > me.last_read_message_id
                  and x.sender_id is distinct from me.user_id) as unread,
              (select json_build_object('id', m.id::text, 'conversation_id', m.conversation_id, 'sender_id', m.sender_id,
                                        'client_id', m.client_id, 'kind', m.kind, 'body', m.body, 'has_link', m.has_link,
                                        'created_at', m.created_at, 'reactions', '[]'::json, 'image', ${IMAGE_JSON},
                                        'voice', ${VOICE_JSON})
                 from messages m where m.conversation_id = c.id order by m.id desc limit 1) as last
         from conversation_members me
         join conversations c on c.id = me.conversation_id
         join matches mt on mt.id = c.match_id
         join conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
        where me.user_id = $1
        order by coalesce(c.last_message_at, c.created_at) desc
        limit 500`,
      [auth.userId],
    );
    const cards = await loadPersonCards(pool, config, auth.userId, rows.map((r) => r.other_id));
    const out: ConversationSummaryDto[] = [];
    for (const r of rows) {
      const other = cards.get(r.other_id);
      if (!other) continue;
      out.push({
        conversationId: r.conversation_id,
        matchId: r.match_id,
        matchedAt: r.matched_at.toISOString(),
        origin: r.origin,
        other,
        lastMessage: r.last ? toMessageDto({ ...r.last, created_at: new Date(r.last.created_at) }, auth.userId, sign) : null,
        unreadCount: r.unread,
      });
    }
    return out;
  });

  app.get<{ Params: { id: string } }>(
    '/v1/conversations/:id/messages',
    { preHandler: guards.member },
    async (req): Promise<MessagesPageDto> => {
      const auth = authOf(req);
      const membership = await requireMembership(auth.userId, req.params.id);
      const { before, limit } = parse(MessagesQuery, req.query);
      const { rows } = await pool.query<MessageRow>(
        `select ${MESSAGE_COLUMNS} from messages m
          where m.conversation_id = $1 and ($2::bigint is null or m.id < $2::bigint)
          order by m.id desc limit $3`,
        [req.params.id, before ?? null, limit + 1],
      );
      const hasMore = rows.length > limit;
      const page = rows
        .slice(0, limit)
        .reverse()
        .map((r) => toMessageDto(r, auth.userId, sign));
      let otherLastRead: string | null = null;
      if (membership.receipts) {
        const r = await pool.query<{ id: string }>(
          `select last_read_message_id::text as id from conversation_members where conversation_id = $1 and user_id = $2`,
          [req.params.id, membership.otherId],
        );
        otherLastRead = r.rows[0]?.id ?? null;
      }
      const other = await recipientOf(pool, membership.otherId, req.params.id);
      return {
        messages: page,
        otherLastReadMessageId: otherLastRead,
        hasMore,
        otherAcceptsVoice: other ? other.voice !== 'off' : false,
        voiceFirst: other ? voiceFirstApplies(other) : false,
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/v1/conversations/:id/messages',
    { preHandler: guards.member },
    async (req, reply): Promise<MessageDto> => {
      const auth = authOf(req);
      await limiter.hit('message-minute', auth.userId, 30, 60);
      await limiter.hit('message-day', auth.userId, 2000, 86_400);
      const membership = await requireMembership(auth.userId, req.params.id);
      const input = parse(SendMessageInput, req.body);

      const other = await recipientOf(pool, membership.otherId, req.params.id);
      if (other?.status !== 'active') {
        throw forbidden('recipient_unavailable', 'This person cannot receive messages right now.');
      }
      if (voiceFirstApplies(other)) {
        // A retry of a message that arrived before they turned Voice First on still gets its answer.
        const sent = await pool.query<MessageRow>(
          `select ${MESSAGE_COLUMNS} from messages m where m.conversation_id = $1 and m.sender_id = $2 and m.client_id = $3`,
          [req.params.id, auth.userId, input.clientId],
        );
        if (sent.rows[0]) {
          reply.code(200);
          return toMessageDto(sent.rows[0], auth.userId, sign);
        }
        throw conflict('voice_first', VOICE_FIRST_MESSAGE);
      }

      const inserted = await pool.query<MessageRow>(
        `with ins as (
           insert into messages (conversation_id, sender_id, client_id, body, has_link)
           values ($1, $2, $3, $4, $5)
           on conflict (conversation_id, sender_id, client_id) do nothing
           returning *
         ), touch as (
           update conversations set last_message_at = now() where id = $1 and exists (select 1 from ins)
         ), mark as (
           update conversation_members set last_read_message_id = (select id from ins)
            where conversation_id = $1 and user_id = $2 and exists (select 1 from ins)
         )
         select m.id::text as id, m.conversation_id, m.sender_id, m.client_id, m.kind, m.body, m.has_link, m.created_at,
                '[]'::json as reactions, null::json as image
           from ins m`,
        [req.params.id, auth.userId, input.clientId, input.body, containsLink(input.body)],
      );
      const row = inserted.rows[0];
      if (!row) {
        // Same clientId sent twice (a retry): return the original message instead of a duplicate.
        const existing = await pool.query<MessageRow>(
          `select ${MESSAGE_COLUMNS} from messages m
            where m.conversation_id = $1 and m.sender_id = $2 and m.client_id = $3`,
          [req.params.id, auth.userId, input.clientId],
        );
        reply.code(200);
        return toMessageDto(existing.rows[0]!, auth.userId, sign);
      }
      await publishMessage(deps, 'message.created', row, [membership.otherId, auth.userId]);
      // A photo waiting for review isn't delivered yet: its notification is sent on approval.
      if (row.kind !== 'image' || row.image?.status === 'approved') notifyMessage(deps, req.log, membership.otherId, row);
      reply.code(201);
      return toMessageDto(row, auth.userId, sign);
    },
  );

  // A photo message. Re-encoded (metadata removed), then checked by moderation before the
  // recipient can open it, unless this deployment approves photos automatically (development).
  app.post<{ Params: { id: string }; Querystring: { clientId?: string } }>(
    '/v1/conversations/:id/images',
    { preHandler: guards.member },
    async (req, reply): Promise<MessageDto> => {
      const auth = authOf(req);
      await limiter.hit('chat-photo-hour', auth.userId, 20, 3600);
      await limiter.hit('chat-photo-day', auth.userId, 100, 86_400);
      const membership = await requireMembership(auth.userId, req.params.id);
      const { clientId } = parse(ImageMessageQuery, req.query);

      const existing = await pool.query<MessageRow>(
        `select ${MESSAGE_COLUMNS} from messages m where m.conversation_id = $1 and m.sender_id = $2 and m.client_id = $3`,
        [req.params.id, auth.userId, clientId],
      );
      if (existing.rows[0]) {
        // A retry of a photo that already arrived.
        reply.code(200);
        return toMessageDto(existing.rows[0], auth.userId, sign);
      }

      const other = await recipientOf(pool, membership.otherId, req.params.id);
      if (other?.status !== 'active') {
        throw forbidden('recipient_unavailable', 'This person cannot receive messages right now.');
      }
      // Nobody gets a photo from someone they have never written to.
      if (!other.replied) {
        throw conflict('photos_after_reply', 'You can send photos once they’ve replied to you.');
      }
      // A blind date stays blind: photos unlock once you've both revealed after the date.
      if (await blindDateUnrevealed(pool, req.params.id)) {
        throw conflict('blind_date_photos', BLIND_PHOTOS_MESSAGE);
      }

      if (!req.isMultipart()) throw new HttpError(415, 'multipart_required', 'Upload the photo as multipart form data.');
      const file = await req.file({ limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } });
      if (!file || file.fieldname !== 'photo') throw new HttpError(400, 'photo_missing', 'Attach a photo in the "photo" field.');
      let buffer: Buffer;
      try {
        buffer = await file.toBuffer();
      } catch {
        throw new HttpError(413, 'photo_too_large', 'Photos must be 15 MB or smaller.');
      }
      const processed = await processPhoto(buffer);
      const preview = await blurredPreview(processed.full);

      const fileId = randomUUID();
      const storageKey = `chat/${req.params.id}/${fileId}.jpg`;
      const previewKey = `chat/${req.params.id}/${fileId}_preview.jpg`;
      const status = config.photoModeration === 'auto_approve_development' ? 'approved' : 'pending';
      await storage.put(storageKey, processed.full);
      await storage.put(previewKey, preview);

      const row = await withTransaction(pool, async (db) => {
        const ins = await db.query<{ id: string }>(
          `insert into messages (conversation_id, sender_id, client_id, kind, body, has_link)
           values ($1, $2, $3, 'image', '', false)
           on conflict (conversation_id, sender_id, client_id) do nothing returning id::text`,
          [req.params.id, auth.userId, clientId],
        );
        const id = ins.rows[0]?.id;
        if (!id) return null;
        await db.query(
          `insert into message_images (message_id, conversation_id, sender_id, storage_key, preview_key, width, height, sha256,
                                       moderation_status, reviewed_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9::moderation_status, case when $9::moderation_status = 'approved' then now() end)`,
          [id, req.params.id, auth.userId, storageKey, previewKey, processed.width, processed.height, processed.sha256, status],
        );
        await db.query(`update conversations set last_message_at = now() where id = $1`, [req.params.id]);
        await db.query(
          `update conversation_members set last_read_message_id = $3 where conversation_id = $1 and user_id = $2`,
          [req.params.id, auth.userId, id],
        );
        return loadMessage(db, id);
      }).catch(async (err) => {
        await storage.delete(storageKey).catch(() => undefined);
        await storage.delete(previewKey).catch(() => undefined);
        throw err;
      });

      if (!row) {
        // The same photo arrived twice at once: keep the first, drop this copy's files.
        await storage.delete(storageKey).catch(() => undefined);
        await storage.delete(previewKey).catch(() => undefined);
        const first = await pool.query<MessageRow>(
          `select ${MESSAGE_COLUMNS} from messages m where m.conversation_id = $1 and m.sender_id = $2 and m.client_id = $3`,
          [req.params.id, auth.userId, clientId],
        );
        reply.code(200);
        return toMessageDto(first.rows[0]!, auth.userId, sign);
      }
      await publishMessage(deps, 'message.created', row, [membership.otherId, auth.userId]);
      // A photo waiting for review isn't delivered yet: its notification is sent on approval.
      if (row.kind !== 'image' || row.image?.status === 'approved') notifyMessage(deps, req.log, membership.otherId, row);
      reply.code(201);
      return toMessageDto(row, auth.userId, sign);
    },
  );

  // A voice message (a WAV recording from the app). Rewritten as 16 kHz mono from its samples
  // alone, then delivered straight away like text. Reports copy it into the evidence.
  app.post<{ Params: { id: string }; Querystring: { clientId?: string } }>(
    '/v1/conversations/:id/voice',
    { preHandler: guards.member },
    async (req, reply): Promise<MessageDto> => {
      const auth = authOf(req);
      await limiter.hit('voice-hour', auth.userId, 30, 3600);
      await limiter.hit('voice-day', auth.userId, 150, 86_400);
      const membership = await requireMembership(auth.userId, req.params.id);
      const { clientId } = parse(VoiceMessageQuery, req.query);

      const byClientId = async () =>
        (
          await pool.query<MessageRow>(
            `select ${MESSAGE_COLUMNS} from messages m where m.conversation_id = $1 and m.sender_id = $2 and m.client_id = $3`,
            [req.params.id, auth.userId, clientId],
          )
        ).rows[0];
      const existing = await byClientId();
      if (existing) {
        // A retry of a recording that already arrived.
        reply.code(200);
        return toMessageDto(existing, auth.userId, sign);
      }

      const o = await recipientOf(pool, membership.otherId, req.params.id);
      if (o?.status !== 'active') throw forbidden('recipient_unavailable', 'This person cannot receive messages right now.');
      if (o.voice === 'off') throw forbidden('voice_off', 'They’ve turned off voice messages.');
      // Nobody gets a voice message from someone they have never written to, unless they asked
      // for one first (Voice First).
      const opener = voiceFirstApplies(o);
      if (!o.replied && !opener) {
        throw conflict('voice_after_reply', 'You can send voice messages once they’ve replied to you.');
      }

      if (!req.isMultipart()) throw new HttpError(415, 'multipart_required', 'Upload the recording as multipart form data.');
      const file = await req.file({ limits: { fileSize: MAX_VOICE_UPLOAD_BYTES, files: 1, fields: 0 } });
      if (!file || file.fieldname !== 'voice') throw new HttpError(400, 'voice_missing', 'Attach the recording in the "voice" field.');
      let buffer: Buffer;
      try {
        buffer = await file.toBuffer();
      } catch {
        throw new HttpError(413, 'voice_too_large', 'That recording is too large.');
      }
      const voice = processVoice(buffer);
      if (opener && voice.durationMs < VOICE_FIRST_MIN_MS) {
        throw new HttpError(400, 'voice_first_too_short', 'They use Voice First: your voice note needs to be at least 5 seconds long.');
      }
      const storageKey = `chat/${req.params.id}/${randomUUID()}.wav`;
      await storage.put(storageKey, voice.wav);

      const row = await withTransaction(pool, async (db) => {
        const ins = await db.query<{ id: string }>(
          `insert into messages (conversation_id, sender_id, client_id, kind, body, has_link)
           values ($1, $2, $3, 'voice', '', false)
           on conflict (conversation_id, sender_id, client_id) do nothing returning id::text`,
          [req.params.id, auth.userId, clientId],
        );
        const id = ins.rows[0]?.id;
        if (!id) return null;
        await db.query(
          `insert into message_voice (message_id, conversation_id, sender_id, storage_key, duration_ms, peaks, sha256)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [id, req.params.id, auth.userId, storageKey, voice.durationMs, voice.peaks, voice.sha256],
        );
        await db.query(`update conversations set last_message_at = now() where id = $1`, [req.params.id]);
        await db.query(
          `update conversation_members set last_read_message_id = $3 where conversation_id = $1 and user_id = $2`,
          [req.params.id, auth.userId, id],
        );
        return loadMessage(db, id);
      }).catch(async (err) => {
        await storage.delete(storageKey).catch(() => undefined);
        throw err;
      });

      if (!row) {
        // The same recording arrived twice at once: keep the first, drop this copy's file.
        await storage.delete(storageKey).catch(() => undefined);
        reply.code(200);
        return toMessageDto((await byClientId())!, auth.userId, sign);
      }
      await publishMessage(deps, 'message.created', row, [membership.otherId, auth.userId]);
      // A photo waiting for review isn't delivered yet: its notification is sent on approval.
      if (row.kind !== 'image' || row.image?.status === 'approved') notifyMessage(deps, req.log, membership.otherId, row);
      reply.code(201);
      return toMessageDto(row, auth.userId, sign);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/v1/conversations/:id/read',
    { preHandler: guards.member },
    async (req, reply) => {
      const auth = authOf(req);
      const membership = await requireMembership(auth.userId, req.params.id);
      const { upToMessageId } = parse(ReadInput, req.body);
      const { rows } = await pool.query<{ id: string }>(
        `update conversation_members cm
            set last_read_message_id = greatest(cm.last_read_message_id,
                  least($3::bigint, coalesce((select max(id) from messages where conversation_id = $1), 0)))
          where cm.conversation_id = $1 and cm.user_id = $2
          returning cm.last_read_message_id::text as id`,
        [req.params.id, auth.userId, upToMessageId],
      );
      const upTo = rows[0]!.id;
      const event = { type: 'conversation.read' as const, conversationId: req.params.id, userId: auth.userId, upToMessageId: upTo };
      await pubsub.publish(auth.userId, { kind: 'event', event });
      if (membership.receipts) await pubsub.publish(membership.otherId, { kind: 'event', event });
      reply.code(204);
    },
  );

  app.put<{ Params: { id: string; messageId: string } }>(
    '/v1/conversations/:id/messages/:messageId/reaction',
    { preHandler: guards.member },
    async (req, reply) => {
      const auth = authOf(req);
      await limiter.hit('reaction', auth.userId, 120, 60);
      const membership = await requireMembership(auth.userId, req.params.id);
      if (!/^\d{1,18}$/.test(req.params.messageId)) throw notFound('Message not found.');
      const { emoji } = parse(ReactionInput, req.body);
      const msg = await pool.query(`select 1 from messages where id = $1 and conversation_id = $2`, [
        req.params.messageId,
        req.params.id,
      ]);
      if (!msg.rows[0]) throw notFound('Message not found.');
      if (emoji === null) {
        await pool.query(`delete from message_reactions where message_id = $1 and user_id = $2`, [
          req.params.messageId,
          auth.userId,
        ]);
      } else {
        await pool.query(
          `insert into message_reactions (message_id, user_id, emoji) values ($1, $2, $3)
           on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now()`,
          [req.params.messageId, auth.userId, emoji],
        );
      }
      const event = {
        type: 'message.reaction' as const,
        conversationId: req.params.id,
        messageId: req.params.messageId,
        userId: auth.userId,
        emoji,
      };
      for (const userId of [membership.otherId, auth.userId]) {
        await pubsub.publish(userId, { kind: 'event', event });
      }
      reply.code(204);
    },
  );
}
