import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase, type Db } from '../../database';
import { openDatabase } from '../../database/db';
import { getSchemaVersion, runMigrations } from '../../database/migrate';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '../../database/migrations';
import { createDatabaseSlot, type DatabaseSlot } from '../../database/slot';
import { createBackup, prepareRestore, removeStaged, restoreDatabase } from '../../electron/services/backup.service';
import { createFollowup } from '../../electron/services/followups.service';
import { createReminderEngine } from '../../electron/services/reminder-engine';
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

const restore = () => restoreDatabase({ slot, databasePath, stagingPath, backupDir, now: NOW });

/** A backup holding "Asha", while the live data also holds "Added later". */
function backupThenChange(): string {
  insertLead(slot.db, { contactName: 'Asha' });
  const { filePath } = createBackup(slot.db, folder, NOW);
  insertLead(slot.db, { contactName: 'Added later' });
  return filePath;
}

function namesIn(file: string): string[] {
  const db = openDatabase(file);
  try {
    return names(db);
  } finally {
    db.close();
  }
}

describe('backups from older versions', () => {
  it.each([1, 2, 3])('restores a schema %i backup, upgraded, with its data', (version) => {
    const old = path.join(folder, `v${version}.db`);
    const db = openDatabase(old);
    runMigrations(db, { migrations: MIGRATIONS.slice(0, version) });
    const id = insertLead(db, { contactName: `From version ${version}` });
    db.prepare(
      `INSERT INTO reminders (lead_id, title, reminder_type, scheduled_at, created_at, updated_at)
       VALUES (?, 'Old reminder', 'Call', '2026-12-01T09:00:00.000Z', '', '')`,
    ).run(id);
    db.pragma('journal_mode = DELETE');
    db.close();
    const original = fs.readFileSync(old);

    prepareRestore(old, stagingPath, databasePath);
    restore();

    expect(names(slot.db)).toEqual([`From version ${version}`]);
    expect(getSchemaVersion(slot.db)).toBe(MIGRATIONS.at(-1)!.version);
    // The chosen file itself is never upgraded.
    expect(fs.readFileSync(old).equals(original)).toBe(true);
  });
});

describe('reminders after a restore', () => {
  it('reports restored past reminders as missed and delivers new ones', () => {
    const id = insertLead(slot.db);
    createFollowup(
      slot.db,
      { leadId: id, type: 'Call', title: 'In the backup', description: '', priority: 'Medium', scheduledAt: '2026-12-11T11:00:00.000Z', remind: true },
      NOW,
    );
    const { filePath } = createBackup(slot.db, folder, NOW);

    let clock = new Date('2026-12-12T08:00:00Z');
    const due: string[] = [];
    const missed: string[] = [];
    const errors: unknown[] = [];
    const engine = createReminderEngine({
      db: slot.db,
      now: () => clock,
      timers: { setInterval: () => 1, clearInterval: () => undefined },
      notifier: { due: (r) => due.push(...r.map((x) => x.title)), missed: (r) => missed.push(...r.map((x) => x.title)) },
      logError: (_message, err) => errors.push(err),
    });

    prepareRestore(filePath, stagingPath, databasePath);
    engine.stop();
    restore();
    engine.start();
    expect(missed).toEqual(['In the backup']);

    createFollowup(
      slot.db,
      { leadId: id, type: 'Call', title: 'After the restore', description: '', priority: 'Medium', scheduledAt: '2026-12-12T09:00:00.000Z', remind: true },
      clock,
    );
    clock = new Date('2026-12-12T09:00:01Z');
    engine.tick();
    expect(due).toEqual(['After the restore']);
    expect(errors).toEqual([]);
    engine.stop();
  });
});

describe('the automatic copy made before a restore', () => {
  it('can itself be restored, and a second one does not overwrite it', () => {
    const backup = backupThenChange();
    prepareRestore(backup, stagingPath, databasePath);
    const first = restore().safetyCopyPath;
    expect(names(slot.db)).toEqual(['Asha']);

    prepareRestore(first, stagingPath, databasePath);
    // Same clock, so the same time stamp.
    const second = restore().safetyCopyPath;
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);
    expect(second).not.toBe(first);
    expect(namesIn(first)).toEqual(['Asha', 'Added later']);
    expect(namesIn(second)).toEqual(['Asha']);
  });
});

describe('a restore that fails part way', () => {
  it('changes nothing if the safety copy cannot be written', () => {
    const backup = backupThenChange();
    prepareRestore(backup, stagingPath, databasePath);
    fs.writeFileSync(backupDir, 'a file where the backups folder should be');
    expect(() => restore()).toThrow(/safety copy/);
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);
  });

  it('changes nothing if another program is reading the database', () => {
    const backup = backupThenChange();
    prepareRestore(backup, stagingPath, databasePath);
    const other = openDatabase(databasePath);
    other.exec('BEGIN');
    other.prepare('SELECT COUNT(*) FROM leads').get();
    try {
      expect(() => restore()).toThrow(/could not be restored|could not be reopened/);
    } finally {
      other.exec('COMMIT');
      other.close();
    }
    if (!slot.current.open) slot.replace(initializeDatabase(databasePath).db);
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);
  }, 20_000);

  // KI-21: only a database this restore moved aside may be put back.
  it('does not bring back a leftover from an earlier restore when it fails before the swap', () => {
    insertLead(slot.db, { contactName: 'Very old data' });
    createBackup(slot.db, folder, NOW);
    fs.copyFileSync(path.join(folder, fs.readdirSync(folder)[0]!), `${databasePath}.before-restore`);
    const backup = backupThenChange();
    prepareRestore(backup, stagingPath, databasePath);

    // A simulated failure after the database is closed but before it is moved aside.
    const real = slot.current;
    let failOnce = true;
    const failing: DatabaseSlot = {
      db: slot.db,
      get current() {
        if (!failOnce) return slot.current;
        return {
          pragma: () => undefined,
          close: () => {
            failOnce = false;
            real.close();
            throw new Error('simulated failure');
          },
        } as unknown as Db;
      },
      replace: (next) => slot.replace(next),
    };
    // The app says the data is unchanged.
    expect(() => restoreDatabase({ slot: failing, databasePath, stagingPath, backupDir, now: NOW })).toThrow(
      /Your data is unchanged/,
    );
    expect(names(slot.db)).toEqual(['Very old data', 'Asha', 'Added later']);
  });
});

describe('choosing a file', () => {
  it('leaves the data and the chosen file alone when the backup is from a newer version', () => {
    const backup = backupThenChange();
    const newer = openDatabase(backup);
    newer.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, 'next', '')").run(LATEST_SCHEMA_VERSION + 1);
    newer.pragma('journal_mode = DELETE');
    newer.close();
    const original = fs.readFileSync(backup);
    expect(() => prepareRestore(backup, stagingPath, databasePath)).toThrow(/newer version/);
    expect(fs.readFileSync(backup).equals(original)).toBe(true);
    expect(fs.existsSync(stagingPath)).toBe(false);
    expect(names(slot.db)).toEqual(['Asha', 'Added later']);
  });

  // KI-20: the read-only mark must not be carried over to the working copy. Electron's Node,
  // unlike the one running these tests, cannot delete a read-only file.
  it('accepts a good backup whose file is marked read-only', () => {
    const backup = backupThenChange();
    fs.chmodSync(backup, 0o444);
    try {
      expect(prepareRestore(backup, stagingPath, databasePath).leads).toBe(1);
      expect(fs.statSync(stagingPath).mode & 0o200).not.toBe(0);
      restore();
      expect(names(slot.db)).toEqual(['Asha']);
    } finally {
      fs.chmodSync(backup, 0o666);
    }
  });

  it('replaces a read-only working copy left by an earlier version', () => {
    const backup = backupThenChange();
    fs.writeFileSync(stagingPath, 'left over');
    fs.chmodSync(stagingPath, 0o444);
    expect(prepareRestore(backup, stagingPath, databasePath).leads).toBe(1);
  });

  it('does not throw when a leftover working copy cannot be removed', () => {
    // A folder in its place cannot be deleted as a file.
    fs.mkdirSync(stagingPath);
    const errors: unknown[] = [];
    expect(() => removeStaged(stagingPath, (err) => errors.push(err))).not.toThrow();
    expect(errors).toHaveLength(1);
  });
});

describe('backing up', () => {
  it('leaves a file that already has the same name untouched', () => {
    const first = createBackup(slot.db, folder, NOW).filePath;
    fs.writeFileSync(first, 'something the user put there');
    const second = createBackup(slot.db, folder, NOW).filePath;
    expect(second).not.toBe(first);
    expect(fs.readFileSync(first, 'utf8')).toBe('something the user put there');
  });
});
