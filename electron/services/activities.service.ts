import type { Db } from '../../database/db';
import { insertActivity } from '../../database/repositories/history.repository';
import { findLeadRow, markLeadContacted, type LeadWithCompanyRow } from '../../database/repositories/leads.repository';
import type { RecordActivityInput } from '../../shared/schemas/activity';
import { AppError } from '../ipc/errors';

/** Allows for a computer clock that was adjusted while the form was open. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

/** The time something happened, in the stored format. History cannot be in the future. */
export function pastTime(value: string): string {
  const time = new Date(value);
  if (time.getTime() > Date.now() + CLOCK_SLACK_MS) {
    throw new AppError('VALIDATION', 'The date and time are in the future. Record it after it has happened.');
  }
  return time.toISOString();
}

export function requireActiveLead(db: Db, id: number): LeadWithCompanyRow {
  const lead = findLeadRow(db, id);
  if (!lead) throw new AppError('NOT_FOUND', 'That lead could not be found.');
  if (lead.archived_at) throw new AppError('CONFLICT', 'This lead is archived. Restore it first.');
  return lead;
}

/**
 * Records an email, WhatsApp or LinkedIn message, or a note, on the lead's timeline.
 * Nothing is sent. Anything but a note counts as contact with the lead.
 */
export function recordActivity(db: Db, input: RecordActivityInput): null {
  return db.transaction(() => {
    requireActiveLead(db, input.leadId);
    const at = pastTime(input.at);
    const isNote = input.type === 'Note';
    insertActivity(db, {
      leadId: input.leadId,
      type: input.type,
      title: isNote ? input.summary || 'Note' : `${input.type}: ${input.summary}`,
      description: input.details || undefined,
      at,
    });
    if (!isNote) markLeadContacted(db, input.leadId, at);
    return null;
  })();
}
