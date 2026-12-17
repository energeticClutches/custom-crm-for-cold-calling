import type { Db } from '../../../database/db';
import {
  companiesByName,
  companyKey,
  findCompanyRow,
  insertCompanyRow,
  setCompanyArchivedAt,
  updateCompanyRow,
  type CompanyRow,
} from '../../../database/repositories/companies.repository';
import { insertActivity } from '../../../database/repositories/history.repository';
import { insertImportBatch, setImportBatchCounts } from '../../../database/repositories/import-batches.repository';
import {
  findLeadRow,
  insertLeadRow,
  updateLeadRow,
} from '../../../database/repositories/leads.repository';
import type { ImportRunInput, RowDecision } from '../../../shared/schemas/import';
import type { LeadInput } from '../../../shared/schemas/lead';
import type { ImportOutcome, ImportResult, ImportRowResult } from '../../../shared/types/leads';
import { AppError } from '../../ipc/errors';
import { fillBlankCompanyFields, hasOtherDetails, toCompanyValues } from '../companies.service';
import { toLeadValues } from '../lead-mapping';
import { analyseSheet, type PreparedRow } from './analyse';
import type { SheetData } from './read-file';
import { keptCompany, planLeadUpdate } from './update';

type Choices = Pick<ImportRunInput, 'mapping' | 'duplicateAction' | 'decisions'>;

interface Run {
  db: Db;
  fileName: string;
  /** The upload record that leads created here belong to. */
  batchId: number;
  companies: Map<string, CompanyRow>;
  /** Leads each row of this sheet ended up in, so merged rows can point at theirs. */
  leadOfRow: Map<number, number>;
  /** Companies this import created; later rows may fill in their blank details. */
  newCompanies: Set<number>;
  updatedLeads: Set<number>;
}

/**
 * Imports one sheet in a single transaction: either every decision is applied or nothing
 * is. Existing leads and companies are changed only for rows the user chose to update.
 * Every row of the sheet appears in the result with what happened to it.
 */
export function runImport(
  db: Db,
  sheet: SheetData,
  choices: Choices,
  fileName: string,
): Omit<ImportResult, 'sheetName' | 'otherSheets'> {
  return db.transaction(() => {
    const prepared = analyseSheet(db, sheet, choices.mapping);
    const decisions = checkDecisions(prepared, choices.decisions);
    const batchId = insertImportBatch(db, fileName);
    const run: Run = {
      db,
      fileName,
      batchId,
      companies: companiesByName(db),
      leadOfRow: new Map(),
      newCompanies: new Set(),
      updatedLeads: new Set(),
    };
    // Rows are handled in the order of the sheet, so lead ids follow it.
    const rows = prepared.map((row) => importRow(run, row, choices, decisions.get(row.check.rowNumber)));
    const count = (outcome: ImportOutcome) => rows.filter((r) => r.outcome === outcome).length;
    const result = {
      total: rows.length,
      created: count('created'),
      updated: count('updated'),
      skipped: count('skipped'),
      failed: count('failed'),
      merged: count('merged'),
      batchId,
      rows,
    };
    setImportBatchCounts(db, batchId, {
      rowsRead: result.total,
      leadsCreated: result.created,
      rowsMerged: result.merged,
      rowsSkipped: result.skipped + result.failed,
    });
    return result;
  })();
}

function checkDecisions(prepared: PreparedRow[], decisions: RowDecision[]): Map<number, RowDecision> {
  const byRow = new Map(prepared.map((r) => [r.check.rowNumber, r]));
  const result = new Map<number, RowDecision>();
  for (const decision of decisions) {
    const row = byRow.get(decision.rowNumber);
    const valid =
      row?.check.state === 'duplicate' &&
      (decision.action !== 'update' || row.hits.some((h) => h.ref.id === decision.leadId));
    if (!valid) {
      throw new AppError(
        'CONFLICT',
        'Your leads changed since the file was checked. Check the rows again before importing.',
      );
    }
    result.set(decision.rowNumber, decision);
  }
  return result;
}

function importRow(run: Run, row: PreparedRow, choices: Choices, decision: RowDecision | undefined): ImportRowResult {
  const { check, input } = row;
  const merged = check.mergedRows.length > 0 ? ` Rows ${check.mergedRows.join(', ')} were merged into this one.` : '';
  const result = (outcome: ImportOutcome, message: string, leadId: number | null = null, warnings = check.warnings) => ({
    rowNumber: check.rowNumber,
    outcome,
    contactName: check.contactName,
    companyName: check.companyName,
    message: `${message}${merged}`,
    warnings,
    leadId,
  });

  if (check.state === 'blank') return result('skipped', row.note || 'Empty row.');
  if (check.state === 'merged') {
    const leadId = run.leadOfRow.get(check.mergedInto!) ?? null;
    return result(
      'merged',
      leadId === null
        ? `Same person as row ${check.mergedInto}. That row was not imported, so this one was not either.`
        : `Same person as row ${check.mergedInto}. Its details were merged into that lead.`,
      leadId,
    );
  }
  if (!input) return result('failed', check.errors.join(' '));

  const create = (message: string) => {
    const { id, warnings } = createFromRow(run, input, check.rowNumber);
    run.leadOfRow.set(check.rowNumber, id);
    return result('created', message, id, [...check.warnings, ...warnings]);
  };
  if (check.state === 'new') return create('New lead added.');

  const first = row.hits[0];
  const duplicateOf = first
    ? `Duplicate of ${first.ref.contact_name}${first.ref.company_name ? ` (${first.ref.company_name})` : ''}, already saved.`
    : `Duplicate of row ${check.sameAsRows[0]} in this file.`;
  const action = decision?.action ?? choices.duplicateAction;

  if (action === 'skip') return result('skipped', duplicateOf);
  if (action === 'create') return create(`Added as a separate lead. ${duplicateOf}`);

  let targetId = decision?.leadId ?? null;
  if (!decision) {
    // Updating in bulk is only safe when exactly one saved lead has this person's name.
    const samePerson = row.hits.filter((h) => h.sameName);
    if (row.hits.length === 0) return result('skipped', `Not updated. ${duplicateOf}`);
    if (samePerson.length === 0) {
      return result(
        'skipped',
        `Not updated: the name differs from ${first!.ref.contact_name}, so this may be a different person.`,
      );
    }
    if (samePerson.length > 1) {
      return result('skipped', `Not updated: ${samePerson.length} saved leads have this name. Choose one for this row.`);
    }
    targetId = samePerson[0]!.ref.id;
    if (run.updatedLeads.has(targetId)) {
      return result('skipped', 'Not updated: an earlier row in this file already updated this lead.');
    }
  }

  const update = updateFromRow(run, row, input, targetId!);
  const warnings = [...check.warnings, ...update.warnings];
  if (update.changes.length === 0) {
    run.leadOfRow.set(check.rowNumber, targetId!);
    const message = update.warnings.length
      ? 'Nothing was updated.'
      : 'Nothing to update: the saved lead already has these details.';
    return result('skipped', message, targetId, warnings);
  }
  run.updatedLeads.add(targetId!);
  run.leadOfRow.set(check.rowNumber, targetId!);
  return result('updated', `Updated ${update.changes.join('; ')}.`, targetId, warnings);
}

/**
 * Links to a saved company by name without changing its details, or creates it. An
 * archived company is restored when the lead joining it is active.
 */
function companyFor(run: Run, input: LeadInput, activeLead: boolean): { id: number | null; warnings: string[] } {
  const { id: _unused, ...details } = input.company;
  if (!details.name) return { id: null, warnings: [] };
  const key = companyKey(details.name);
  const values = toCompanyValues(details);
  const existing = run.companies.get(key);

  if (!existing) {
    const id = insertCompanyRow(run.db, values);
    run.companies.set(key, findCompanyRow(run.db, id)!);
    run.newCompanies.add(id);
    return { id, warnings: [] };
  }
  if (run.newCompanies.has(existing.id)) {
    const filled = fillBlankCompanyFields(existing, values);
    if (filled) {
      updateCompanyRow(run.db, existing.id, filled);
      run.companies.set(key, { ...existing, ...filled });
    }
    return {
      id: existing.id,
      warnings: hasOtherDetails({ ...existing, ...filled }, values)
        ? [`An earlier row gave "${existing.company_name}" different company details, so this row's were not used.`]
        : [],
    };
  }
  const warnings = hasOtherDetails(existing, values) ? [keptCompany(existing.company_name)] : [];
  if (activeLead && existing.archived_at) {
    setCompanyArchivedAt(run.db, existing.id, false);
    run.companies.set(key, { ...existing, archived_at: null });
    warnings.push(`Company "${existing.company_name}" was archived, so it has been restored.`);
  }
  return { id: existing.id, warnings };
}

function createFromRow(run: Run, input: LeadInput, rowNumber: number): { id: number; warnings: string[] } {
  const company = companyFor(run, input, true);
  const id = insertLeadRow(run.db, toLeadValues(input, company.id), run.batchId);
  insertActivity(run.db, {
    leadId: id,
    type: 'Status Change',
    title: 'Lead imported',
    description: `From ${run.fileName}, row ${rowNumber}. Status: ${input.leadStatus}`,
  });
  return { id, warnings: company.warnings };
}

/** Applies the row to a saved lead; the old values are kept in the history. */
function updateFromRow(run: Run, row: PreparedRow, input: LeadInput, leadId: number) {
  const lead = findLeadRow(run.db, leadId)!;
  const update = planLeadUpdate(run.db, lead, input, row.provided);
  const { next, changes, history } = update;
  const warnings = [...update.warnings];

  if (update.linkCompany) {
    const company = companyFor(run, input, lead.archived_at === null);
    next.company_id = company.id;
    warnings.push(...company.warnings);
  }
  if (update.companyFill) {
    const { id, values } = update.companyFill;
    updateCompanyRow(run.db, id, values);
    run.companies.set(companyKey(values.company_name), findCompanyRow(run.db, id)!);
  }

  if (changes.length > 0) {
    updateLeadRow(run.db, leadId, next);
    insertActivity(run.db, {
      leadId,
      type: 'Status Change',
      title: 'Updated by import',
      description: [`From ${run.fileName}, row ${row.check.rowNumber}.`, ...history].join('\n'),
    });
  }
  return { changes, warnings };
}
