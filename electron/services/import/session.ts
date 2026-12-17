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
    headingRow: sheet.headingRow,
    warnings: sheet.warnings,
    problem: sheet.problem,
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
      const first = Math.max(0, sheets.findIndex((s) => !s.problem));
      return {
        token: current.token,
        fileName: current.fileName,
        sheets: sheets.map((s) => ({ name: s.name, rowCount: s.rows.length })),
        preview: preview(sheets[first]!, first),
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
      const result = runImport(db, sheet, input, s.fileName);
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
