import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initializeDatabase, type Db } from '../../database';
import { openDatabase } from '../../database/db';

export interface TestDatabase {
  db: Db;
  dir: string;
  file: string;
  cleanup: () => void;
}

/** Creates a throw-away folder in the OS temp directory. Refuses any other location. */
export function makeTempDir(prefix = 'ald-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (!path.resolve(dir).startsWith(path.resolve(os.tmpdir()))) {
    throw new Error('Test folders must live in the OS temp directory.');
  }
  return dir;
}

/**
 * A fresh, fully migrated database in its own temp folder. Always call cleanup()
 * (e.g. in afterEach). The real user database is never opened by tests.
 */
export function createTestDatabase(options: { migrate?: boolean } = {}): TestDatabase {
  const dir = makeTempDir();
  const file = path.join(dir, 'test.db');
  const db = options.migrate === false ? openDatabase(file) : initializeDatabase(file).db;
  return {
    db,
    dir,
    file,
    cleanup: () => {
      if (db.open) db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const NOW = '2026-12-10T09:00:00.000Z';

/** Inserts a synthetic company and returns its id. */
export function insertCompany(db: Db, name = 'Example Industries Pvt Ltd'): number {
  return Number(
    db
      .prepare('INSERT INTO companies (company_name, created_at, updated_at) VALUES (?, ?, ?)')
      .run(name, NOW, NOW).lastInsertRowid,
  );
}

/** Inserts a synthetic lead and returns its id. */
export function insertLead(db: Db, overrides: { contactName?: string; companyId?: number | null } = {}): number {
  return Number(
    db
      .prepare(
        `INSERT INTO leads (contact_name, company_id, mobile_number, mobile_normalized, email, email_normalized, created_at, updated_at)
         VALUES (?, ?, '+91 90000 00001', '919000000001', 'test.person@example.com', 'test.person@example.com', ?, ?)`,
      )
      .run(overrides.contactName ?? 'Test Person', overrides.companyId ?? null, NOW, NOW).lastInsertRowid,
  );
}

export { NOW as TEST_NOW };
