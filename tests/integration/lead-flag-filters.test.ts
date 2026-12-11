/** Added by the final audit: lead list filters for DNP, follow-ups, overdue and meetings, combinable with each other and with status. */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createLead, listLeads, setLeadStatus } from '../../electron/services/leads.service';
import type { LeadFilter } from '../../shared/schemas/lead';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

const T = '2026-01-01T00:00:00.000Z';
const past = new Date(Date.now() - 3600_000).toISOString();
const future = new Date(Date.now() + 3600_000).toISOString();

function save(name: string): number {
  const r = createLead(t.db, leadInput({ contactName: name }), { allowDuplicate: true });
  if (r.status !== 'saved') throw new Error('not saved');
  return r.id;
}
const call = (lead: number, outcome: string) =>
  t.db
    .prepare('INSERT INTO call_logs (lead_id, call_datetime, call_outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(lead, T, outcome, T, T);
const followup = (lead: number, at: string, status = 'Pending') =>
  t.db
    .prepare(
      "INSERT INTO followups (lead_id, followup_type, title, scheduled_at, status, created_at, updated_at) VALUES (?, 'Call', 'x', ?, ?, ?, ?)",
    )
    .run(lead, at, status, T, T);
const meeting = (lead: number, status: string) =>
  t.db
    .prepare('INSERT INTO meetings (lead_id, meeting_title, meeting_datetime, meeting_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(lead, 'm', future, status, T, T);

const names = (filter: Partial<LeadFilter>) =>
  listLeads(t.db, {
    filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active', ...filter },
    sort: { key: 'contactName', direction: 'asc' },
    page: 1,
    pageSize: 50,
  }).items.map((l) => l.contactName);

it('filters by DNP, pending and overdue follow-ups and open meetings, combined with each other and status', () => {
  const a = save('A dnp overdue');
  const b = save('B dnp pending');
  const c = save('C meeting');
  const d = save('D closed things');
  call(a, 'DNP');
  call(b, 'DNP');
  call(c, 'Connected');
  call(d, 'Busy');
  followup(a, past);
  followup(b, future);
  followup(d, past, 'Completed');
  meeting(c, 'Rescheduled');
  meeting(d, 'Cancelled');
  setLeadStatus(t.db, [a, d], 'Not Interested');

  expect(names({ dnp: true })).toEqual(['A dnp overdue', 'B dnp pending']);
  expect(names({ followupPending: true })).toEqual(['A dnp overdue', 'B dnp pending']);
  expect(names({ overdue: true })).toEqual(['A dnp overdue']);
  expect(names({ meetingOpen: true })).toEqual(['C meeting']);
  expect(names({ dnp: true, overdue: true, status: 'Not Interested' })).toEqual(['A dnp overdue']);
  expect(names({ dnp: true, status: 'New' })).toEqual(['B dnp pending']);
  expect(names({ dnp: true, meetingOpen: true })).toEqual([]);
});
