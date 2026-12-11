import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activitiesForLead } from '../../database/repositories/history.repository';
import { getSetting, setSetting } from '../../database/repositories/settings.repository';
import { addListValue, getLists, removeListValue, renameListValue } from '../../electron/services/settings.service';
import { DEFAULT_SETTINGS } from '../../shared/constants/settings';
import { updateSettingSchema } from '../../shared/schemas/settings';
import { createTestDatabase, insertLead, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

const setStatus = (id: number, status: string) =>
  t.db.prepare('UPDATE leads SET lead_status = ? WHERE id = ?').run(status, id);
const statusOf = (id: number) =>
  (t.db.prepare('SELECT lead_status AS s FROM leads WHERE id = ?').get(id) as { s: string }).s;

describe('editing the value lists', () => {
  it('locks the names the dashboard and reports count', () => {
    const lists = getLists(t.db);
    expect(lists.lead_statuses.filter((e) => e.locked).map((e) => e.value)).toEqual(['New', 'Interested', 'Converted']);
    expect(lists.call_outcomes.every((e) => e.locked)).toBe(true);
    expect(lists.followup_categories.some((e) => e.locked)).toBe(false);

    for (const value of ['New', 'Interested', 'Converted']) {
      expect(() => removeListValue(t.db, { list: 'lead_statuses', value })).toThrow(/cannot be renamed or removed/);
      expect(() => renameListValue(t.db, { list: 'lead_statuses', from: value, to: 'Other' })).toThrow(/cannot be renamed/);
    }
    for (const value of DEFAULT_SETTINGS.call_outcomes) {
      expect(() => removeListValue(t.db, { list: 'call_outcomes', value })).toThrow(/cannot be renamed or removed/);
    }
    expect(getSetting(t.db, 'lead_statuses')).toEqual(DEFAULT_SETTINGS.lead_statuses);
  });

  it('adds, renames and removes custom values', () => {
    addListValue(t.db, { list: 'call_outcomes', value: 'Left voicemail' });
    expect(getLists(t.db).call_outcomes.at(-1)).toEqual({ value: 'Left voicemail', locked: false, used: 0 });
    renameListValue(t.db, { list: 'call_outcomes', from: 'Left voicemail', to: 'Voicemail' });
    expect(getSetting(t.db, 'call_outcomes').at(-1)).toBe('Voicemail');
    removeListValue(t.db, { list: 'call_outcomes', value: 'Voicemail' });
    expect(getSetting(t.db, 'call_outcomes')).toEqual(DEFAULT_SETTINGS.call_outcomes);
  });

  it('refuses a second value with the same name, whatever the capitals', () => {
    expect(() => addListValue(t.db, { list: 'lead_statuses', value: 'new' })).toThrow(/already in the list/);
    expect(() => renameListValue(t.db, { list: 'lead_statuses', from: 'DNP', to: 'CONTACTED' })).toThrow(/already in the list/);
    // Changing only the capitals of one value is allowed.
    renameListValue(t.db, { list: 'lead_statuses', from: 'Contacted', to: 'contacted' });
    expect(getSetting(t.db, 'lead_statuses')).toContain('contacted');
  });

  it('renames a lead status on the leads that have it, and says so on their timeline', () => {
    const id = insertLead(t.db);
    setStatus(id, 'Discussion Ongoing');
    expect(getLists(t.db).lead_statuses.find((e) => e.value === 'Discussion Ongoing')?.used).toBe(1);
    renameListValue(t.db, { list: 'lead_statuses', from: 'Discussion Ongoing', to: 'Negotiating' });
    expect(statusOf(id)).toBe('Negotiating');
    expect(activitiesForLead(t.db, id)[0]?.title).toBe('Status renamed to Negotiating');
  });

  it('keeps records as they are when a value is removed', () => {
    const id = insertLead(t.db);
    setStatus(id, 'Contacted');
    removeListValue(t.db, { list: 'lead_statuses', value: 'Contacted' });
    expect(statusOf(id)).toBe('Contacted');
  });

  it.each([
    ['lead_statuses', 'lead_status', 'DNP', 'Contacted'],
    ['lead_sources', 'lead_source', 'Website', 'Referral'],
  ] as const)('refuses a rename that would merge two groups of leads (%s)', (list, column, from, removed) => {
    const set = (id: number, value: string) => t.db.prepare(`UPDATE leads SET ${column} = ? WHERE id = ?`).run(value, id);
    const get = (id: number) => (t.db.prepare(`SELECT ${column} AS v FROM leads WHERE id = ?`).get(id) as { v: string }).v;
    const first = insertLead(t.db);
    const second = insertLead(t.db);
    set(first, removed);
    set(second, from);
    removeListValue(t.db, { list, value: removed });
    const before = getSetting(t.db, list);

    for (const to of [removed, removed.toUpperCase()]) {
      expect(() => renameListValue(t.db, { list, from, to })).toThrow(/would merge the two groups/);
    }
    expect([get(first), get(second)]).toEqual([removed, from]);
    expect(getSetting(t.db, list)).toEqual(before);

    // With no leads on the value being renamed there is nothing to merge.
    set(second, 'Something else');
    renameListValue(t.db, { list, from, to: removed });
    expect(getSetting(t.db, list)).toContain(removed);
  });

  it('keeps at least one value in a list', () => {
    setSetting(t.db, 'followup_categories', ['Call']);
    expect(() => removeListValue(t.db, { list: 'followup_categories', value: 'Call' })).toThrow(/at least one/);
  });
});

describe('changing a single setting', () => {
  it('accepts only known settings with valid values', () => {
    expect(updateSettingSchema.safeParse({ key: 'date_format', value: 'yyyy-MM-dd' }).success).toBe(true);
    expect(updateSettingSchema.safeParse({ key: 'date_format', value: 'nonsense' }).success).toBe(false);
    expect(updateSettingSchema.safeParse({ key: 'lead_statuses', value: ['Only'] }).success).toBe(false);
    expect(updateSettingSchema.safeParse({ key: 'theme', value: 'dark' }).success).toBe(false);
  });
});
