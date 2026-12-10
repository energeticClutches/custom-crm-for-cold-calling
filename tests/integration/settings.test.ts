import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensureDefaultSettings,
  getAllSettings,
  getSetting,
  setSetting,
} from '../../database/repositories/settings.repository';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../../shared/constants/settings';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

describe('settings repository', () => {
  it('writes every default on first start', () => {
    const count = t.db.prepare('SELECT COUNT(*) AS n FROM settings').get() as { n: number };
    expect(count.n).toBe(SETTING_KEYS.length);
    expect(getAllSettings(t.db)).toEqual(DEFAULT_SETTINGS);
  });

  it('never overwrites a value the user changed', () => {
    setSetting(t.db, 'lead_statuses', ['New', 'Hot', 'Cold']);
    expect(ensureDefaultSettings(t.db)).toBe(0);
    expect(getSetting(t.db, 'lead_statuses')).toEqual(['New', 'Hot', 'Cold']);
  });

  it('adds keys that are missing (e.g. introduced by a newer version)', () => {
    t.db.prepare("DELETE FROM settings WHERE key = 'theme'").run();
    expect(ensureDefaultSettings(t.db)).toBe(1);
    expect(getSetting(t.db, 'theme')).toBe('light');
  });

  it('validates values before saving', () => {
    expect(() => setSetting(t.db, 'theme', 'neon')).toThrow();
    expect(() => setSetting(t.db, 'call_outcomes', [])).toThrow();
    expect(getSetting(t.db, 'theme')).toBe('light');
    expect(setSetting(t.db, 'call_outcomes', ['  DNP  ', 'Connected'])).toEqual(['DNP', 'Connected']);
  });

  it('falls back to the default when a stored value is damaged', () => {
    t.db.prepare(`UPDATE settings SET value = '"purple"' WHERE key = 'theme'`).run();
    t.db.prepare(`UPDATE settings SET value = '[]' WHERE key = 'call_outcomes'`).run();
    const all = getAllSettings(t.db);
    expect(all.theme).toBe('light');
    expect(all.call_outcomes).toEqual(DEFAULT_SETTINGS.call_outcomes);
  });

  it('rejects non-JSON values at the database level', () => {
    expect(() => t.db.prepare(`UPDATE settings SET value = 'not json' WHERE key = 'theme'`).run()).toThrow(/CHECK/);
  });
});
