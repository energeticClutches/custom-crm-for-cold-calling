import fs from 'node:fs';
import path from 'node:path';
import { initializeDatabase } from '../../database';
import { openDatabase, type Db } from '../../database/db';
import { getSchemaVersion, runMigrations, SchemaTooNewError } from '../../database/migrate';
import type { DatabaseSlot } from '../../database/slot';
import type { BackupPreview, RestoreResult } from '../../shared/types/settings';
import { AppError } from '../ipc/errors';

/**
 * Backup and restore. A backup is one SQLite file. Restoring checks a copy of it, keeps a
 * copy of the current database, swaps the files and checks again; if anything goes wrong
 * the previous database is put back.
 */

const REQUIRED_TABLES = [
  'schema_migrations',
  'settings',
  'companies',
  'leads',
  'call_logs',
  'followups',
  'reminders',
  'meetings',
  'activities',
  'daily_reports',
];

const NOT_A_BACKUP = 'This file is not a usable AI Lead Desk backup. It may be damaged, or be a different kind of file.';

/** Where the previous database waits while a restore is being checked. */
const asidePath = (databasePath: string) => `${databasePath}.before-restore`;
const sidecars = (databasePath: string) => [`${databasePath}-wal`, `${databasePath}-shm`];

function stamp(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-` +
    `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  );
}

/** A file name in the folder that nothing uses yet, so nothing is ever overwritten. */
function unusedPath(folder: string, base: string): string {
  for (let n = 1; ; n++) {
    const candidate = path.join(folder, n === 1 ? `${base}.db` : `${base}-${n}.db`);
    if (!fs.existsSync(candidate)) return candidate;
  }
}

/** Throws unless SQLite finds the whole database sound. */
export function checkIntegrity(db: Db): void {
  const result = db.pragma('integrity_check') as { integrity_check: string }[];
  if (result.length !== 1 || result[0]!.integrity_check !== 'ok') {
    throw new Error(`Integrity check failed: ${result.slice(0, 3).map((r) => r.integrity_check).join('; ')}`);
  }
  const broken = db.pragma('foreign_key_check') as unknown[];
  if (broken.length > 0) throw new Error(`Foreign key check failed (${broken.length} rows).`);
}

/** Writes a consistent single-file copy of the open database and checks it. */
function writeCopy(db: Db, target: string): void {
  db.prepare('VACUUM INTO ?').run(target);
  const copy = openDatabase(target);
  try {
    checkIntegrity(copy);
    copy.pragma('journal_mode = DELETE');
  } finally {
    copy.close();
  }
}

/** `prefix` names the file; deletions use their own so their safety copies are easy to tell apart. */
export function createBackup(
  db: Db,
  folder: string,
  now: Date,
  prefix = 'ai-lead-desk-backup',
): { filePath: string } {
  let target = '';
  try {
    target = unusedPath(folder, `${prefix}-${stamp(now)}`);
    writeCopy(db, target);
  } catch (err) {
    if (target) fs.rmSync(target, { force: true });
    throw new AppError('INTERNAL', 'The backup could not be saved there. Check the disk space, or choose another folder.', {
      cause: err,
    });
  }
  return { filePath: target };
}

function isSqliteFile(filePath: string): boolean {
  const header = Buffer.alloc(16);
  const file = fs.openSync(filePath, 'r');
  try {
    fs.readSync(file, header, 0, 16, 0);
  } finally {
    fs.closeSync(file);
  }
  return header.toString('latin1') === 'SQLite format 3\0';
}

const count = (db: Db, table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

/** A copied file keeps the read-only mark of its source, and Electron cannot delete such a file. */
const makeWritable = (file: string) => fs.chmodSync(file, 0o666);

/**
 * Deletes the working copy, even one marked read-only. Never throws: a leftover must not
 * stop the app starting or hide the result of a restore.
 */
export function removeStaged(stagingPath: string, onError: (err: unknown) => void = () => undefined): void {
  for (const file of [stagingPath, ...sidecars(stagingPath)]) {
    try {
      if (!fs.existsSync(file)) continue;
      makeWritable(file);
      fs.rmSync(file, { force: true });
    } catch (err) {
      onError(err);
    }
  }
}

/**
 * Checks a backup file without touching it or the current data. Leaves a verified copy
 * (brought up to the current schema) at `stagingPath`, ready to be restored.
 */
export function prepareRestore(sourcePath: string, stagingPath: string, databasePath: string): Omit<BackupPreview, 'token'> {
  if (path.resolve(sourcePath).toLowerCase() === path.resolve(databasePath).toLowerCase()) {
    throw new AppError('VALIDATION', 'That is the database the app is using now. Choose a backup file.');
  }
  removeStaged(stagingPath);
  let copy: Db | null = null;
  try {
    const stats = fs.statSync(sourcePath);
    if (!stats.isFile() || !isSqliteFile(sourcePath)) throw new AppError('VALIDATION', NOT_A_BACKUP);
    const wal = `${sourcePath}-wal`;
    if (fs.existsSync(wal) && fs.statSync(wal).size > 0) {
      throw new AppError('VALIDATION', 'That database is still in use, so it is incomplete. Choose a backup file.');
    }
    fs.copyFileSync(sourcePath, stagingPath);
    makeWritable(stagingPath);
    copy = openDatabase(stagingPath);
    checkIntegrity(copy);
    const tables = new Set(
      (copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name),
    );
    if (REQUIRED_TABLES.some((t) => !tables.has(t)) || getSchemaVersion(copy) < 1) {
      throw new AppError('VALIDATION', NOT_A_BACKUP);
    }
    // Upgrading the copy now means a backup that cannot be upgraded is refused before anything changes.
    runMigrations(copy);
    checkIntegrity(copy);
    const preview = {
      filePath: sourcePath,
      savedAt: stats.mtime.toISOString(),
      leads: count(copy, 'leads'),
      calls: count(copy, 'call_logs'),
      followups: count(copy, 'followups'),
      meetings: count(copy, 'meetings'),
    };
    copy.pragma('journal_mode = DELETE');
    copy.close();
    return preview;
  } catch (err) {
    if (copy?.open) copy.close();
    removeStaged(stagingPath);
    if (err instanceof AppError) throw err;
    if (err instanceof SchemaTooNewError) {
      throw new AppError('VALIDATION', 'This backup was made by a newer version of the app. Update the app, then restore it.');
    }
    throw new AppError('VALIDATION', NOT_A_BACKUP, { cause: err });
  }
}

export interface RestoreOptions {
  slot: DatabaseSlot;
  databasePath: string;
  /** The copy made by prepareRestore. It must be on the same disk as the database. */
  stagingPath: string;
  backupDir: string;
  now: Date;
  /** Replaced by tests to make the restored database fail to open. */
  open?: (filePath: string) => Db;
}

/** Replaces the current database with the prepared copy. All or nothing. */
export function restoreDatabase(options: RestoreOptions): RestoreResult {
  const { slot, databasePath, stagingPath, backupDir } = options;
  const reopen = () => initializeDatabase(databasePath, { backupDir }).db;
  const open = options.open ?? reopen;
  if (!fs.existsSync(stagingPath)) {
    throw new AppError('CONFLICT', 'The chosen backup is no longer ready. Choose the file again.');
  }

  let safetyCopyPath: string;
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    safetyCopyPath = unusedPath(backupDir, `pre-restore-${stamp(options.now)}`);
    writeCopy(slot.db, safetyCopyPath);
  } catch (err) {
    throw new AppError('INTERNAL', 'A safety copy of your current data could not be made, so nothing was restored.', {
      cause: err,
    });
  }

  const aside = asidePath(databasePath);
  let restored: Db | null = null;
  // A file left at `aside` by an earlier restore is old data and must never be put back.
  let movedAside = false;
  try {
    // Everything must be in the main file before it is moved.
    slot.current.pragma('wal_checkpoint(TRUNCATE)');
    slot.current.close();
    const wal = `${databasePath}-wal`;
    if (fs.existsSync(wal) && fs.statSync(wal).size > 0) throw new Error('Another program has the database open.');
    for (const file of sidecars(databasePath)) fs.rmSync(file, { force: true });
    fs.rmSync(aside, { force: true });
    fs.renameSync(databasePath, aside);
    movedAside = true;
    fs.renameSync(stagingPath, databasePath);
    restored = open(databasePath);
    checkIntegrity(restored);
    slot.replace(restored);
  } catch (err) {
    try {
      if (restored?.open) restored.close();
      if (movedAside) {
        for (const file of [databasePath, ...sidecars(databasePath)]) fs.rmSync(file, { force: true });
        fs.renameSync(aside, databasePath);
      }
      if (!slot.current.open) slot.replace(reopen());
    } catch (rollbackError) {
      throw new AppError(
        'INTERNAL',
        `The restore failed and your data could not be reopened. Close the app and open it again. A copy of your data is at ${safetyCopyPath}`,
        { cause: new AggregateError([err, rollbackError]) },
      );
    }
    throw new AppError(
      'INTERNAL',
      'The backup could not be restored. Your data is unchanged. If another program has the database open, close it and try again.',
      { cause: err },
    );
  }
  fs.rmSync(aside, { force: true });
  return { safetyCopyPath };
}

/**
 * Called before the database is opened. If the app stopped in the middle of a restore and
 * there is no database, the previous one is put back instead of starting an empty one.
 */
export function recoverInterruptedRestore(databasePath: string): boolean {
  const aside = asidePath(databasePath);
  if (fs.existsSync(databasePath) || !fs.existsSync(aside)) return false;
  fs.renameSync(aside, databasePath);
  return true;
}
