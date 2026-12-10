import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase, insertLead, TEST_NOW, type TestDatabase } from '../helpers/test-db';

/**
 * History must survive "INSERT OR REPLACE", which deletes the old row behind the scenes.
 * The delete triggers fire for REPLACE only because every connection sets
 * PRAGMA recursive_triggers = ON (database/db.ts).
 */
let t: TestDatabase;
let lead: number;
beforeEach(() => {
  t = createTestDatabase();
  lead = insertLead(t.db);
});
afterEach(() => t.cleanup());

describe('history cannot be overwritten with REPLACE', () => {
  it('rejects replacing an activity', () => {
    const sql = `INSERT OR REPLACE INTO activities (id, lead_id, activity_type, activity_title, activity_datetime, created_at)
                 VALUES (1, ?, 'Call', ?, ?, ?)`;
    t.db.prepare(sql).run(lead, 'Original', TEST_NOW, TEST_NOW);
    expect(() => t.db.prepare(sql).run(lead, 'Rewritten', TEST_NOW, TEST_NOW)).toThrow(/append-only/);
  });

  it('rejects replacing a call record', () => {
    const sql = `INSERT OR REPLACE INTO call_logs (id, lead_id, call_datetime, call_outcome, created_at, updated_at)
                 VALUES (1, ?, ?, ?, ?, ?)`;
    t.db.prepare(sql).run(lead, TEST_NOW, 'DNP', TEST_NOW, TEST_NOW);
    expect(() => t.db.prepare(sql).run(lead, TEST_NOW, 'Connected', TEST_NOW, TEST_NOW)).toThrow(/cannot be deleted/);
  });

  it('rejects replacing a lead that has no history yet', () => {
    expect(() =>
      t.db
        .prepare("INSERT OR REPLACE INTO leads (id, contact_name, created_at, updated_at) VALUES (?, 'Someone Else', ?, ?)")
        .run(lead, TEST_NOW, TEST_NOW),
    ).toThrow(/archive/i);
  });

  it('rejects changing an activity through an upsert', () => {
    const insert = `INSERT INTO activities (id, lead_id, activity_type, activity_title, activity_datetime, created_at)
                    VALUES (1, ?, 'Call', 'Original', ?, ?)`;
    t.db.prepare(insert).run(lead, TEST_NOW, TEST_NOW);
    expect(() =>
      t.db.prepare(`${insert} ON CONFLICT (id) DO UPDATE SET activity_title = 'Rewritten'`).run(lead, TEST_NOW, TEST_NOW),
    ).toThrow(/append-only/);
  });
});
