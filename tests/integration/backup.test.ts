import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase, type Db } from '../../database';
import { openDatabase } from '../../database/db';
import { runMigrations } from '../../database/migrate';
import { MIGRATIONS } from '../../database/migrations';
import { createDatabaseSlot, type DatabaseSlot } from '../../database/slot';
import {
  createBackup,
  prepareRestore,
  recoverInterruptedRestore,
  restoreDatabase,
} from '../../electron/services/backup.service';
import { insertLead, makeTempDir } from '../helpers/test-db';

const NOW = new Date('2026-12-11T10:00:00Z');
let dir: string;
let folder: string;
let databasePath: string;
let stagingPath: string;
let backupDir: string;
let slot: DatabaseSlot;

beforeEach(() => {
  dir = makeTempDir();
  folder = path.join(dir, 'chosen folder');
  fs.mkdirSync(folder);
  databasePath = path.join(dir, 'app.db');
  stagingPath = path.join(dir, 'restore-staging.db');
  backupDir = path.join(dir, 'backups');
  slot = createDatabaseSlot(initializeDatabase(databasePath).db);
});
afterEach(() => {
  if (slot.current.open) slot.current.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const names = (db: Db) =>
  (db.prepare('SELECT contact_name AS n FROM leads ORDER BY id').all() as { n: string }[]).map((r) => r.n);

const restore = (open?: (file: string) => Db) =>
  restoreDatabase({ slot, databasePath, stagingPath, backupDir, now: NOW, open });

describe('backup', () => {
  it('writes one complete file into the chosen folder, including changes still in the journal', () => {
    insertLead(slot.db, { contactName: 'Asha' });
    const { filePath } = createBackup(slot.db, folder, NOW);
    expect(path.dirname(filePath)).toBe(folder);
    expect(fs.readdirSync(folder)).toEqual([path.basename(filePath)]);
    const copy = openDatabase(filePath);
    expect(names(copy)).toEqual(['Asha']);
    copy.close();
  });

  it('never overwrites an earlier backup', () => {
    const first = createBackup(slot.db, folder, NOW).filePath;
    insertLead(slot.db);
    const second = createBackup(slot.db, folder, NOW).filePath;
    expect(second).not.toBe(first);
    expect(fs.readdirSync(folder)).toHaveLength(2);
  });

  it('says so plainly when the folder cannot be written', () => {
    expect(() => createBackup(slot.db, path.join(dir, 'no', 'such', 'folder'), NOW)).toThrow(/could not be saved there/);
  });
});

describe('restore', () => {
  it('brings back the backed-up data and keeps a copy of what it replaced', () => {
    insertLead(slot.db, { contactName: 'Asha' });
    const { filePath } = createBackup(slot.db, folder, NOW);
    insertLead(slot.db, { contactName: 'Added later' });
    const original = fs.readFileSync(filePath);

    const preview = prepareRestore(filePath, stagingPath, databasePath);
    expect(preview).toMatchObject({ filePath, leads: 1, calls: 0 });
    // Checking changes nothing.
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);

    const db = slot.db;
    const { safetyCopyPath } = restore();
    expect(names(db)).toEqual(['Asha']);
    expect(fs.readFileSync(filePath).equals(original)).toBe(true);
    const safety = openDatabase(safetyCopyPath);
    expect(names(safety)).toEqual(['Asha', 'Added later']);
    safety.close();
    expect(fs.existsSync(stagingPath)).toBe(false);
    expect(fs.existsSync(`${databasePath}.before-restore`)).toBe(false);

    // The same handle keeps working, and the data survives a restart.
    insertLead(db, { contactName: 'After restore' });
    slot.current.close();
    slot.replace(initializeDatabase(databasePath).db);
    expect(names(db)).toEqual(['Asha', 'After restore']);
  });

  it('puts the previous data back if the restored database cannot be opened', () => {
    insertLead(slot.db, { contactName: 'Asha' });
    const { filePath } = createBackup(slot.db, folder, NOW);
    insertLead(slot.db, { contactName: 'Added later' });
    prepareRestore(filePath, stagingPath, databasePath);

    expect(() =>
      restore(() => {
        throw new Error('simulated failure');
      }),
    ).toThrow(/Your data is unchanged/);
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);
    insertLead(slot.db, { contactName: 'Still writable' });
    expect(names(slot.db)).toHaveLength(3);
  });

  it('upgrades a backup made by an older version', () => {
    const old = path.join(folder, 'old.db');
    const db = openDatabase(old);
    runMigrations(db, { migrations: MIGRATIONS.slice(0, 1) });
    insertLead(db, { contactName: 'From version 1' });
    db.pragma('journal_mode = DELETE');
    db.close();

    prepareRestore(old, stagingPath, databasePath);
    restore();
    expect(names(slot.db)).toEqual(['From version 1']);
  });

  it.each([
    ['a text file', () => Buffer.from('name,phone\nAsha,123\n')],
    ['an empty file', () => Buffer.alloc(0)],
    ['a damaged database', () => Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(4000, 7)])],
  ])('refuses %s and leaves the data alone', (_name, content) => {
    insertLead(slot.db, { contactName: 'Asha' });
    const file = path.join(folder, 'bad.db');
    fs.writeFileSync(file, content());
    expect(() => prepareRestore(file, stagingPath, databasePath)).toThrow(/not a usable AI Lead Desk backup/);
    expect(fs.existsSync(stagingPath)).toBe(false);
    expect(names(slot.db)).toEqual(['Asha']);
  });

  it('refuses a backup cut short', () => {
    for (let i = 0; i < 200; i++) insertLead(slot.db, { contactName: `Person ${i}` });
    const { filePath } = createBackup(slot.db, folder, NOW);
    const bytes = fs.readFileSync(filePath);
    fs.writeFileSync(filePath, bytes.subarray(0, Math.floor(bytes.length / 2)));
    expect(() => prepareRestore(filePath, stagingPath, databasePath)).toThrow(/not a usable/);
  });

  it("refuses another program's database, a newer version's backup and the live database", () => {
    const other = path.join(folder, 'other.db');
    const foreign = openDatabase(other);
    foreign.exec('CREATE TABLE things (id INTEGER)');
    foreign.pragma('journal_mode = DELETE');
    foreign.close();
    expect(() => prepareRestore(other, stagingPath, databasePath)).toThrow(/not a usable/);

    const { filePath } = createBackup(slot.db, folder, NOW);
    const newer = openDatabase(filePath);
    newer.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (999, 'future', '')").run();
    newer.pragma('journal_mode = DELETE');
    newer.close();
    expect(() => prepareRestore(filePath, stagingPath, databasePath)).toThrow(/newer version/);

    expect(() => prepareRestore(databasePath, stagingPath, databasePath)).toThrow(/using now/);
  });

  it('does nothing without a checked file', () => {
    expect(() => restore()).toThrow(/Choose the file again/);
    expect(fs.existsSync(backupDir)).toBe(false);
  });
});

describe('a restore interrupted by the app stopping', () => {
  it('puts the previous database back instead of starting an empty one', () => {
    insertLead(slot.db, { contactName: 'Asha' });
    slot.current.close();
    fs.renameSync(databasePath, `${databasePath}.before-restore`);
    expect(recoverInterruptedRestore(databasePath)).toBe(true);
    slot.replace(initializeDatabase(databasePath).db);
    expect(names(slot.db)).toEqual(['Asha']);
  });

  it('leaves an existing database alone', () => {
    fs.writeFileSync(`${databasePath}.before-restore`, 'stale');
    expect(recoverInterruptedRestore(databasePath)).toBe(false);
  });
});
