import type { FastifyInstance } from 'fastify';
import {
  MessagesQuery,
  ReactionInput,
  ReadInput,
  SendMessageInput,
  type ConversationSummaryDto,
  type MessageDto,
  type MessagesPageDto,
  type Reaction,
} from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { forbidden, notFound } from '../errors';
import { containsLink, isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  client_id: string;
  body: string;
  has_link: boolean;
  created_at: Date;
  reactions: Array<{ userId: string; emoji: Reaction }>;
}

const MESSAGE_COLUMNS = `m.id::text as id, m.conversation_id, m.sender_id, m.client_id, m.body, m.has_link, m.created_at,
  coalesce((select json_agg(json_build_object('userId', r.user_id, 'emoji', r.emoji) order by r.created_at)
              from message_reactions r where r.message_id = m.id), '[]'::json) as reactions`;

export function toMessageDto(r: MessageRow): MessageDto {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    clientId: r.client_id,
    body: r.body,
    hasLink: r.has_link,
    createdAt: r.created_at.toISOString(),
    reactions: r.reactions,
  };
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

export function registerMessagingRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;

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
      other_id: string;
      unread: number;
      last: MessageRow | null;
    }>(
      `select c.id as conversation_id, c.match_id, mt.created_at as matched_at, o.user_id as other_id,
              (select count(*)::int from messages x
                where x.conversation_id = c.id and x.id > me.last_read_message_id
                  and x.sender_id is distinct from me.user_id) as unread,
              (select json_build_object('id', m.id::text, 'conversation_id', m.conversation_id, 'sender_id', m.sender_id,
                                        'client_id', m.client_id, 'body', m.body, 'has_link', m.has_link,
                                        'created_at', m.created_at, 'reactions', '[]'::json)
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
        other,
        lastMessage: r.last ? toMessageDto({ ...r.last, created_at: new Date(r.last.created_at) }) : null,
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
      const page = rows.slice(0, limit).reverse().map(toMessageDto);
      let otherLastRead: string | null = null;
      if (membership.receipts) {
        const r = await pool.query<{ id: string }>(
          `select last_read_message_id::text as id from conversation_members where conversation_id = $1 and user_id = $2`,
          [req.params.id, membership.otherId],
        );
        otherLastRead = r.rows[0]?.id ?? null;
      }
      return { messages: page, otherLastReadMessageId: otherLastRead, hasMore };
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

      const other = await pool.query<{ status: string }>(`select status from users where id = $1`, [membership.otherId]);
      if (other.rows[0]?.status !== 'active') {
        throw forbidden('recipient_unavailable', 'This person cannot receive messages right now.');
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
         select m.id::text as id, m.conversation_id, m.sender_id, m.client_id, m.body, m.has_link, m.created_at,
                '[]'::json as reactions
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
        return toMessageDto(existing.rows[0]!);
      }
      const dto = toMessageDto(row);
      for (const userId of [membership.otherId, auth.userId]) {
        await pubsub.publish(userId, { kind: 'event', event: { type: 'message.created', message: dto } });
      }
      reply.code(201);
      return dto;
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
