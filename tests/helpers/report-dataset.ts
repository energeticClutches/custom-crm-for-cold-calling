/**
 * A second, independently hand-counted data set for the dashboard and reports, built
 * around Friday 11 December 2026 (week: Monday 7 to Sunday 13). Most records sit on the
 * first or last millisecond of a local day, week or month. No runtime imports, so a
 * plain Node script can also use it to fill a temporary database for the running app.
 */

interface SeedDb {
  prepare(sql: string): { run(row: Record<string, unknown>): { lastInsertRowid: number | bigint } };
}

const at = (month: number, day: number, hour = 12, minute = 0, second = 0, ms = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute, second, ms).toISOString();
/** First and last millisecond of a local day in 2026. */
const first = (month: number, day: number) => at(month, day, 0, 0, 0, 0);
const last = (month: number, day: number) => at(month, day, 23, 59, 59, 999);

export function seedReportDataset(db: SeedDb): Record<string, number> {
  const insert = (table: string, row: Record<string, unknown>): number => {
    const keys = Object.keys(row);
    const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((k) => `@${k}`).join(', ')})`;
    return Number(db.prepare(sql).run(row).lastInsertRowid);
  };

  const company = insert('companies', {
    company_name: 'Synthetic Works',
    industry: 'Testing',
    website: 'https://synthetic.example',
    created_at: first(11, 1),
    updated_at: first(11, 1),
  });

  const ids: Record<string, number> = {};
  const lead = (name: string, created: string, status: string, contacted: string | null, extra: object = {}) => {
    ids[name] = insert('leads', {
      contact_name: name,
      lead_status: status,
      created_at: created,
      updated_at: created,
      last_contacted_at: contacted,
      ...extra,
    });
  };
  lead('Asha', last(11, 30), 'Interested', at(12, 11, 0, 10), { company_id: company, designation: 'Manager' });
  lead('Bala', first(12, 1), 'New', at(12, 11, 0, 15));
  lead('Chitra', last(12, 6), 'Interested', first(12, 11));
  lead('Dev', first(12, 7), 'Converted', at(12, 11, 1));
  lead('Esha', last(12, 10), 'New', first(12, 11));
  lead('Farid', first(12, 11), 'New', at(12, 11, 2, 30));
  lead('Gita', at(12, 11, 0, 30), 'Interested', at(12, 11, 1, 30), { archived_at: at(12, 11, 4) });
  lead('Hema', at(11, 15), 'Interested', at(12, 11, 3));
  lead('Indu', at(11, 20), 'New', null);

  const activity = (who: string, type: string, title: string, when: string) => {
    insert('activities', {
      lead_id: ids[who],
      activity_type: type,
      activity_title: title,
      activity_datetime: when,
      created_at: when,
    });
  };
  /** A call and its timeline entry, as saving a call does. Only the call may be counted. */
  const call = (who: string, when: string, outcome: string) => {
    insert('call_logs', { lead_id: ids[who], call_datetime: when, call_outcome: outcome, created_at: when, updated_at: when });
    activity(who, 'Call', `Call: ${outcome}`, when);
  };
  call('Asha', last(11, 30), 'Connected');
  call('Asha', first(12, 1), 'Interested');
  call('Bala', last(12, 6), 'DNP');
  call('Bala', first(12, 7), 'Connected');
  call('Chitra', last(12, 10), 'DNP');
  call('Chitra', first(12, 11), 'Interested');
  call('Dev', at(12, 11, 0, 0, 0, 1), 'DNP');
  call('Dev', at(12, 11, 1), 'Meeting Scheduled');
  call('Gita', at(12, 11, 1, 30), 'Busy');
  call('Farid', at(12, 11, 2), 'Left voicemail');

  activity('Esha', 'Email', 'Email: intro', last(12, 10));
  activity('Esha', 'Email', 'Email: again', first(12, 11));
  activity('Asha', 'Email', 'Email: brochure', at(12, 11, 0, 10));
  activity('Bala', 'LinkedIn', 'LinkedIn: today', at(12, 11, 0, 15));
  activity('Bala', 'LinkedIn', 'LinkedIn: Monday', first(12, 7));
  activity('Farid', 'WhatsApp', 'WhatsApp: hello', at(12, 11, 2, 30));
  activity('Indu', 'Note', 'Note', at(12, 11, 3, 30));

  // Chitra and Asha are each both called "Interested" and marked so: one lead each.
  activity('Chitra', 'Status Change', 'Status changed to Interested', at(12, 11, 0, 1));
  activity('Asha', 'Status Change', 'Status changed to Interested', at(12, 11, 0, 5));
  activity('Hema', 'Status Change', 'Status changed to Interested', last(12, 10));
  activity('Indu', 'Status Change', 'Updated by import', at(12, 11, 3));

  const followup = (who: string, title: string, scheduled: string, status = 'Pending', completed: string | null = null) => {
    insert('followups', {
      lead_id: ids[who],
      followup_type: 'Call',
      title,
      scheduled_at: scheduled,
      status,
      completed_at: completed,
      created_at: first(11, 1),
      updated_at: first(11, 1),
    });
  };
  followup('Asha', 'F1 yesterday', last(12, 10));
  followup('Bala', 'F2 today midnight', first(12, 11));
  followup('Chitra', 'F3 tonight', last(12, 11));
  followup('Dev', 'F4 Sunday', last(12, 13));
  followup('Esha', 'F5 next Monday', first(12, 14));
  followup('Farid', 'F6 done today', at(12, 9), 'Completed', first(12, 11));
  followup('Asha', 'F7 done yesterday', at(12, 11, 9), 'Completed', last(12, 10));
  followup('Bala', 'F8 cancelled', at(12, 11, 10), 'Cancelled');
  followup('Gita', 'F9 archived lead', first(12, 1));
  followup('Hema', 'F10 November', last(11, 30));

  const meeting = (who: string, title: string, created: string, held: string, status: string) => {
    insert('meetings', {
      lead_id: ids[who],
      meeting_title: title,
      meeting_datetime: held,
      meeting_status: status,
      created_at: created,
      updated_at: created,
    });
  };
  meeting('Asha', 'M1', last(12, 10), first(12, 11), 'Completed');
  meeting('Hema', 'M2', first(12, 11), at(12, 11, 3), 'Completed');
  meeting('Bala', 'M3', first(12, 1), at(12, 15, 10), 'Scheduled');
  meeting('Chitra', 'M4', last(11, 30), last(12, 31), 'Rescheduled');
  meeting('Dev', 'M5', at(12, 11, 0, 20), at(12, 20), 'Cancelled');
  meeting('Esha', 'M6', first(12, 7), last(12, 10), 'Completed');
  meeting('Farid', 'M7', last(12, 6), at(12, 10, 10), 'No Show');
  meeting('Gita', 'M8', at(12, 11, 0, 40), at(1, 1, 0, 0, 0, 0, 2027), 'Scheduled');
  meeting('Asha', 'M9', at(12, 5), at(12, 9), 'Scheduled');

  return ids;
}
