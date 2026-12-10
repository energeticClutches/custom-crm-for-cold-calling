import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { ExportFormat } from '../../shared/constants/lead';
import { AppError } from '../ipc/errors';

/**
 * A CSV cell starting with = + - @ is run as a formula by Excel. Prefix those with an
 * apostrophe, except plain phone numbers such as "+91 90000 00001".
 */
export function guardCsvCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) && !/^[+-][\d\s().-]*$/.test(value) ? `'${value}` : value;
}

/** Removes the apostrophe added by guardCsvCell, so an exported file imports unchanged. */
export function unguardCsvCell(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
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
