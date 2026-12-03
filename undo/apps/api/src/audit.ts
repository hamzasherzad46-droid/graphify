import type { Queryable } from './db';

export interface AuditEntry {
  actorKind: 'user' | 'staff' | 'system';
  actorId: string | null;
  action: string;
  targetKind?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}

/** Writes to the append-only audit log (updates and deletes are rejected by a trigger). */
export async function audit(db: Queryable, entry: AuditEntry): Promise<void> {
  await db.query(
    `insert into audit_log (actor_kind, actor_id, action, target_kind, target_id, metadata)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      entry.actorKind,
      entry.actorId,
      entry.action,
      entry.targetKind ?? null,
      entry.targetId ?? null,
      JSON.stringify(entry.metadata ?? {}),
    ],
  );
}
