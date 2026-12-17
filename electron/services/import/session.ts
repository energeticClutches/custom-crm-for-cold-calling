import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from '../../../database/db';
import type { ColumnMapping, ImportRunInput } from '../../../shared/schemas/import';
import type { ImportAnalysis, ImportFileInfo, ImportResult, ImportSheetPreview } from '../../../shared/types/leads';
import { AppError } from '../../ipc/errors';
import { writeTable } from '../spreadsheet';
import { analyseSheet, toAnalysis } from './analyse';
import { readImportFile, type SheetData } from './read-file';
import { runImport } from './run';

const PREVIEW_ROWS = 10;

interface Session {
  token: string;
  fileName: string;
  sheets: SheetData[];
  imported: { sheet: SheetData; result: ImportResult } | null;
}

function preview(sheet: SheetData, index: number): ImportSheetPreview {
  return {
    sheet: index,
    headers: sheet.headers,
    sampleRows: sheet.rows.slice(0, PREVIEW_ROWS),
    rowCount: sheet.rows.length,
    suggestedMapping: sheet.layout.mapping,
    fieldChoices: sheet.layout.choices,
    columnFilled: sheet.columnFilled,
    notesColumns: sheet.layout.notesColumns,
    headingRow: sheet.headingRow,
    warnings: sheet.warnings,
    problem: sheet.problem,
  };
}

/** True when the sheet can be imported and has a column that can hold the contact name. */
function isLeadList(sheet: SheetData): boolean {
  const { mapping } = sheet.layout;
  return !sheet.problem && (mapping.contactName !== undefined || mapping.firstName !== undefined || mapping.lastName !== undefined);
}

/**
 * The sheet to open first: the first one, unless it is a cover page with no usable
 * columns and another sheet looks like a lead list. Then the best-looking sheet (the most
 * recognised headings, then the most rows) is opened, and the reason is returned.
 */
export function chooseFirstSheet(sheets: SheetData[]): { index: number; note: string | null } {
  const fallback = Math.max(0, sheets.findIndex((s) => !s.problem));
  if (sheets.length < 2 || isLeadList(sheets[0]!)) return { index: sheets.length < 2 ? fallback : 0, note: null };
  let best = -1;
  sheets.forEach((sheet, i) => {
    if (!isLeadList(sheet)) return;
    const better = (other: SheetData) =>
      sheet.layout.choices.length > other.layout.choices.length ||
      (sheet.layout.choices.length === other.layout.choices.length && sheet.rows.length > other.rows.length);
    if (best < 0 || better(sheets[best]!)) best = i;
  });
  if (best < 0) return { index: fallback, note: null };
  const first = sheets[0]!;
  const why = first.problem ? `cannot be imported (${first.problem.replace(/\.$/, '')})` : 'has no column that holds contact names';
  return {
    index: best,
    note: `The first sheet "${first.name}" ${why}, so "${sheets[best]!.name}", the sheet that looks most like a list of leads, was opened instead. Choose another sheet below if that is wrong.`,
  };
}

/**
 * Holds the one file being imported. The file is read once, so what is imported is
 * exactly what was previewed. The renderer refers to it by token and never sees a path.
 */
export function createImportSessions() {
  let current: Session | null = null;

  function session(token: string): Session {
    if (current?.token !== token) {
      throw new AppError('NOT_FOUND', 'This import is no longer open. Choose the file again.');
    }
    return current;
  }

  function sheetOf(s: Session, index: number): SheetData {
    const sheet = s.sheets[index];
    if (!sheet) throw new AppError('NOT_FOUND', 'That sheet is not in the file.');
    return sheet;
  }

  return {
    async open(filePath: string): Promise<ImportFileInfo> {
      const sheets = await readImportFile(filePath);
      current = { token: randomUUID(), fileName: path.basename(filePath), sheets, imported: null };
      const first = chooseFirstSheet(sheets);
      return {
        token: current.token,
        fileName: current.fileName,
        sheets: sheets.map((s) => ({ name: s.name, rowCount: s.rows.length })),
        preview: preview(sheets[first.index]!, first.index),
        openedSheetNote: first.note,
      };
    },

    preview(token: string, sheet: number): ImportSheetPreview {
      return preview(sheetOf(session(token), sheet), sheet);
    },

    analyse(db: Db, token: string, sheet: number, mapping: ColumnMapping): ImportAnalysis {
      return toAnalysis(analyseSheet(db, sheetOf(session(token), sheet), mapping));
    },

    run(db: Db, input: ImportRunInput): ImportResult {
      const s = session(input.token);
      if (s.imported) throw new AppError('CONFLICT', 'This file has already been imported. Choose it again to repeat.');
      const sheet = sheetOf(s, input.sheet);
      const otherSheets = s.sheets.filter((other) => other !== sheet).map((other) => other.name);
      const result = { ...runImport(db, sheet, input, s.fileName), sheetName: sheet.name, otherSheets };
      s.imported = { sheet, result };
      return result;
    },

    /** Rows that were not imported cleanly, with their original values so they can be fixed. */
    async writeReport(token: string, filePath: string): Promise<number> {
      const { imported } = session(token);
      if (!imported) throw new AppError('CONFLICT', 'There is no import result to report yet.');
      const cells = new Map(imported.sheet.rows.map((r) => [r.rowNumber, r.cells]));
      const rows = imported.result.rows
        .filter(needsAttention)
        .map((r) => [String(r.rowNumber), r.outcome, r.message, r.warnings.join(' '), ...(cells.get(r.rowNumber) ?? [])]);
      await writeTable(filePath, 'csv', 'Import report', ['Row', 'Result', 'Details', 'Warnings', ...imported.sheet.headers], rows);
      return rows.length;
    },

    reportFileName(token: string): string {
      return `${path.parse(session(token).fileName).name} - import report.csv`;
    },
  };
}

export type ImportSessions = ReturnType<typeof createImportSessions>;

function needsAttention(row: ImportResult['rows'][number]): boolean {
  return row.outcome === 'skipped' || row.outcome === 'failed' || row.outcome === 'merged' || row.warnings.length > 0;
}
