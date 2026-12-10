import { nowIso, type Db } from '../db';
import { DEFAULT_SETTINGS, SETTING_KEYS, type SettingKey } from '../../shared/constants/settings';
import { settingSchemas, type Settings } from '../../shared/schemas/settings';

/** Inserts any missing default settings. Existing values are never overwritten. */
export function ensureDefaultSettings(db: Db): number {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
  const now = nowIso();
  let inserted = 0;
  db.transaction(() => {
    for (const key of SETTING_KEYS) {
      inserted += insert.run(key, JSON.stringify(DEFAULT_SETTINGS[key]), now).changes;
    }
  })();
  return inserted;
}

/**
 * Reads every known setting. A stored value that is missing or no longer valid falls
 * back to the default, so a damaged row can never break the app.
 */
export function getAllSettings(db: Db): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const result: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) {
    result[key] = parseSetting(key, stored.get(key));
  }
  return result as Settings;
}

export function getSetting<K extends SettingKey>(db: Db, key: K): Settings[K] {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return parseSetting(key, row?.value) as Settings[K];
}

/** Validates and stores one setting. Throws a ZodError if the value is invalid. */
export function setSetting<K extends SettingKey>(db: Db, key: K, value: unknown): Settings[K] {
  const parsed = settingSchemas[key].parse(value) as Settings[K];
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(parsed), nowIso());
  return parsed;
}

function parseSetting(key: SettingKey, raw: string | undefined): unknown {
  if (raw !== undefined) {
    try {
      const result = settingSchemas[key].safeParse(JSON.parse(raw));
      if (result.success) return result.data;
    } catch {
      // Fall through to the default below.
    }
  }
  return DEFAULT_SETTINGS[key];
}
