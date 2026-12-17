import { useState } from 'react';
import { Link } from 'react-router';
import { Download } from 'lucide-react';
import type { ImportOutcome, ImportResult } from '@shared/types/leads';
import { Button, Card, SelectField, StatCard, StatusBadge, useToast, type BadgeTone } from '../../../components/ui';
import { api, errorMessage } from '../../../services/api';
import { PagedRows } from './PagedRows';

const OUTCOMES: Record<ImportOutcome, { label: string; tone: BadgeTone }> = {
  created: { label: 'Added', tone: 'success' },
  updated: { label: 'Updated', tone: 'info' },
  skipped: { label: 'Skipped', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  merged: { label: 'Merged', tone: 'info' },
};

export function ResultStep({
  token,
  result,
  onAnother,
  onDone,
}: {
  token: string;
  result: ImportResult;
  onAnother: () => void;
  onDone: () => void;
}) {
  const problems = result.rows.filter((r) => r.outcome === 'skipped' || r.outcome === 'failed' || r.outcome === 'merged' || r.warnings.length > 0);
  const [view, setView] = useState(problems.length > 0 ? 'problems' : 'all');
  const toast = useToast();

  async function saveReport() {
    try {
      const saved = await api.import.saveReport(token);
      if (saved) toast.success('Report saved', saved.filePath);
    } catch (err) {
      toast.error('The report was not saved', errorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {result.otherSheets.length > 0 && (
        <Card>
          <p className="text-sm text-slate-700">
            Imported the sheet "{result.sheetName}". The other {result.otherSheets.length === 1 ? 'sheet was' : 'sheets were'} not imported:{' '}
            {result.otherSheets.map((name) => `"${name}"`).join(', ')}. To import {result.otherSheets.length === 1 ? 'it' : 'one of them'},
            choose the file again and pick that sheet.
          </p>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <StatCard label="Rows in file" value={result.total} />
        <StatCard label="Added" value={result.created} />
        <StatCard label="Updated" value={result.updated} />
        <StatCard label="Merged" value={result.merged} hint="Same person on several rows" />
        <StatCard label="Skipped" value={result.skipped} />
        <StatCard label="Failed" value={result.failed} />
      </div>

      <Card
        title="What happened to each row"
        actions={
          problems.length > 0 && (
            <Button variant="secondary" size="sm" icon={<Download size={14} aria-hidden="true" />} onClick={() => void saveReport()}>
              Save error report
            </Button>
          )
        }
        flush
      >
        <div className="border-b border-slate-100 px-5 py-3">
          <SelectField
            label="Show"
            containerClassName="max-w-xs"
            options={[
              { value: 'all', label: `All rows (${result.rows.length})` },
              { value: 'problems', label: `Skipped, failed, merged or with warnings (${problems.length})` },
            ]}
            value={view}
            onChange={(e) => setView(e.target.value)}
          />
        </div>
        <PagedRows
          key={view}
          caption="Import results"
          headers={['Row', 'Result', 'Name', 'Details']}
          rows={view === 'problems' ? problems : result.rows}
          renderRow={(r) => (
            <tr key={r.rowNumber}>
              <td className="text-slate-500">{r.rowNumber}</td>
              <td>
                <StatusBadge status={OUTCOMES[r.outcome].label} tone={OUTCOMES[r.outcome].tone} />
              </td>
              <td>
                {r.leadId ? (
                  <Link to={`/leads/${r.leadId}`} className="text-brand-700 hover:underline">
                    {r.contactName || 'Open lead'}
                  </Link>
                ) : (
                  r.contactName
                )}
              </td>
              <td className="text-slate-600">
                {r.message}
                {r.warnings.map((w) => (
                  <span key={w} className="block text-xs text-amber-800">
                    {w}
                  </span>
                ))}
              </td>
            </tr>
          )}
        />
      </Card>

      <div className="flex justify-between gap-2">
        <Button variant="secondary" onClick={onAnother}>
          Import another file
        </Button>
        <Button onClick={onDone}>Go to leads</Button>
      </div>
    </div>
  );
}
