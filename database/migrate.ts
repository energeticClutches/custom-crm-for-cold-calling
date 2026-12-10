import fs from 'node:fs';
import path from 'node:path';
import { nowIso, type Db } from './db';
import { MIGRATIONS, type Migration } from './migrations';

export interface MigrationResult {
  previousVersion: number;
  currentVersion: number;
  applied: number[];
  /** Path of the safety copy taken before migrating an existing database, if any. */
  backupPath: string | null;
}

export interface MigrateOptions {
  migrations?: readonly Migration[];
  /**
   * Folder for a safety copy taken before migrating a database that already has data.
   * Omit to skip the copy (fresh databases never need one).
   */
  backupDir?: string;
}

export class SchemaTooNewError extends Error {
  constructor(dbVersion: number, appVersion: number) {
    super(
      `This database was created by a newer version of the app (schema ${dbVersion}, app supports ${appVersion}). ` +
        'Update the app before opening it.',
    );
    this.name = 'SchemaTooNewError';
  }
}

function ensureMigrationsTable(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     INTEGER PRIMARY KEY,
      name        TEXT NOT NULL,
      applied_at  TEXT NOT NULL
    );
  `);
}

export function getSchemaVersion(db: Db): number {
  ensureMigrationsTable(db);
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null };
  return row.v ?? 0;
}

function validateMigrationList(migrations: readonly Migration[]): void {
  let last = 0;
  for (const m of migrations) {
    if (!Number.isInteger(m.version) || m.version <= last) {
      throw new Error(`Migration versions must be increasing integers (problem at "${m.name}").`);
    }
    last = m.version;
  }
}

function backupBeforeMigrate(db: Db, backupDir: string, fromVersion: number): string {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = nowIso().replace(/[:.]/g, '-');
  const target = path.join(backupDir, `pre-migration-v${fromVersion}-${stamp}.db`);
  // VACUUM INTO writes a consistent, compact copy without closing the connection.
  db.prepare('VACUUM INTO ?').run(target);
  return target;
}

/**
 * Applies pending migrations in order. Each migration and its bookkeeping row run in
 * one transaction, so a failure leaves the database exactly as it was.
 */
export function runMigrations(db: Db, options: MigrateOptions = {}): MigrationResult {
  const migrations = options.migrations ?? MIGRATIONS;
  validateMigrationList(migrations);
  ensureMigrationsTable(db);

  const previousVersion = getSchemaVersion(db);
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (previousVersion > latest) {
    throw new SchemaTooNewError(previousVersion, latest);
  }

  const pending = migrations.filter((m) => m.version > previousVersion);
  let backupPath: string | null = null;
  if (pending.length > 0 && previousVersion > 0 && options.backupDir) {
    backupPath = backupBeforeMigrate(db, options.backupDir, previousVersion);
  }

  const record = db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)');
  const applied: number[] = [];
  for (const migration of pending) {
    db.transaction(() => {
      db.exec(migration.up);
      record.run(migration.version, migration.name, nowIso());
    })();
    applied.push(migration.version);
  }

  const fkProblems = db.pragma('foreign_key_check') as unknown[];
  if (fkProblems.length > 0) {
    throw new Error(`Foreign key check failed after migration (${fkProblems.length} problem rows).`);
  }

  return { previousVersion, currentVersion: getSchemaVersion(db), applied, backupPath };
}
