import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '../../database';
import { openDatabase } from '../../database/db';
import { getSchemaVersion, runMigrations, SchemaTooNewError } from '../../database/migrate';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '../../database/migrations';
import { getSetting, setSetting } from '../../database/repositories/settings.repository';
import { createTestDatabase, insertLead, type TestDatabase } from '../helpers/test-db';

/** What happens to an existing database when the app starts again. */
let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

const leadCount = (db: TestDatabase['db']) => (db.prepare('SELECT COUNT(*) AS n FROM leads').get() as { n: number }).n;

describe('restarting with an existing database', () => {
  it('keeps changed settings over repeated starts', () => {
    setSetting(t.db, 'lead_statuses', ['New', 'Hot']);
    setSetting(t.db, 'notifications_enabled', false);
    setSetting(t.db, 'reminder_lead_time_minutes', 15);
    t.db.close();

    for (let start = 0; start < 2; start++) {
      const { db } = initializeDatabase(t.file);
      expect(getSetting(db, 'lead_statuses')).toEqual(['New', 'Hot']);
      expect(getSetting(db, 'notifications_enabled')).toBe(false);
      expect(getSetting(db, 'reminder_lead_time_minutes')).toBe(15);
      db.close();
    }
  });

  it('leaves data and schema version alone when an upgrade fails, with a usable safety copy', () => {
    insertLead(t.db);
    const backupDir = path.join(t.dir, 'backups');
    const broken = [
      ...MIGRATIONS,
      {
        version: LATEST_SCHEMA_VERSION + 1,
        name: 'broken',
        up: "UPDATE leads SET contact_name = 'changed'; INSERT INTO missing_table VALUES (1);",
      },
    ];
    expect(() => runMigrations(t.db, { migrations: broken, backupDir })).toThrow();
    expect(getSchemaVersion(t.db)).toBe(LATEST_SCHEMA_VERSION);
    expect(t.db.prepare('SELECT contact_name FROM leads').all()).toEqual([{ contact_name: 'Test Person' }]);

    const copies = fs.readdirSync(backupDir);
    expect(copies).toHaveLength(1);
    const copy = openDatabase(path.join(backupDir, copies[0]!));
    expect(leadCount(copy)).toBe(1);
    copy.close();
  });

  it('refuses a database from a newer version without changing it', () => {
    insertLead(t.db);
    t.db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (99, 'future', 'x')").run();
    t.db.prepare("DELETE FROM settings WHERE key = 'theme'").run();
    t.db.close();

    expect(() => initializeDatabase(t.file, { backupDir: path.join(t.dir, 'backups') })).toThrow(SchemaTooNewError);

    const db = openDatabase(t.file);
    expect(leadCount(db)).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS n FROM settings WHERE key = 'theme'").get()).toEqual({ n: 0 });
    db.close();
  });

  it('refuses a file that is not a database and does not overwrite it', () => {
    const file = path.join(t.dir, 'damaged.db');
    const content = 'this is not a database '.repeat(200);
    fs.writeFileSync(file, content);
    expect(() => initializeDatabase(file)).toThrow(/not a database/);
    expect(fs.readFileSync(file, 'utf8')).toBe(content);
  });
});
