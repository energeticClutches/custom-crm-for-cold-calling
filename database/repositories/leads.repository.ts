import { nowIso, type Db } from '../db';

/**
 * Leads are never hard-deleted (a database trigger blocks it). Archiving hides a lead
 * from active lists while keeping its calls, follow-ups, meetings and activity history.
 * Returns false if the lead does not exist.
 */
export function archiveLead(db: Db, leadId: number): boolean {
  const now = nowIso();
  const result = db
    .prepare('UPDATE leads SET archived_at = COALESCE(archived_at, ?), updated_at = ? WHERE id = ?')
    .run(now, now, leadId);
  return result.changes > 0;
}

export function unarchiveLead(db: Db, leadId: number): boolean {
  const result = db.prepare('UPDATE leads SET archived_at = NULL, updated_at = ? WHERE id = ?').run(nowIso(), leadId);
  return result.changes > 0;
}
