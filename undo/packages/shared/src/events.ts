import type { CompanionMessageDto, MatchDto, MessageDto, PlanDto } from './dto';
import type { GroupMessageDto } from './irl';
import type { Reaction } from './schemas';

/** Messages the client sends over the realtime WebSocket. */
export type ClientEvent =
  | { type: 'auth'; token: string }
  | { type: 'typing'; conversationId: string }
  /** Whether this app window is on screen, so the server doesn't notify about what's being looked at. */
  | { type: 'presence'; visible: boolean }
  | { type: 'ping' };

/** Messages the server sends over the realtime WebSocket. */
export type ServerEvent =
  | { type: 'ready'; userId: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong' }
  | { type: 'match.created'; match: MatchDto }
  | { type: 'match.removed'; matchId: string; conversationId: string }
  | { type: 'message.created'; message: MessageDto }
  /** A photo was approved or rejected by moderation. */
  | { type: 'message.updated'; message: MessageDto }
  | { type: 'message.reaction'; conversationId: string; messageId: string; userId: string; emoji: Reaction | null }
  | { type: 'conversation.read'; conversationId: string; userId: string; upToMessageId: string }
  | { type: 'typing'; conversationId: string; userId: string }
  | { type: 'session.revoked' }
  /** A connection request arrived, was accepted, declined or removed: refetch connections. */
  | { type: 'connections.changed' }
  /** A plan was started, changed, confirmed or cancelled (each person gets their own view). */
  | { type: 'plan.updated'; plan: PlanDto }
  /** Spark changed in this conversation (a new question, an answer, a reveal or a date idea): refetch it. */
  | { type: 'spark.updated'; conversationId: string }
  /** An intro to you, or one you made, changed: refetch intros. */
  | { type: 'intros.changed' }
  /** A blind date or Right Now meet changed (venue found, reveal): refetch it. */
  | { type: 'meetup.updated'; matchId: string; conversationId: string }
  /** Your blind date pool entry or blind dates changed. */
  | { type: 'blind.changed' }
  /** Right Now: someone asked to meet you, or a request was answered or expired. */
  | { type: 'right_now.changed' }
  /** A group plan you host, asked to join or are in changed. */
  | { type: 'group_plan.updated'; planId: string }
  /** A new message in a group plan's chat. */
  | { type: 'group_message.created'; message: GroupMessageDto }
  /** AI Best Friend is writing a reply: the text so far. */
  | { type: 'companion.delta'; replyId: string; text: string }
  /** A reply finished (complete) or couldn't be written (failed). */
  | { type: 'companion.reply'; message: CompanionMessageDto };

export const REALTIME_PATH = '/v1/realtime';
/** The server closes a socket that has not authenticated within this many milliseconds. */
export const REALTIME_AUTH_TIMEOUT_MS = 5000;
