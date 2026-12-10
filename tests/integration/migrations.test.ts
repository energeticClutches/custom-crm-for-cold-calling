import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '../../database';
import { getSchemaVersion, runMigrations, SchemaTooNewError } from '../../database/migrate';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '../../database/migrations';
import { createTestDatabase, insertLead, makeTempDir, type TestDatabase } from '../helpers/test-db';

const TABLES = [
  'activities',
  'call_logs',
  'companies',
  'daily_reports',
  'email_templates',
  'followups',
  'leads',
  'meetings',
  'reminders',
  'schema_migrations',
  'settings',
  'whatsapp_templates',
];

const INDEXES = [
  'idx_leads_company',
  'idx_leads_status',
  'idx_leads_mobile_normalized',
  'idx_leads_email_normalized',
  'idx_leads_next_followup',
  'idx_call_logs_lead_datetime',
  'idx_call_logs_datetime',
  'idx_followups_status_scheduled',
  'idx_reminders_status_scheduled',
  'idx_meetings_datetime',
  'idx_activities_lead_datetime',
  'idx_activities_datetime',
  'ux_reminders_followup',
  'ux_reminders_meeting',
];

let t: TestDatabase | null = null;
const cleanups: (() => void)[] = [];
afterEach(() => {
  // Last registered runs first, so connections close before their folders are removed.
  while (cleanups.length) cleanups.pop()?.();
  t?.cleanup();
  t = null;
});

describe('migrations', () => {
  it('create every table and index on a fresh database', () => {
    t = createTestDatabase();
    const names = (type: string) =>
      (t!.db.prepare('SELECT name FROM sqlite_master WHERE type = ?').all(type) as { name: string }[]).map((r) => r.name);
    expect(names('table')).toEqual(expect.arrayContaining(TABLES));
    expect(names('index')).toEqual(expect.arrayContaining(INDEXES));
    expect(getSchemaVersion(t.db)).toBe(LATEST_SCHEMA_VERSION);
  });

  it('record each migration once and are safe to run again', () => {
    t = createTestDatabase();
    const again = runMigrations(t.db);
    expect(again.applied).toEqual([]);
    expect(again.previousVersion).toBe(LATEST_SCHEMA_VERSION);
    const rows = t.db.prepare('SELECT version, name FROM schema_migrations ORDER BY version').all();
    expect(rows).toEqual(MIGRATIONS.map((m) => ({ version: m.version, name: m.name })));
  });

  it('turn on WAL and foreign keys for every connection', () => {
    t = createTestDatabase();
    expect(t.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(t.db.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('keep data when the database is reopened', () => {
    t = createTestDatabase();
    const id = insertLead(t.db, { contactName: 'Persisted Person' });
    t.db.close();
    const reopened = initializeDatabase(t.file);
    cleanups.push(() => reopened.db.close());
    expect(reopened.migration.applied).toEqual([]);
    expect(reopened.db.prepare('SELECT contact_name FROM leads WHERE id = ?').get(id)).toEqual({
      contact_name: 'Persisted Person',
    });
  });

  it('roll back a failing migration completely', () => {
    t = createTestDatabase({ migrate: false });
    const broken = [
      ...MIGRATIONS,
      { version: 999, name: 'broken', up: 'CREATE TABLE half_done (id INTEGER); INSERT INTO nope VALUES (1);' },
    ];
    expect(() => runMigrations(t!.db, { migrations: broken })).toThrow();
    const tables = (t.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(
      (r) => r.name,
    );
    expect(tables).not.toContain('half_done');
    expect(getSchemaVersion(t.db)).toBe(LATEST_SCHEMA_VERSION);
  });

  it('take a safety copy before migrating a database that already has data', () => {
    t = createTestDatabase();
    insertLead(t.db);
    const backupDir = path.join(t.dir, 'backups');
    const next = [...MIGRATIONS, { version: LATEST_SCHEMA_VERSION + 1, name: 'add_test_col', up: 'ALTER TABLE leads ADD COLUMN test_col TEXT;' }];
    const result = runMigrations(t.db, { migrations: next, backupDir });
    expect(result.applied).toEqual([LATEST_SCHEMA_VERSION + 1]);
    expect(result.backupPath).not.toBeNull();
    expect(fs.existsSync(result.backupPath!)).toBe(true);

    const copy = initializeDatabase(result.backupPath!);
    cleanups.push(() => copy.db.close());
    expect(copy.db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 1 });
  });

  it('do not take a safety copy for a brand-new database', () => {
    const dir = makeTempDir();
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const fresh = initializeDatabase(path.join(dir, 'fresh.db'), { backupDir: path.join(dir, 'backups') });
    cleanups.push(() => fresh.db.close());
    expect(fresh.migration.backupPath).toBeNull();
    expect(fs.existsSync(path.join(dir, 'backups'))).toBe(false);
  });

  it('refuse to open a database from a newer app version', () => {
    t = createTestDatabase();
    t.db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (9999, 'future', 'x')").run();
    expect(() => runMigrations(t!.db)).toThrow(SchemaTooNewError);
  });

  it('reject a migration list that is out of order', () => {
    t = createTestDatabase({ migrate: false });
    const bad = [
      { version: 2, name: 'b', up: '' },
      { version: 1, name: 'a', up: '' },
    ];
    expect(() => runMigrations(t!.db, { migrations: bad })).toThrow(/increasing/);
  });
});
