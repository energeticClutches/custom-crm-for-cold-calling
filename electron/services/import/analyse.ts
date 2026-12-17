import type { Db } from '../../../database/db';
import { companiesByName, companyKey } from '../../../database/repositories/companies.repository';
import type { LeadWithCompanyRow } from '../../../database/repositories/leads.repository';
import { getSetting } from '../../../database/repositories/settings.repository';
import type { ImportFieldKey } from '../../../shared/constants/lead';
import type { ColumnMapping } from '../../../shared/schemas/import';
import { leadInputSchema, type LeadInput } from '../../../shared/schemas/lead';
import type { ImportAnalysis, ImportRow, ImportRowCheck } from '../../../shared/types/leads';
import { normalizePhone } from '../../../shared/utils/normalize';
import { AppError } from '../../ipc/errors';
import { DuplicateIndex, type DuplicateHit } from '../duplicates';
import { keysOfInput, toDuplicateMatch } from '../lead-mapping';
import { buildLeadIndex } from '../leads.service';
import { unguardCsvCell } from '../spreadsheet';
import { groupSamePerson, type MergeGroup, type Person } from './merge';
import { splitNumbers } from './phones';
import type { SheetData } from './read-file';
import { FIELD_LABELS, planLeadUpdate } from './update';

export { FIELD_LABELS };

/** One data row after validation and duplicate detection. */
export interface PreparedRow {
  check: ImportRowCheck;
  cells: string[];
  /** Null for blank and invalid rows. */
  input: LeadInput | null;
  /** Fields the file actually has a value for; only these may update an existing lead. */
  provided: ReadonlySet<ImportFieldKey>;
  /** Existing leads this row appears to duplicate. */
  hits: DuplicateHit<LeadWithCompanyRow>[];
  /** Why a blank row has nothing to import. */
  note: string;
}

/** Text people type to mean "nothing" in a phone or email cell. */
const PLACEHOLDER = /^(n\.?\/?a\.?|nil|none|null|-+|\.+)$/i;

const SCHEMA_FIELDS: Record<string, ImportFieldKey> = { 'company.name': 'companyName' };

interface Context {
  mapping: ColumnMapping;
  defaultStatus: string;
}

/** The lead form values for a person. The lead status is the app's default, never sheet data. */
function toCandidate(person: Person, status: string) {
  return {
    contactName: person.contactName,
    designation: person.designation,
    mobileNumber: person.mobileNumber,
    alternativeMobile: person.alternativeMobile,
    email: person.email,
    linkedinUrl: person.linkedinUrl,
    leadStatus: status,
    leadSource: '',
    assignedDate: '',
    notes: person.notes,
    company: { id: null, name: person.companyName, website: '', industry: '', location: '', address: '', description: '' },
  };
}

/** Fields that have a value; only these may change a saved lead when it is updated. */
function providedOf(person: Person): Set<ImportFieldKey> {
  const fields: [ImportFieldKey, string][] = [
    ['contactName', person.contactName],
    ['designation', person.designation],
    ['mobileNumber', person.mobileNumber],
    ['alternativeMobile', person.alternativeMobile],
    ['email', person.email],
    ['linkedinUrl', person.linkedinUrl],
    ['companyName', person.companyName],
    ['notes', person.notes],
  ];
  return new Set(fields.filter(([, value]) => value !== '').map(([key]) => key));
}

type RowRead =
  | { kind: 'blank'; message: string }
  | { kind: 'invalid'; person: Person; provided: Set<ImportFieldKey>; errors: string[]; warnings: string[] }
  | { kind: 'ok'; person: Person; provided: Set<ImportFieldKey>; warnings: string[]; input: LeadInput };

const samePhone = (a: string, b: string) => (normalizePhone(a) ?? a) === (normalizePhone(b) ?? b);

function readRow(row: ImportRow, context: Context): RowRead {
  const errors: string[] = [];
  const warnings: string[] = [];
  const failed = new Set<ImportFieldKey>();
  const fail = (key: ImportFieldKey, message: string) => {
    failed.add(key);
    errors.push(message);
  };

  const cell = (key: ImportFieldKey) => {
    const column = context.mapping[key];
    return column === undefined ? '' : unguardCsvCell(row.cells[column] ?? '').trim();
  };
  const text = (key: ImportFieldKey) => cell(key).replace(/\s*\r?\n\s*/g, ' ').replace(/\s+/g, ' ');
  const withoutPlaceholder = (key: ImportFieldKey) => {
    const value = cell(key);
    if (PLACEHOLDER.test(value)) {
      warnings.push(`${FIELD_LABELS[key]} "${value}" was treated as empty.`);
      return '';
    }
    return value;
  };

  const contactName = text('contactName') || [text('firstName'), text('lastName')].filter(Boolean).join(' ');

  /** The numbers in one phone cell, repaired and split; digits lost to scientific notation are an error. */
  const numbersIn = (key: 'mobileNumber' | 'alternativeMobile'): string[] => {
    const numbers = splitNumbers(withoutPlaceholder(key));
    const lost = numbers.find((n) => n.lost);
    if (lost) {
      fail(key, `${FIELD_LABELS[key]} is in scientific notation (${lost.text}), so digits are lost. Format the column as Text in Excel.`);
      return [];
    }
    return numbers.map((n) => n.text);
  };
  const first = numbersIn('mobileNumber');
  const second = numbersIn('alternativeMobile');
  // Two numbers in the mobile cell become mobile and alternative, unless the alternative column has its own.
  const mobileNumber = first[0] ?? '';
  let alternativeMobile = second[0] ?? first[1] ?? '';
  if (alternativeMobile !== '' && mobileNumber !== '' && samePhone(alternativeMobile, mobileNumber)) alternativeMobile = '';
  const dropped = [...(second[0] === undefined ? first.slice(2) : first.slice(1)), ...second.slice(1)].filter(
    (n) => !samePhone(n, mobileNumber) && !samePhone(n, alternativeMobile),
  );
  if (dropped.length > 0) warnings.push(`Only two phone numbers are stored. Not kept: ${dropped.join(', ')}.`);

  const person: Person = {
    contactName,
    companyName: text('companyName'),
    designation: text('designation'),
    mobileNumber: failed.has('mobileNumber') ? cell('mobileNumber') : mobileNumber,
    alternativeMobile: failed.has('alternativeMobile') ? cell('alternativeMobile') : alternativeMobile,
    email: withoutPlaceholder('email'),
    linkedinUrl: text('linkedinUrl'),
    notes: cell('notes'),
  };
  const provided = providedOf(person);

  // A row with no name, phone, email or LinkedIn address has nothing to build a lead from.
  if (!person.contactName && !person.mobileNumber && !person.alternativeMobile && !person.email && !person.linkedinUrl) {
    return { kind: 'blank', message: row.cells.every((c) => c === '') ? 'Empty row.' : 'No name, phone number, email or LinkedIn URL, so there is nothing to import.' };
  }

  const parsed = leadInputSchema.safeParse(toCandidate(person, context.defaultStatus));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      const key = SCHEMA_FIELDS[path] ?? (path as ImportFieldKey);
      if (failed.has(key)) continue;
      const label = FIELD_LABELS[key] ?? path;
      const value = shownValue(person, key);
      const shown = value && value.length <= 60 ? ` "${value}"` : '';
      fail(key, value ? `${label}${shown}: ${issue.message}.` : `${label} is missing.`);
    }
  }
  if (errors.length > 0 || !parsed.success) return { kind: 'invalid', person, provided, errors, warnings };
  return { kind: 'ok', person, provided, warnings, input: parsed.data };
}

function shownValue(person: Person, key: ImportFieldKey): string {
  const values: Partial<Record<ImportFieldKey, string>> = {
    contactName: person.contactName,
    companyName: person.companyName,
    designation: person.designation,
    mobileNumber: person.mobileNumber,
    alternativeMobile: person.alternativeMobile,
    email: person.email,
    linkedinUrl: person.linkedinUrl,
    notes: person.notes,
  };
  return values[key] ?? '';
}

export function assertMapping(sheet: SheetData, mapping: ColumnMapping): void {
  if (sheet.problem) throw new AppError('VALIDATION', sheet.problem);
  if (mapping.contactName === undefined && mapping.firstName === undefined && mapping.lastName === undefined) {
    throw new AppError('VALIDATION', 'Choose the column that holds the contact name.');
  }
  if (Object.values(mapping).some((column) => column !== undefined && column >= sheet.headers.length)) {
    throw new AppError('VALIDATION', 'The column mapping does not match this sheet. Map the columns again.');
  }
}

/** Validates every row and finds duplicates, both of saved leads and within the file. Read-only. */
export function analyseSheet(db: Db, sheet: SheetData, mapping: ColumnMapping): PreparedRow[] {
  assertMapping(sheet, mapping);
  const statuses = getSetting(db, 'lead_statuses');
  const context: Context = { mapping, defaultStatus: statuses.find((s) => s.toLowerCase() === 'new') ?? statuses[0]! };
  const saved = buildLeadIndex(db);
  const inFile = new DuplicateIndex<number>();
  const companies = companiesByName(db);

  const reads = sheet.rows.map((row) => readRow(row, context));

  // The same person on several rows of this file becomes one lead; the first row leads.
  const entries = sheet.rows.flatMap((row, i) => {
    const read = reads[i]!;
    return read.kind === 'ok' ? [{ rowNumber: row.rowNumber, person: read.person }] : [];
  });
  const groups = groupSamePerson(entries, (p) => leadInputSchema.safeParse(toCandidate(p, context.defaultStatus)).success);
  const leaderOf = new Map<number, MergeGroup>();
  const followerOf = new Map<number, number>();
  for (const group of groups) {
    leaderOf.set(group.leader, group);
    for (const rowNumber of group.followers) followerOf.set(rowNumber, group.leader);
  }

  return sheet.rows.map((row, i): PreparedRow => {
    const read = reads[i]!;
    const base = {
      rowNumber: row.rowNumber,
      errors: [],
      warnings: [],
      matches: [],
      sameAsRows: [],
      unchangedLeadIds: [],
      mergedInto: null,
      mergedRows: [],
    };
    const shown = (person: Person) => ({
      contactName: person.contactName,
      companyName: person.companyName,
      mobileNumber: person.mobileNumber,
      email: person.email,
    });

    if (read.kind === 'blank') {
      const check = { ...base, state: 'blank' as const, contactName: '', companyName: '', mobileNumber: '', email: '' };
      return { check, cells: row.cells, input: null, provided: new Set(), hits: [], note: read.message };
    }
    if (read.kind === 'invalid') {
      const check = { ...base, ...shown(read.person), state: 'invalid' as const, errors: read.errors, warnings: read.warnings };
      return { check, cells: row.cells, input: null, provided: read.provided, hits: [], note: '' };
    }

    const leader = followerOf.get(row.rowNumber);
    if (leader !== undefined) {
      const check = { ...base, ...shown(read.person), state: 'merged' as const, warnings: read.warnings, mergedInto: leader };
      return { check, cells: row.cells, input: null, provided: new Set(), hits: [], note: '' };
    }

    // Merged values (if any rows were folded in) replace this row's own.
    const group = leaderOf.get(row.rowNumber);
    const person = group?.person ?? read.person;
    const input = group ? leadInputSchema.parse(toCandidate(person, context.defaultStatus)) : read.input;
    const provided = group ? providedOf(person) : read.provided;
    const warnings = [...read.warnings, ...(group?.warnings ?? [])];
    const mergedRows = group?.followers ?? [];

    const keys = keysOfInput(input);
    const hits = saved.find(keys);
    const sameAsRows = inFile.find(keys).map((h) => h.ref).sort((a, b) => a - b);
    inFile.add(keys, row.rowNumber);

    const company = input.company.name ? companies.get(companyKey(input.company.name)) : undefined;
    if (company?.archived_at) {
      warnings.push(`Company "${company.company_name}" is archived. Adding a lead to it restores it.`);
    }

    return {
      check: {
        ...base,
        ...shown(person),
        state: hits.length > 0 || sameAsRows.length > 0 ? 'duplicate' : 'new',
        warnings,
        mergedRows,
        matches: hits.map(toDuplicateMatch),
        sameAsRows,
        unchangedLeadIds: hits
          .filter((h) => planLeadUpdate(db, h.ref, input, provided).changes.length === 0)
          .map((h) => h.ref.id),
      },
      cells: row.cells,
      input,
      provided,
      hits,
      note: '',
    };
  });
}

export function toAnalysis(prepared: PreparedRow[]): ImportAnalysis {
  const counts = { total: prepared.length, new: 0, duplicate: 0, invalid: 0, blank: 0, merged: 0 };
  for (const row of prepared) counts[row.check.state]++;
  return { rows: prepared.map((r) => r.check), counts };
}
