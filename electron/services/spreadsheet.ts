import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { ExportFormat } from '../../shared/constants/lead';
import { AppError } from '../ipc/errors';

/** Excel runs a CSV cell starting with one of these as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * A signed number with a space between two groups, such as "+91 90000 00001" or
 * "+1 (202) 555-0100". It is not a valid formula, so Excel keeps it as text.
 */
const SPACED_PHONE = /^[+-][\d ().-]*[\d)] +[\d(][\d ().-]*$/;

/**
 * True if Excel would not show the cell as written: it would run it as a formula
 * ("+91-90000-00001" becomes -89910), or read a phone number as a number and lose
 * the leading zero, the "+", or digits to scientific notation.
 */
function excelWouldChange(value: string): boolean {
  if (SPACED_PHONE.test(value)) return false;
  if (FORMULA_START.test(value)) return true;
  if (!/^[\d().]+$/.test(value) || value.replace(/\D/g, '').length < 7) return false;
  // Leading zero, 12 or more digits, "(123)" read as negative, or a decimal point.
  return /^(0\d+|\d{12,}|\(\d+(\.\d+)?\)|\d+\.\d+)$/.test(value);
}

/** Whether an apostrophe in front of this text is one that guardCsvCell may have added. */
function isGuarded(value: string): boolean {
  if (!value.startsWith("'")) return false;
  const bare = value.replace(/^'+/, '');
  return FORMULA_START.test(bare) || excelWouldChange(bare);
}

/**
 * Puts an apostrophe in front of text Excel would change, so it stays text. A value that
 * already looks guarded gets one more, so unguardCsvCell always returns the original.
 */
export function guardCsvCell(value: string): string {
  return excelWouldChange(value) || isGuarded(value) ? `'${value}` : value;
}

/** Removes the apostrophe added by guardCsvCell, so an exported file imports unchanged. */
export function unguardCsvCell(value: string): string {
  return isGuarded(value) ? value.slice(1) : value;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const data = [headers, ...rows].map((row) => row.map(guardCsvCell));
  // The byte order mark makes Excel read the file as UTF-8.
  return `\uFEFF${Papa.unparse(data, { newline: '\r\n' })}\r\n`;
}

/** Writes a table as CSV or as an Excel workbook with every cell stored as text. */
export async function writeTable(
  filePath: string,
  format: ExportFormat,
  sheetName: string,
  headers: string[],
  rows: string[][],
): Promise<void> {
  let content: string | Uint8Array;
  if (format === 'csv') {
    content = toCsv(headers, rows);
  } else {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = headers.map((header) => ({
      width: Math.min(40, Math.max(14, header.length + 4)),
      style: { numFmt: '@' },
    }));
    sheet.addRow(headers).font = { bold: true };
    for (const row of rows) sheet.addRow(row);
    content = new Uint8Array(await workbook.xlsx.writeBuffer());
  }
  try {
    await fs.writeFile(filePath, content);
  } catch (err) {
    throw new AppError(
      'INTERNAL',
      'The file could not be saved. If it is open in Excel, close it, or choose another location.',
      { cause: err },
    );
  }
}
