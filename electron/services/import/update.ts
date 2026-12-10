import type { Db } from '../../../database/db';
import { companyKey, findCompanyRow, type CompanyValues } from '../../../database/repositories/companies.repository';
import type { LeadRow, LeadValues } from '../../../database/repositories/leads.repository';
import { IMPORT_FIELDS, MAX_NOTES_LENGTH, type ImportFieldKey } from '../../../shared/constants/lead';
import type { LeadInput } from '../../../shared/schemas/lead';
import { normalizeEmail, normalizePhone } from '../../../shared/utils/normalize';
import { fillBlankCompanyFields, hasOtherDetails, toCompanyValues } from '../companies.service';

export const FIELD_LABELS = Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, f.label])) as Record<
  ImportFieldKey,
  string
>;

export const keptCompany = (name: string) => `Company "${name}" is already saved, so its details were not changed.`;

/** Lead fields an update may change. The contact name and an existing company are never changed. */
const UPDATABLE: readonly [ImportFieldKey & keyof LeadInput, keyof LeadValues][] = [
  ['designation', 'designation'],
  ['mobileNumber', 'mobile_number'],
  ['alternativeMobile', 'alternative_mobile'],
  ['email', 'email'],
  ['linkedinUrl', 'linkedin_url'],
  ['leadStatus', 'lead_status'],
  ['leadSource', 'lead_source'],
  ['assignedDate', 'assigned_date'],
  ['notes', 'notes'],
];

export interface LeadUpdate {
  /** The lead's new values. The company link is left for the caller. */
  next: LeadValues;
  /** What would change; empty means the row has nothing new. */
  changes: string[];
  history: string[];
  warnings: string[];
  /** The lead has no company and the row names one. */
  linkCompany: boolean;
  /** Blank details of the lead's company that the row fills in. */
  companyFill: { id: number; values: CompanyValues } | null;
}

/**
 * Works out what updating a saved lead from a row would do, without saving anything.
 * Empty cells never erase anything and notes are added to rather than replaced.
 */
export function planLeadUpdate(
  db: Db,
  lead: LeadRow,
  input: LeadInput,
  provided: ReadonlySet<ImportFieldKey>,
): LeadUpdate {
  const next: LeadValues = { ...lead };
  const changes: string[] = [];
  const history: string[] = [];
  const warnings: string[] = [];
  let linkCompany = false;
  let companyFill: LeadUpdate['companyFill'] = null;

  for (const [field, column] of UPDATABLE) {
    if (!provided.has(field)) continue;
    const before = String(lead[column] ?? '');
    let after = String(input[field]);
    if (field === 'notes') {
      if (hasNote(before, after)) continue;
      after = before ? `${before}\n${after}` : after;
      if (after.length > MAX_NOTES_LENGTH) {
        warnings.push(
          `Notes were not added: together with the saved notes they would be longer than ${MAX_NOTES_LENGTH.toLocaleString('en-US')} characters.`,
        );
        continue;
      }
    } else if (sameValue(field, before, after)) {
      continue;
    }
    Object.assign(next, { [column]: after });
    changes.push(FIELD_LABELS[field]);
    history.push(
      field === 'notes' ? `Notes added: ${input.notes}` : `${FIELD_LABELS[field]}: ${before || '(empty)'} -> ${after}`,
    );
  }
  next.mobile_normalized = normalizePhone(next.mobile_number);
  next.email_normalized = normalizeEmail(next.email);

  if (input.company.name) {
    const current = lead.company_id === null ? undefined : findCompanyRow(db, lead.company_id);
    if (!current) {
      linkCompany = true;
      changes.push('Company');
      history.push(`Company: (none) -> ${input.company.name}`);
    } else if (companyKey(current.company_name) === companyKey(input.company.name)) {
      const { id: _unused, ...details } = input.company;
      const values = toCompanyValues(details);
      const filled = fillBlankCompanyFields(current, values);
      if (hasOtherDetails({ ...current, ...filled }, values)) warnings.push(keptCompany(current.company_name));
      if (filled) {
        companyFill = { id: current.id, values: filled };
        changes.push('missing company details');
        history.push('Missing company details filled in');
      }
    } else {
      warnings.push(`The lead stays with "${current.company_name}"; an import does not move leads between companies.`);
    }
  }

  return { next, changes, history, warnings, linkCompany, companyFill };
}

/** True if the saved notes already hold this note as whole lines, not merely the same words. */
function hasNote(saved: string, note: string): boolean {
  const lines = (text: string) => `\n${text.replace(/\r\n?/g, '\n')}\n`;
  return lines(saved).includes(lines(note));
}

/** The same number or email written differently is not a change. */
function sameValue(field: ImportFieldKey, before: string, after: string): boolean {
  if (field === 'mobileNumber' || field === 'alternativeMobile') {
    const normalized = normalizePhone(before);
    return normalized !== null && normalized === normalizePhone(after);
  }
  if (field === 'email') return normalizeEmail(before) === normalizeEmail(after);
  return before === after;
}
