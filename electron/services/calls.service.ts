import { addDays, parse } from 'date-fns';
import type { Db } from '../../database/db';
import {
  countCallRows,
  distinctCallValues,
  insertCallRow,
  queryCallRows,
  type CallRow,
  type CallWhere,
} from '../../database/repositories/calls.repository';
import { insertActivity } from '../../database/repositories/history.repository';
import { markLeadContacted } from '../../database/repositories/leads.repository';
import { getSetting } from '../../database/repositories/settings.repository';
import type { CallFilter, CallListQuery, LogCallInput } from '../../shared/schemas/activity';
import type { CallFilterOptions, CallListItem } from '../../shared/types/calls';
import type { Paged } from '../../shared/types/leads';
import { AppError } from '../ipc/errors';
import { pastTime, requireActiveLead } from './activities.service';

/**
 * Saves one call attempt as a new record, updates the lead's last-contacted time and
 * writes the timeline entry. All or nothing. Every attempt counts, answered or not.
 */
export function logCall(db: Db, input: LogCallInput): { id: number } {
  return db.transaction(() => {
    requireActiveLead(db, input.leadId);
    if (!getSetting(db, 'call_outcomes').includes(input.outcome)) {
      throw new AppError('VALIDATION', `"${input.outcome}" is not one of the call outcomes.`);
    }
    const at = pastTime(input.at);
    const id = insertCallRow(db, {
      lead_id: input.leadId,
      call_datetime: at,
      call_outcome: input.outcome,
      call_notes: input.notes || null,
      prospect_response: input.prospectResponse || null,
      interest_level: input.interestLevel || null,
      next_action: input.nextAction || null,
      followup_required: input.followupRequired ? 1 : 0,
    });
    markLeadContacted(db, input.leadId, at);
    insertActivity(db, {
      leadId: input.leadId,
      type: 'Call',
      title: `Call: ${input.outcome}`,
      description: describeCall(input) || undefined,
      at,
      related: { entity: 'call_log', id },
    });
    return { id };
  })();
}

function describeCall(input: LogCallInput): string {
  return [
    input.notes,
    input.prospectResponse && `Response: ${input.prospectResponse}`,
    input.interestLevel && `Interest: ${input.interestLevel}`,
    input.nextAction && `Next action: ${input.nextAction}`,
    input.followupRequired && 'Follow-up needed',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Turns the chosen local days into the UTC times they start and end. */
function toWhere({ from, to, ...rest }: CallFilter): CallWhere {
  const startOfDay = (date: string) => parse(date, 'yyyy-MM-dd', new Date());
  return {
    ...rest,
    fromTime: from ? startOfDay(from).toISOString() : null,
    beforeTime: to ? addDays(startOfDay(to), 1).toISOString() : null,
  };
}

function toListItem(row: CallRow): CallListItem {
  return {
    id: row.id,
    leadId: row.lead_id,
    at: row.call_datetime,
    outcome: row.call_outcome,
    notes: row.call_notes ?? '',
    prospectResponse: row.prospect_response ?? '',
    interestLevel: row.interest_level ?? '',
    nextAction: row.next_action ?? '',
    followupRequired: row.followup_required === 1,
    contactName: row.contact_name,
    companyName: row.company_name ?? '',
    leadStatus: row.lead_status,
    leadArchived: row.archived_at !== null,
  };
}

export function listCalls(db: Db, query: CallListQuery): Paged<CallListItem> {
  const where = toWhere(query.filter);
  const total = countCallRows(db, where);
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const rows = queryCallRows(db, where, query.sort, { limit: query.pageSize, offset: (page - 1) * query.pageSize });
  return { items: rows.map(toListItem), total, page, pageSize: query.pageSize };
}

/** Choices for the filters: configured values plus any others already in the history. */
export function getCallFilterOptions(db: Db): CallFilterOptions {
  const used = distinctCallValues(db);
  const merge = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];
  return {
    outcomes: merge(getSetting(db, 'call_outcomes'), used.outcomes),
    leadStatuses: merge(getSetting(db, 'lead_statuses'), used.leadStatuses),
    companies: used.companies,
  };
}
