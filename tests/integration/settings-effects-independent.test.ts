import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSetting, setSetting } from '../../database/repositories/settings.repository';
import { createFollowup, updateFollowup } from '../../electron/services/followups.service';
import { createImportSessions } from '../../electron/services/import/session';
import { createLead, getFilterOptions, getLeadDetail, listLeads, updateLead } from '../../electron/services/leads.service';
import { getDashboard } from '../../electron/services/reports.service';
import { removeListValue, renameListValue } from '../../electron/services/settings.service';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

const NOW = new Date('2026-12-11T10:00:00Z');
let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

function save(input: Parameters<typeof leadInput>[0]): number {
  const result = createLead(t.db, leadInput(input), { allowDuplicate: true });
  if (result.status !== 'saved') throw new Error('not saved');
  return result.id;
}

const filtered = (filter: { status?: string; source?: string }) =>
  listLeads(t.db, {
    filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active', ...filter },
    sort: { key: 'contactName', direction: 'asc' },
    page: 1,
    pageSize: 50,
  }).total;

async function importCsv(content: string) {
  const file = path.join(t.dir, 'leads.csv');
  fs.writeFileSync(file, content);
  const sessions = createImportSessions();
  const info = await sessions.open(file);
  return sessions.run(t.db, {
    token: info.token,
    sheet: info.preview.sheet,
    mapping: info.preview.suggestedMapping,
    duplicateAction: 'skip',
    decisions: [],
  });
}

describe('renaming and removing list values', () => {
  it('moves filters to the new name and leaves the dashboard figures as they were', () => {
    save({ contactName: 'A', mobileNumber: '9000000001', leadStatus: 'Contacted', leadSource: 'Referral' });
    save({ contactName: 'B', mobileNumber: '9000000002', leadStatus: 'Interested', leadSource: 'Referral' });
    save({ contactName: 'C', mobileNumber: '9000000003', leadStatus: 'New', leadSource: 'Website' });
    const before = getDashboard(t.db, NOW).cards;

    renameListValue(t.db, { list: 'lead_statuses', from: 'Contacted', to: 'Spoken to' });
    renameListValue(t.db, { list: 'lead_sources', from: 'Referral', to: 'Word of mouth' });

    expect(getDashboard(t.db, NOW).cards).toEqual(before);
    expect(filtered({ status: 'Spoken to' })).toBe(1);
    expect(filtered({ source: 'Word of mouth' })).toBe(2);
    expect(getFilterOptions(t.db).statuses).not.toContain('Contacted');
    expect(getFilterOptions(t.db).sources).not.toContain('Referral');
  });

  it('keeps a removed value filterable, and its leads editable', () => {
    const id = save({ contactName: 'A', leadStatus: 'Contacted', leadSource: 'Referral' });
    removeListValue(t.db, { list: 'lead_statuses', value: 'Contacted' });
    removeListValue(t.db, { list: 'lead_sources', value: 'Referral' });

    expect(getFilterOptions(t.db).statuses).toContain('Contacted');
    expect(filtered({ status: 'Contacted' })).toBe(1);
    expect(filtered({ source: 'Referral' })).toBe(1);
    const result = updateLead(
      t.db,
      id,
      leadInput({ contactName: 'A edited', leadStatus: 'Contacted', leadSource: 'Referral' }),
      { allowDuplicate: true },
    );
    expect(result.status).toBe('saved');
    expect(getLeadDetail(t.db, id).lead).toMatchObject({ leadStatus: 'Contacted', leadSource: 'Referral' });
  });

  it('lets an existing follow-up keep a category that was removed', () => {
    const leadId = save({ contactName: 'A' });
    const fields = {
      type: 'Email',
      title: 'Send details',
      description: '',
      priority: 'Medium' as const,
      scheduledAt: '2026-12-12T10:00:00.000Z',
      remind: true,
    };
    const { id } = createFollowup(t.db, { ...fields, leadId }, NOW);
    removeListValue(t.db, { list: 'followup_categories', value: 'Email' });
    updateFollowup(t.db, id, { ...fields, title: 'Send details today' }, NOW);
    expect(getLeadDetail(t.db, leadId).followups[0]).toMatchObject({ type: 'Email', title: 'Send details today' });
    expect(() => createFollowup(t.db, { ...fields, leadId }, NOW)).toThrow(/not one of the follow-up types/);
  });
});

describe('locked names through import', () => {
  it('stores them with their exact spelling, so the dashboard counts them', async () => {
    const result = await importCsv(
      'Contact name,Mobile number,Status\r\nA,9000000001,interested\r\nB,9000000002,CONVERTED\r\nC,9000000003,new\r\n',
    );
    expect(result.created).toBe(3);
    expect(filtered({ status: 'Interested' })).toBe(1);
    expect(filtered({ status: 'Converted' })).toBe(1);
    expect(getDashboard(t.db, NOW).cards).toMatchObject({ interestedLeads: 1, newLeads: 1 });
    expect(getSetting(t.db, 'lead_statuses')).not.toContain('interested');
  });

  it('refuses a status that was renamed or removed, without bringing it back', async () => {
    renameListValue(t.db, { list: 'lead_statuses', from: 'Contacted', to: 'Spoken to' });
    removeListValue(t.db, { list: 'lead_statuses', value: 'DNP' });
    const result = await importCsv(
      'Contact name,Mobile number,Status\r\nA,9000000001,Contacted\r\nB,9000000002,DNP\r\nC,9000000003,spoken to\r\n',
    );
    expect(result).toMatchObject({ created: 1, failed: 2 });
    expect(filtered({ status: 'Spoken to' })).toBe(1);
    expect(getSetting(t.db, 'lead_statuses')).not.toContain('Contacted');
  });
});

describe('reminder lead time', () => {
  it('applies to follow-ups saved afterwards and leaves earlier reminders alone', () => {
    const leadId = save({ contactName: 'A' });
    const make = (title: string) =>
      createFollowup(
        t.db,
        { leadId, type: 'Call', title, description: '', priority: 'Medium', scheduledAt: '2026-12-12T10:00:00.000Z', remind: true },
        NOW,
      );
    make('Before');
    setSetting(t.db, 'reminder_lead_time_minutes', 60);
    make('After');
    const rows = t.db.prepare('SELECT title, scheduled_at FROM reminders ORDER BY id').all();
    expect(rows).toEqual([
      { title: 'Before', scheduled_at: '2026-12-12T10:00:00.000Z' },
      { title: 'After', scheduled_at: '2026-12-12T09:00:00.000Z' },
    ]);
  });
});
