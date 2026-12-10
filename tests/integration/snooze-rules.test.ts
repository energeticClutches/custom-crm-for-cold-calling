import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../database/db';
import { createFollowup, snoozeFollowup } from '../../electron/services/followups.service';
import { createLead } from '../../electron/services/leads.service';
import { createReminder, listReminders, snoozeReminder } from '../../electron/services/reminders.service';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/** KI-15: only a reminder that has come due can be snoozed. */

let t: TestDatabase;
let db: Db;
const NOW = new Date(2026, 11, 10, 10, 0);
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const stored = () =>
  listReminders(db, { tab: 'all', leadId: null, search: '', type: '', page: 1, pageSize: 25 }, NOW).items[0]!;

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
});
afterEach(() => t.cleanup());

describe('snoozing', () => {
  it('is refused before the reminder is due, and leaves its time alone', () => {
    const { id } = createReminder(
      db,
      { leadId: null, type: 'Custom', title: 'Later', description: '', at: later(24 * 60).toISOString() },
      NOW,
    );
    expect(() => snoozeReminder(db, { id, option: '10m' }, NOW)).toThrow('not due yet');
    expect(stored()).toMatchObject({ state: 'Upcoming', dueAt: later(24 * 60).toISOString(), snoozedUntil: null });
  });

  it('is refused for a follow-up that is not due, and while already snoozed', () => {
    const lead = createLead(db, leadInput(), { allowDuplicate: false });
    if (lead.status !== 'saved') throw new Error('lead not saved');
    const { id } = createFollowup(
      db,
      {
        leadId: lead.id,
        type: 'Call',
        title: 'Call back',
        description: '',
        scheduledAt: later(60).toISOString(),
        priority: 'Medium',
        remind: true,
      },
      NOW,
    );
    expect(() => snoozeFollowup(db, { id, option: '10m' }, NOW)).toThrow('not due yet');

    snoozeFollowup(db, { id, option: '10m' }, later(60));
    expect(() => snoozeFollowup(db, { id, option: '1h' }, later(61))).toThrow('not due yet');
    // Due again once the snooze runs out, and overdue the next day.
    expect(() => snoozeFollowup(db, { id, option: '10m' }, later(70))).not.toThrow();
    expect(() => snoozeFollowup(db, { id, option: '10m' }, later(48 * 60))).not.toThrow();
  });
});
