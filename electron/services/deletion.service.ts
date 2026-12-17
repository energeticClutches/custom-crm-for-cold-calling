import fs from 'node:fs';
import type { Db } from '../../database/db';
import type { DeletionCounts, DeletionResult, ResetCounts } from '../../shared/types/deletion';
import { AppError } from '../ipc/errors';
import { createBackup } from './backup.service';

/**
 * Permanent deletion of leads and of the whole app's data. Every deletion:
 *  1. works out what will go (the same figures the confirmation shows),
 *  2. makes an automatic backup and stops, deleting nothing, if that fails,
 *  3. deletes in one transaction, children first, with the maintenance flag set.
 *
 * The flag (table `maintenance_flag`, migration 006) is the only thing that lets the
 * database delete leads, calls and activities. It is set inside the transaction and
 * cleared before the commit, so a failed or interrupted deletion can never leave it set.
 * Nothing here is reachable for one single call: there is no function or channel for that.
 */

export interface DeletionOptions {
  /** Where the automatic backup is saved. */
  backupDir: string;
  now?: () => Date;
  /** Replaced by tests to simulate a failing backup. */
  backup?: typeof createBackup;
  /** Called after the commit with the ids of the removed reminders, so pending alerts can be withdrawn. */
  onRemindersRemoved?: (reminderIds: number[]) => void;
  logError?: (message: string, err: unknown) => void;
  logInfo?: (message: string) => void;
}

type Scope = { kind: 'ids'; ids: number[] } | { kind: 'upload'; batchId: number } | { kind: 'all' };

const DOOMED_LEADS = 'temp.doomed_leads';
const DOOMED_REMINDERS = 'temp.doomed_reminders';
const IN_DOOMED = `IN (SELECT id FROM ${DOOMED_LEADS})`;

const countOf = (db: Db, sql: string): number => (db.prepare(sql).get() as { n: number }).n;

/** Fills the two temporary tables with the leads in scope and every reminder that goes with them. */
function collect(db: Db, scope: Scope, everything: boolean): void {
  for (const table of [DOOMED_LEADS, DOOMED_REMINDERS]) db.exec(`DROP TABLE IF EXISTS ${table}`);
  db.exec(
    `CREATE TEMP TABLE doomed_leads (id INTEGER PRIMARY KEY); CREATE TEMP TABLE doomed_reminders (id INTEGER PRIMARY KEY);`,
  );

  if (scope.kind === 'ids') {
    const add = db.prepare(`INSERT OR IGNORE INTO ${DOOMED_LEADS} SELECT id FROM leads WHERE id = ?`);
    for (const id of scope.ids) add.run(id);
  } else if (scope.kind === 'upload') {
    db.prepare(`INSERT INTO ${DOOMED_LEADS} SELECT id FROM leads WHERE import_batch_id = ?`).run(scope.batchId);
  } else {
    db.exec(`INSERT INTO ${DOOMED_LEADS} SELECT id FROM leads`);
  }

  db.exec(
    everything
      ? `INSERT INTO ${DOOMED_REMINDERS} SELECT id FROM reminders`
      : `INSERT INTO ${DOOMED_REMINDERS}
         SELECT id FROM reminders
         WHERE lead_id ${IN_DOOMED}
            OR followup_id IN (SELECT id FROM followups WHERE lead_id ${IN_DOOMED})
            OR meeting_id IN (SELECT id FROM meetings WHERE lead_id ${IN_DOOMED})`,
  );
}

function release(db: Db): void {
  for (const table of [DOOMED_LEADS, DOOMED_REMINDERS]) {
    try {
      db.exec(`DROP TABLE IF EXISTS ${table}`);
    } catch {
      // The connection is going away; nothing to clean.
    }
  }
}

function countLeadScope(db: Db): DeletionCounts {
  return {
    leads: countOf(db, `SELECT COUNT(*) AS n FROM ${DOOMED_LEADS}`),
    calls: countOf(db, `SELECT COUNT(*) AS n FROM call_logs WHERE lead_id ${IN_DOOMED}`),
    followups: countOf(db, `SELECT COUNT(*) AS n FROM followups WHERE lead_id ${IN_DOOMED}`),
    reminders: countOf(db, `SELECT COUNT(*) AS n FROM ${DOOMED_REMINDERS}`),
    meetings: countOf(db, `SELECT COUNT(*) AS n FROM meetings WHERE lead_id ${IN_DOOMED}`),
    activities: countOf(db, `SELECT COUNT(*) AS n FROM activities WHERE lead_id ${IN_DOOMED}`),
  };
}

function countReset(db: Db): ResetCounts {
  return {
    leads: countOf(db, 'SELECT COUNT(*) AS n FROM leads'),
    calls: countOf(db, 'SELECT COUNT(*) AS n FROM call_logs'),
    followups: countOf(db, 'SELECT COUNT(*) AS n FROM followups'),
    reminders: countOf(db, 'SELECT COUNT(*) AS n FROM reminders'),
    meetings: countOf(db, 'SELECT COUNT(*) AS n FROM meetings'),
    activities: countOf(db, 'SELECT COUNT(*) AS n FROM activities'),
    companies: countOf(db, 'SELECT COUNT(*) AS n FROM companies'),
    uploads: countOf(db, 'SELECT COUNT(*) AS n FROM import_batches'),
    savedReports: countOf(db, 'SELECT COUNT(*) AS n FROM daily_reports'),
  };
}

function previewScope(db: Db, scope: Scope): DeletionCounts {
  try {
    collect(db, scope, false);
    return countLeadScope(db);
  } finally {
    release(db);
  }
}

export function previewDeleteLeads(db: Db, ids: number[]): DeletionCounts {
  return previewScope(db, { kind: 'ids', ids });
}

export function previewDeleteUpload(db: Db, batchId: number): DeletionCounts {
  requireUpload(db, batchId);
  return previewScope(db, { kind: 'upload', batchId });
}

export function previewDeleteAllLeads(db: Db): DeletionCounts {
  return previewScope(db, { kind: 'all' });
}

export function previewReset(db: Db): ResetCounts {
  return countReset(db);
}

function requireUpload(db: Db, batchId: number): void {
  if (!db.prepare('SELECT 1 FROM import_batches WHERE id = ?').get(batchId)) {
    throw new AppError('NOT_FOUND', 'That upload is no longer in the list.');
  }
}

/** The automatic backup. If it cannot be made, nothing is deleted. */
function backUpFirst(db: Db, options: DeletionOptions, prefix: string): string {
  try {
    fs.mkdirSync(options.backupDir, { recursive: true });
    return (options.backup ?? createBackup)(db, options.backupDir, (options.now ?? (() => new Date()))(), prefix)
      .filePath;
  } catch (err) {
    throw new AppError(
      'INTERNAL',
      'The automatic backup could not be made, so nothing was deleted. Check the free space on the disk and try again.',
      { cause: err },
    );
  }
}

const setFlag = (db: Db, on: boolean) =>
  db.prepare('UPDATE maintenance_flag SET deleting = ? WHERE id = 1').run(on ? 1 : 0);

/** Runs `work` in one transaction with the maintenance flag set. Everything is undone if it throws. */
function inMaintenance<T>(db: Db, work: () => T): T {
  try {
    return db.transaction(() => {
      setFlag(db, true);
      const result = work();
      setFlag(db, false);
      return result;
    })();
  } finally {
    // A rolled-back transaction already took the flag back; this guards against anything else.
    try {
      if (db.open && !db.inTransaction) setFlag(db, false);
    } catch {
      // The database is unusable; the flag is only ever set inside a transaction.
    }
  }
}

function reminderIds(db: Db): number[] {
  return (db.prepare(`SELECT id FROM ${DOOMED_REMINDERS}`).all() as { id: number }[]).map((r) => r.id);
}

function tellReminders(options: DeletionOptions, ids: number[]): void {
  if (ids.length === 0 || !options.onRemindersRemoved) return;
  try {
    options.onRemindersRemoved(ids);
  } catch (err) {
    options.logError?.('Pending reminder alerts could not be withdrawn', err);
  }
}

const removeRows = (db: Db, sql: string): number => db.prepare(sql).run().changes;

/** Shared by the three lead deletions. */
function deleteScope(db: Db, scope: Scope, options: DeletionOptions, prefix: string, none: string): DeletionResult {
  try {
    collect(db, scope, false);
    const expected = countLeadScope(db);
    if (expected.leads === 0) throw new AppError('NOT_FOUND', none);

    const backupPath = backUpFirst(db, options, prefix);
    const ids = reminderIds(db);
    const removed = inMaintenance(db, () => ({
      reminders: removeRows(db, `DELETE FROM reminders WHERE id IN (SELECT id FROM ${DOOMED_REMINDERS})`),
      followups: removeRows(db, `DELETE FROM followups WHERE lead_id ${IN_DOOMED}`),
      meetings: removeRows(db, `DELETE FROM meetings WHERE lead_id ${IN_DOOMED}`),
      calls: removeRows(db, `DELETE FROM call_logs WHERE lead_id ${IN_DOOMED}`),
      activities: removeRows(db, `DELETE FROM activities WHERE lead_id ${IN_DOOMED}`),
      leads: removeRows(db, `DELETE FROM leads WHERE id ${IN_DOOMED}`),
    }));
    options.logInfo?.(`Deleted ${removed.leads} lead(s) with their history. Backup: ${backupPath}`);
    tellReminders(options, ids);
    return { removed, backupPath };
  } finally {
    release(db);
  }
}

/** Deletes the chosen leads and everything linked to them. Ids that no longer exist are ignored. */
export function deleteLeads(db: Db, ids: number[], options: DeletionOptions): DeletionResult {
  return deleteScope(
    db,
    { kind: 'ids', ids },
    options,
    'before-delete',
    'The selected leads are no longer in the app, so nothing was deleted.',
  );
}

/** Deletes the leads that came from one upload. The upload stays in the list with no leads left. */
export function deleteUploadLeads(db: Db, batchId: number, options: DeletionOptions): DeletionResult {
  requireUpload(db, batchId);
  return deleteScope(
    db,
    { kind: 'upload', batchId },
    options,
    'before-delete',
    'There are no leads from this upload left to delete.',
  );
}

/** Deletes every lead and everything linked to it. Companies, uploads, settings and templates stay. */
export function deleteAllLeads(db: Db, options: DeletionOptions): DeletionResult {
  return deleteScope(db, { kind: 'all' }, options, 'before-delete-all', 'There are no leads to delete.');
}

/**
 * Returns the app to a fresh start. Removes every lead, company, call, activity, follow-up,
 * reminder, meeting, upload record and saved end-of-day summary. Keeps settings (including
 * the status, outcome and category lists) and the email and WhatsApp templates.
 */
export function resetApp(db: Db, options: DeletionOptions): DeletionResult<ResetCounts> {
  try {
    collect(db, { kind: 'all' }, true);
    const backupPath = backUpFirst(db, options, 'before-reset');
    const ids = reminderIds(db);
    const removed = inMaintenance(db, () => {
      const counts: ResetCounts = {
        reminders: removeRows(db, 'DELETE FROM reminders'),
        followups: removeRows(db, 'DELETE FROM followups'),
        meetings: removeRows(db, 'DELETE FROM meetings'),
        calls: removeRows(db, 'DELETE FROM call_logs'),
        activities: removeRows(db, 'DELETE FROM activities'),
        leads: removeRows(db, 'DELETE FROM leads'),
        companies: removeRows(db, 'DELETE FROM companies'),
        uploads: removeRows(db, 'DELETE FROM import_batches'),
        savedReports: removeRows(db, 'DELETE FROM daily_reports'),
      };
      // The next upload is number 1 again, as on a new installation.
      db.prepare("DELETE FROM sqlite_sequence WHERE name = 'import_batches'").run();
      return counts;
    });
    options.logInfo?.(`The app was reset. Backup: ${backupPath}`);
    tellReminders(options, ids);
    return { removed, backupPath };
  } finally {
    release(db);
  }
}
