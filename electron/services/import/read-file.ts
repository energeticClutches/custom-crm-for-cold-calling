import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { MAX_IMPORT_BYTES, MAX_IMPORT_COLUMNS, MAX_IMPORT_ROWS } from '../../../shared/constants/lead';
import type { ImportRow } from '../../../shared/types/leads';
import { AppError } from '../../ipc/errors';
import { countFilled, detectLayout, findHeadingRow, type SheetLayout } from './layout';

export interface SheetData {
  name: string;
  headers: string[];
  /** Every row below the headings, blank ones included, so none goes unreported. */
  rows: ImportRow[];
  warnings: string[];
  /** Set when this sheet cannot be imported. */
  problem: string | null;
  /** Which column the layout checker chose for each field, and why. */
  layout: SheetLayout;
  /** Row number of the headings; null when the sheet has none. */
  headingRow: number | null;
  /** For each column, how many data rows have something in it. */
  columnFilled: number[];
}

/** Reads a .csv or .xlsx file into sheets of text. Never changes the file. */
export async function readImportFile(filePath: string): Promise<SheetData[]> {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.xls') {
    throw new AppError('VALIDATION', 'Old .xls files are not supported. In Excel, save the file as .xlsx and try again.');
  }
  if (extension !== '.csv' && extension !== '.xlsx') {
    throw new AppError('VALIDATION', 'Choose an Excel (.xlsx) or CSV (.csv) file.');
  }

  let buffer: Buffer;
  try {
    const { size } = await fs.stat(filePath);
    if (size > MAX_IMPORT_BYTES) {
      throw new AppError('VALIDATION', 'The file is larger than 10 MB. Split it into smaller files.');
    }
    buffer = await fs.readFile(filePath);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('VALIDATION', 'The file could not be opened. If it is open in Excel, close it and try again.', {
      cause: err,
    });
  }
  if (buffer.length === 0) throw new AppError('VALIDATION', 'The file is empty.');

  return extension === '.csv' ? [readCsv(buffer, path.basename(filePath))] : readWorkbook(filePath);
}

/** UTF-8 or UTF-16, falling back to the Windows encoding older Excel versions write. */
function decodeText(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/**
 * Comma, or the semicolon or tab that Excel writes in some regions, judged from the
 * heading line. (Papaparse's own guess fails on short files with blank lines.)
 */
function detectDelimiter(content: string): string {
  const heading = content.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const unquoted = heading.replace(/"[^"]*"/g, '');
  const count = (delimiter: string) => unquoted.split(delimiter).length - 1;
  return [';', '\t'].reduce((best, d) => (count(d) > count(best) ? d : best), ',');
}

function readCsv(buffer: Buffer, name: string): SheetData {
  const content = decodeText(buffer).replace(/^\uFEFF/, '');
  if (content.includes('\u0000')) {
    throw new AppError('VALIDATION', 'This does not look like a CSV text file. Save it again as CSV and try again.');
  }
  const parsed = Papa.parse<string[]>(content, { skipEmptyLines: false, delimiter: detectDelimiter(content) });
  const quoteError = parsed.errors.find((e) => e.type === 'Quotes');
  if (quoteError) {
    throw new AppError(
      'VALIDATION',
      `The CSV file has an unmatched quotation mark near row ${(quoteError.row ?? 0) + 1}. Fix it and try again.`,
    );
  }
  return buildSheet(
    name,
    parsed.data.map((cells, i) => ({ rowNumber: i + 1, cells: cells.map((c) => c.trim()) })),
  );
}

async function readWorkbook(filePath: string): Promise<SheetData[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(filePath);
  } catch (err) {
    throw new AppError(
      'VALIDATION',
      'This Excel file could not be read. It may be damaged, password protected, or not really an .xlsx file.',
      { cause: err },
    );
  }
  if (workbook.worksheets.length === 0) throw new AppError('VALIDATION', 'The workbook has no sheets.');

  return workbook.worksheets.map((worksheet) => {
    const grid: ImportRow[] = [];
    worksheet.eachRow((row, rowNumber) => {
      const cells: string[] = [];
      row.eachCell((cell, column) => {
        cells[column - 1] = cellText(cell.value);
      });
      grid.push({ rowNumber, cells: Array.from(cells, (c) => c ?? '') });
    });
    return buildSheet(worksheet.name, grid);
  });
}

/** The text a user sees in an Excel cell, for every kind of value. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as { richText?: { text?: string }[]; result?: unknown; text?: unknown; hyperlink?: unknown; error?: unknown };
    if (Array.isArray(v.richText)) return v.richText.map((part) => part.text ?? '').join('').trim();
    if ('formula' in value || 'sharedFormula' in value) return cellText(v.result);
    if ('hyperlink' in value) {
      const text = cellText(v.text);
      const link = cellText(v.hyperlink);
      // "Email Anna" or "View profile" shown over a link: the address is what the lead needs.
      if (/^mailto:/i.test(link) && !text.includes('@')) return link.replace(/^mailto:/i, '').replace(/\?.*$/, '');
      if (/linkedin\.com\//i.test(link) && !/linkedin\.com\//i.test(text)) return link;
      return text || link.replace(/^mailto:/i, '');
    }
    if ('error' in value) return String(v.error);
  }
  return '';
}

function columnLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const noHeading = (column: number) => `Column ${columnLetter(column)} has no heading.`;
const isBlank = (cells: string[]) => cells.every((c) => c === '');
const usedWidth = (cells: string[]) => cells.findLastIndex((c) => c !== '') + 1;

/**
 * People jot extra notes in the unheaded cells beside the remarks. Adds them to the
 * remarks, so they are not left behind. Returns the columns that were added.
 */
function keepStrayNotes(notes: number | undefined, rows: ImportRow[], unheaded: number[]): number[] {
  const stray = notes === undefined ? [] : unheaded.filter((i) => i > notes);
  for (const row of rows) {
    const extra = stray.map((i) => row.cells[i]).filter(Boolean);
    if (notes !== undefined && extra.length > 0) {
      row.cells[notes] = [row.cells[notes], ...extra].filter(Boolean).join('\n');
    }
  }
  return stray;
}

const rowRange = (rows: number[]) => (rows.length === 1 ? `Row ${rows[0]}` : `Rows ${rows[0]} to ${rows[rows.length - 1]}`);

/**
 * Turns the cells of a sheet into headings and data rows. The heading row is found, not
 * assumed: blank rows and title rows above it are skipped. A sheet without headings
 * (its first row is already data) keeps every row. The layout checker then decides which
 * column holds which field.
 */
export function buildSheet(name: string, grid: ImportRow[]): SheetData {
  const empty = (problem: string): SheetData => ({
    name,
    headers: [],
    rows: [],
    warnings: [],
    problem,
    layout: { mapping: {}, choices: [], warnings: [] },
    headingRow: null,
    columnFilled: [],
  });
  const filled = grid.filter((r) => !isBlank(r.cells));
  if (filled.length === 0) return empty('This sheet is empty.');

  const headingIndex = findHeadingRow(filled);
  const header = headingIndex === null ? null : filled[headingIndex]!;
  const skippedAbove = headingIndex === null ? [] : filled.slice(0, headingIndex).map((r) => r.rowNumber);
  const firstData = header ? header.rowNumber + 1 : filled[0]!.rowNumber;
  const last = filled[filled.length - 1]!;
  const dataCount = last.rowNumber - firstData + 1;
  if (dataCount <= 0) return empty('This sheet has column headings but no rows to import.');
  if (dataCount > MAX_IMPORT_ROWS) {
    return empty(
      `This sheet has ${dataCount.toLocaleString('en-US')} rows. Import at most ${MAX_IMPORT_ROWS.toLocaleString('en-US')} at a time.`,
    );
  }

  const body = filled.filter((r) => r.rowNumber >= firstData - (header ? 1 : 0));
  const width = body.reduce((max, r) => Math.max(max, usedWidth(r.cells)), 0);
  if (width > MAX_IMPORT_COLUMNS) return empty(`This sheet has more than ${MAX_IMPORT_COLUMNS} columns.`);

  const byNumber = new Map(grid.map((r) => [r.rowNumber, r.cells]));
  const rows = Array.from({ length: dataCount }, (_, i) => {
    const rowNumber = firstData + i;
    const cells = byNumber.get(rowNumber) ?? [];
    return { rowNumber, cells: Array.from({ length: width }, (_, c) => cells[c] ?? '') };
  });

  const warnings: string[] = [];
  if (skippedAbove.length > 0) warnings.push(`${rowRange(skippedAbove)} above the headings (row ${header!.rowNumber}) was not imported.`);
  if (!header) warnings.push('No row of headings was found, so every row is treated as data and columns are recognised by their values.');

  const seen = new Map<string, number>();
  const unheaded: number[] = [];
  const hasData = (column: number) => rows.some((r) => r.cells[column] !== '');
  const headers = Array.from({ length: width }, (_, i) => {
    let heading = header?.cells[i] ?? '';
    if (!heading) {
      heading = `Column ${columnLetter(i)}`;
      // A blank column is simply ignored; only a column with something in it is worth a warning.
      if (header && hasData(i)) {
        unheaded.push(i);
        warnings.push(noHeading(i));
      }
    }
    const count = (seen.get(heading.toLowerCase()) ?? 0) + 1;
    seen.set(heading.toLowerCase(), count);
    if (count > 1) {
      warnings.push(`The heading "${heading}" appears more than once.`);
      heading = `${heading} (${count})`;
    }
    return heading;
  });

  const layout = detectLayout(headers, rows);
  const claimed = new Set(Object.values(layout.mapping));
  const strayCandidates = unheaded.filter((i) => !claimed.has(i));
  for (const i of keepStrayNotes(layout.mapping.notes, rows, strayCandidates)) {
    const at = warnings.indexOf(noHeading(i));
    warnings[at] += ' Its text is added to the remarks.';
  }
  warnings.push(...layout.warnings);

  return {
    name,
    headers,
    rows,
    warnings,
    problem: null,
    layout,
    headingRow: header?.rowNumber ?? null,
    columnFilled: countFilled(width, rows),
  };
}
