import { IMPORT_FIELDS, type ImportFieldKey } from '@shared/constants/lead';
import type { ColumnMapping } from '@shared/schemas/import';
import type { ImportFileInfo, ImportSheetPreview } from '@shared/types/leads';
import { Button, Card, SelectField } from '../../../components/ui';
import { controlClass } from '../../../components/ui/FormField';
import { cn } from '../../../utils/cn';
import { plural } from '../../../utils/format';

export function MapStep({
  file,
  preview,
  mapping,
  busy,
  onMapping,
  onSheet,
  onChooseFile,
  onNext,
}: {
  file: ImportFileInfo;
  preview: ImportSheetPreview;
  mapping: ColumnMapping;
  busy: boolean;
  onMapping: (mapping: ColumnMapping) => void;
  onSheet: (sheet: number) => void;
  onChooseFile: () => void;
  onNext: () => void;
}) {
  const used = new Set(Object.values(mapping).filter((v) => v !== undefined));
  // Other notes-like columns are joined into the Remarks while the Remarks column is the one that was found.
  if (mapping.notes !== undefined && preview.notesColumns.includes(mapping.notes)) preview.notesColumns.forEach((c) => used.add(c));
  const otherSheets = file.sheets.filter((_, i) => i !== preview.sheet).map((s) => `"${s.name}"`);
  // Blank columns with no heading are simply ignored; they are not worth mentioning.
  const unused = preview.headers.filter((h, i) => !used.has(i) && !(preview.columnFilled[i] === 0 && /^Column [A-Z]+$/.test(h)));
  const needsName = mapping.contactName === undefined && mapping.firstName === undefined && mapping.lastName === undefined;
  const columnOptions = preview.headers.map((header, i) => ({ value: String(i), label: header }));

  function map(key: ImportFieldKey, value: string) {
    const next = { ...mapping };
    if (value === '') delete next[key];
    else next[key] = Number(value);
    onMapping(next);
  }

  return (
    <div className="flex flex-col gap-4">
      {file.sheets.length > 1 && (
        <Card>
          <SelectField
            label="Sheet to import"
            hint="One sheet is imported at a time."
            containerClassName="max-w-md"
            options={file.sheets.map((s, i) => ({ value: String(i), label: `${s.name} (${plural(s.rowCount, 'row')})` }))}
            value={String(preview.sheet)}
            disabled={busy}
            onChange={(e) => onSheet(Number(e.target.value))}
          />
          {file.openedSheetNote !== null && file.preview.sheet === preview.sheet && (
            <p className="mt-3 text-xs text-slate-700">{file.openedSheetNote}</p>
          )}
          <p className="mt-3 text-xs text-slate-700">
            This file has {file.sheets.length} sheets. Only the sheet "{file.sheets[preview.sheet]?.name}" will be imported. Not imported:{' '}
            {otherSheets.join(', ')}. To import another sheet, choose it above and import again afterwards.
          </p>
        </Card>
      )}

      {preview.problem ? (
        <Card>
          <p role="alert" className="text-sm text-red-700">
            {preview.problem}
          </p>
        </Card>
      ) : (
        <>
          <Card
            title="Preview"
            description={`First ${preview.sampleRows.length} of ${plural(preview.rowCount, 'row')}.`}
            flush
          >
            {preview.warnings.length > 0 && (
              <ul className="border-b border-slate-100 bg-amber-50 px-5 py-2 text-xs text-amber-900">
                {preview.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <caption className="sr-only">File preview</caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th scope="col" className="px-3 py-2 text-left font-semibold text-slate-500">
                      Row
                    </th>
                    {preview.headers.map((h, i) => (
                      <th key={i} scope="col" className="px-3 py-2 text-left font-semibold whitespace-nowrap text-slate-700">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.sampleRows.map((row) => (
                    <tr key={row.rowNumber} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-1.5 text-slate-400">{row.rowNumber}</td>
                      {row.cells.map((cell, i) => (
                        <td key={i} className="max-w-52 truncate px-3 py-1.5 text-slate-700" title={cell}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card
            title="Columns found"
            description={
              preview.headingRow === null
                ? 'No row of headings was found, so every row is treated as data. Check each choice below.'
                : `Headings are in row ${preview.headingRow}. Check what was chosen and why; change a column if it is wrong.`
            }
            flush
          >
            {needsName && (
              <p role="alert" className="border-b border-slate-100 px-5 py-2 text-xs text-red-700">
                Choose the column with the contact name, or the columns with the first and last name.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">Which column fills each field</caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    {['Field', 'Column', 'Why', 'Rows with a value'].map((h) => (
                      <th key={h} scope="col" className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="[&_td]:px-4 [&_td]:py-2 [&_td]:align-top [&_tr]:border-b [&_tr]:border-slate-100">
                  {IMPORT_FIELDS.map((field) => {
                    const column = mapping[field.key];
                    const choice = preview.fieldChoices.find((c) => c.key === field.key);
                    const unchanged = choice !== undefined && choice.column === column;
                    const filled = column === undefined ? null : (preview.columnFilled[column] ?? 0);
                    return (
                      <tr key={field.key}>
                        <td className="font-medium whitespace-nowrap text-slate-900">
                          {field.label}
                          {field.key === 'notes' && <span className="block text-xs font-normal text-slate-500">Saved as the lead's notes</span>}
                          {field.key === 'contactName' && <span className="block text-xs font-normal text-slate-500">Whole name in one column</span>}
                        </td>
                        <td>
                          <select
                            aria-label={`Column for ${field.label}`}
                            value={column === undefined ? '' : String(column)}
                            onChange={(e) => map(field.key, e.target.value)}
                            className={cn(controlClass, 'w-52 border-slate-300 py-1 text-xs')}
                          >
                            <option value="">Not imported</option>
                            {columnOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="max-w-md text-xs text-slate-600">
                          {column === undefined
                            ? 'No matching column.'
                            : unchanged
                              ? choice.reason
                              : 'Chosen by you.'}
                        </td>
                        <td className="text-xs whitespace-nowrap text-slate-600">
                          {filled === null ? '' : `${filled.toLocaleString('en-US')} of ${plural(preview.rowCount, 'row')}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {unused.length > 0 && (
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
                {plural(unused.length, 'column')} will not be imported: {unused.join(', ')}.
              </p>
            )}
          </Card>
        </>
      )}

      <div className="flex justify-between gap-2">
        <Button variant="secondary" onClick={onChooseFile} disabled={busy}>
          Choose another file
        </Button>
        <Button onClick={onNext} loading={busy} disabled={needsName || preview.problem !== null}>
          Check rows
        </Button>
      </div>
    </div>
  );
}
