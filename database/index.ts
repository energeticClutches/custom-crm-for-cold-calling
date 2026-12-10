import { openDatabase, type Db } from './db';
import { runMigrations, type MigrationResult } from './migrate';
import { ensureDefaultSettings } from './repositories/settings.repository';

export interface InitializedDatabase {
  db: Db;
  migration: MigrationResult;
}

/** Opens the database file, applies pending migrations and writes missing default settings. */
export function initializeDatabase(filePath: string, options: { backupDir?: string } = {}): InitializedDatabase {
  const db = openDatabase(filePath);
  try {
    const migration = runMigrations(db, { backupDir: options.backupDir });
    ensureDefaultSettings(db);
    return { db, migration };
  } catch (err) {
    db.close();
    throw err;
  }
}

export { openDatabase, type Db } from './db';
