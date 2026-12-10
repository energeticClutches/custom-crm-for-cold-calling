import type { CallSortKey } from '../../shared/constants/domain';
import { CONNECTED_OUTCOMES } from '../../shared/constants/reports';
import type { CallListQuery } from '../../shared/schemas/activity';
import { escapeLike, foldCase, nowIso, type Db } from '../db';

export interface CallValues {
  lead_id: number;
  call_datetime: string;
  call_outcome: string;
  call_notes: string | null;
  prospect_response: string | null;
  interest_level: string | null;
  next_action: string | null;
  followup_required: 0 | 1;
}

/** Adds a call record. Records are never changed or deleted afterwards (database triggers). */
export function insertCallRow(db: Db, values: CallValues): number {
  const now = nowIso();
  const result = db
    .prepare(
      `INSERT INTO call_logs (lead_id, call_datetime, call_outcome, call_notes, prospect_response,
                              interest_level, next_action, followup_required, created_at, updated_at)
       VALUES (@lead_id, @call_datetime, @call_outcome, @call_notes, @prospect_response,
               @interest_level, @next_action, @followup_required, @now, @now)`,
    )
    .run({ ...values, now });
  return Number(result.lastInsertRowid);
}

export interface CallRow extends CallValues {
  id: number;
  contact_name: string;
  company_name: string | null;
  lead_status: string;
  archived_at: string | null;
}

/** The list filter with the chosen days already turned into UTC times. */
export interface CallWhere {
  fromTime: string | null;
  beforeTime: string | null;
  outcome: string;
  companyId: number | null;
  contact: string;
  leadStatus: string;
  connected?: boolean | undefined;
}

const FROM = `
  FROM call_logs k
  JOIN leads l ON l.id = k.lead_id
  LEFT JOIN companies c ON c.id = l.company_id`;

/** Sort keys offered to the UI, mapped to SQL. Only these strings ever reach ORDER BY. */
const SORT_COLUMNS: Record<CallSortKey, string> = {
  at: 'k.call_datetime',
  contactName: 'l.contact_name',
  companyName: 'c.company_name',
  outcome: 'k.call_outcome',
  leadStatus: 'l.lead_status',
};

function buildWhere(filter: CallWhere): { sql: string; params: Record<string, unknown> } {
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  const add = (condition: string, name: string, value: unknown) => {
    where.push(condition);
    params[name] = value;
  };

  if (filter.fromTime) add('k.call_datetime >= @fromTime', 'fromTime', filter.fromTime);
  if (filter.beforeTime) add('k.call_datetime < @beforeTime', 'beforeTime', filter.beforeTime);
  if (filter.connected) {
    where.push(`k.call_outcome IN (${CONNECTED_OUTCOMES.map((_, i) => `@connected${i}`).join(', ')})`);
    CONNECTED_OUTCOMES.forEach((outcome, i) => (params[`connected${i}`] = outcome));
  }
  if (filter.outcome) add('k.call_outcome = @outcome', 'outcome', filter.outcome);
  if (filter.companyId !== null) add('l.company_id = @companyId', 'companyId', filter.companyId);
  if (filter.leadStatus) add('l.lead_status = @leadStatus', 'leadStatus', filter.leadStatus);
  const contact = filter.contact.trim();
  if (contact) {
    const fields = ['l.contact_name', 'l.mobile_number', 'l.alternative_mobile', 'l.email'];
    add(
      `(${fields.map((f) => `fold_case(${f}) LIKE @contact ESCAPE '\\'`).join(' OR ')})`,
      'contact',
      `%${escapeLike(foldCase(contact))}%`,
    );
  }
  return { sql: where.length ? ` WHERE ${where.join(' AND ')}` : '', params };
}

export function countCallRows(db: Db, filter: CallWhere): number {
  const { sql, params } = buildWhere(filter);
  return (db.prepare(`SELECT COUNT(*) AS n${FROM}${sql}`).get(params) as { n: number }).n;
}

export function queryCallRows(
  db: Db,
  filter: CallWhere,
  sort: CallListQuery['sort'],
  range: { limit: number; offset: number },
): CallRow[] {
  const { sql, params } = buildWhere(filter);
  const column = SORT_COLUMNS[sort.key];
  const direction = sort.direction === 'asc' ? 'ASC' : 'DESC';
  return db
    .prepare(
      `SELECT k.*, l.contact_name, l.lead_status, l.archived_at, c.company_name${FROM}${sql}
       ORDER BY (${column} IS NULL), ${column} COLLATE NOCASE ${direction}, k.call_datetime DESC, k.id DESC
       LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, ...range }) as CallRow[];
}

/** Values that actually occur in the call history, for the filter choices. */
export function distinctCallValues(db: Db): {
  outcomes: string[];
  leadStatuses: string[];
  companies: { id: number; name: string }[];
} {
  const column = (sql: string) => (db.prepare(sql).all() as { v: string }[]).map((r) => r.v);
  return {
    outcomes: column('SELECT DISTINCT call_outcome AS v FROM call_logs ORDER BY v'),
    leadStatuses: column(`SELECT DISTINCT l.lead_status AS v${FROM} ORDER BY v`),
    companies: db
      .prepare(
        `SELECT DISTINCT c.id, c.company_name AS name${FROM} WHERE c.id IS NOT NULL
         ORDER BY c.company_name COLLATE NOCASE, c.id`,
      )
      .all() as { id: number; name: string }[],
  };
}
