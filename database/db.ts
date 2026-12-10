import Database from 'better-sqlite3';

export type Db = Database.Database;

/**
 * Opens (or creates) a SQLite database with the settings every connection must have:
 * WAL journal, enforced foreign keys, recursive triggers and a busy timeout. Throws if foreign keys
 * could not be turned on, because data integrity depends on them.
 */
export function openDatabase(filePath: string): Db {
  const db = new Database(filePath);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('foreign_keys = ON');
    // Without this, INSERT OR REPLACE deletes the old row without firing the delete triggers
    // that protect leads, call records and activity history.
    db.pragma('recursive_triggers = ON');
    db.pragma('busy_timeout = 5000');
    // For queries only: never use it in the schema, which other SQLite tools must be able to read.
    db.function('fold_case', { deterministic: true }, (value) => (typeof value === 'string' ? foldCase(value) : value));
    const fk = db.pragma('foreign_keys', { simple: true });
    if (fk !== 1) {
      throw new Error('SQLite foreign key enforcement could not be enabled.');
    }
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

/** Lower case in every alphabet. SQLite's LIKE ignores case for A-Z only. */
export function foldCase(value: string): string {
  return value.normalize('NFC').toLowerCase();
}

/** Escapes %, _ and \\ so user text is matched literally by LIKE ... ESCAPE '\\'. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function getSqliteVersion(db: Db): string {
  const row = db.prepare('SELECT sqlite_version() AS v').get() as { v: string };
  return row.v;
}
