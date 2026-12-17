import { DUPLICATE_REASON_LABELS, type DuplicateAction } from '@shared/constants/lead';
import type { RowDecision } from '@shared/schemas/import';
import type { ImportAnalysis, ImportRowCheck } from '@shared/types/leads';
import { Button, Card, StatCard } from '../../../components/ui';
import { controlClass } from '../../../components/ui/FormField';
import { cn } from '../../../utils/cn';
import { plural } from '../../../utils/format';
import { PagedRows } from './PagedRows';

const CHOICES: { value: DuplicateAction; label: string; description: string }[] = [
  { value: 'skip', label: 'Skip them', description: 'Saved leads stay exactly as they are.' },
  {
    value: 'create',
    label: 'Import them as new leads',
    description: 'Saved leads stay as they are and the rows are added next to them.',
  },
  {
    value: 'update',
    label: 'Update the saved lead',
    description:
      'Non-empty values from the file replace the saved ones (a blank alternative number is filled) and remarks are added to the notes. Names and companies are not changed. Rows whose name differs from the saved lead are skipped.',
  },
];

export function CheckStep({
  analysis,
  duplicateAction,
  decisions,
  onDuplicateAction,
  onDecisions,
  onBack,
  onNext,
}: {
  analysis: ImportAnalysis;
  duplicateAction: DuplicateAction;
  decisions: ReadonlyMap<number, RowDecision>;
  onDuplicateAction: (action: DuplicateAction) => void;
  onDecisions: (decisions: Map<number, RowDecision>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { counts, rows } = analysis;
  const invalid = rows.filter((r) => r.state === 'invalid');
  const duplicates = rows.filter((r) => r.state === 'duplicate');
  const merged = rows.filter((r) => r.state === 'merged');
  const warned = rows.filter((r) => r.state !== 'invalid' && r.state !== 'merged' && r.warnings.length > 0);

  /** "" means follow the choice made for all duplicates. */
  function decide(rowNumber: number, value: string) {
    const next = new Map(decisions);
    const [action, leadId] = value.split(':');
    if (!value) next.delete(rowNumber);
    else next.set(rowNumber, { rowNumber, action: action as DuplicateAction, leadId: leadId ? Number(leadId) : null });
    onDecisions(next);
  }

  const valueOf = (rowNumber: number) => {
    const d = decisions.get(rowNumber);
    return !d ? '' : d.leadId ? `${d.action}:${d.leadId}` : d.action;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="New leads" value={counts.new} />
        <StatCard label="Possible duplicates" value={counts.duplicate} />
        <StatCard label="Rows with errors" value={counts.invalid} hint="Will not be imported" />
        <StatCard label="Same person again" value={counts.merged} hint="Merged into the first row" />
        <StatCard label="Empty rows" value={counts.blank} hint="Will be skipped" />
      </div>

      {invalid.length > 0 && (
        <Card title="Rows with errors" description="Fix these in the file and import it again, or continue without them." flush>
          <PagedRows
            caption="Rows with errors"
            headers={['Row', 'Name', 'Problem']}
            rows={invalid}
            renderRow={(r) => (
              <tr key={r.rowNumber}>
                <td className="text-slate-500">{r.rowNumber}</td>
                <td>{r.contactName}</td>
                <td className="text-red-700">{r.errors.join(' ')}</td>
              </tr>
            )}
          />
        </Card>
      )}

      {duplicates.length > 0 && (
        <Card title="Possible duplicates" flush>
          <fieldset className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4">
            <legend className="sr-only">What to do with duplicates</legend>
            <p className="text-sm font-medium text-slate-900">What should happen to duplicates?</p>
            {CHOICES.map((c) => (
              <label key={c.value} className="flex items-start gap-2.5 text-sm">
                <input
                  type="radio"
                  name="duplicate-action"
                  checked={duplicateAction === c.value}
                  onChange={() => onDuplicateAction(c.value)}
                  className="mt-1 accent-brand-600"
                />
                <span>
                  <span className="font-medium text-slate-900">{c.label}</span>
                  <span className="block text-xs text-slate-500">{c.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <PagedRows
            caption="Possible duplicates"
            headers={['Row', 'In the file', 'Looks like', 'This row']}
            rows={duplicates}
            renderRow={(r) => (
              <tr key={r.rowNumber}>
                <td className="text-slate-500">{r.rowNumber}</td>
                <td>
                  <span className="font-medium text-slate-900">{r.contactName}</span>
                  <span className="block text-xs text-slate-500">
                    {[r.companyName, r.mobileNumber, r.email].filter(Boolean).join(' · ')}
                  </span>
                </td>
                <td>
                  <Matches row={r} />
                </td>
                <td>
                  <select
                    aria-label={`What to do with row ${r.rowNumber}`}
                    value={valueOf(r.rowNumber)}
                    onChange={(e) => decide(r.rowNumber, e.target.value)}
                    className={cn(controlClass, 'w-52 border-slate-300 py-1 text-xs')}
                  >
                    <option value="">Same as above</option>
                    <option value="skip">Skip</option>
                    <option value="create">Import as new</option>
                    {r.matches.map((m) => (
                      <option key={m.leadId} value={`update:${m.leadId}`}>
                        Update {m.contactName}
                        {m.companyName ? ` (${m.companyName})` : ''}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            )}
          />
        </Card>
      )}

      {merged.length > 0 && (
        <Card
          title="Same person on several rows"
          description="These rows are folded into the first row of the same person. Later rows only fill blanks; an extra number goes in the alternative number and remarks are joined."
          flush
        >
          <PagedRows
            caption="Merged rows"
            headers={['Row', 'Name', 'Merged into']}
            rows={merged}
            renderRow={(r) => (
              <tr key={r.rowNumber}>
                <td className="text-slate-500">{r.rowNumber}</td>
                <td>{r.contactName}</td>
                <td className="text-slate-600">Row {r.mergedInto}</td>
              </tr>
            )}
          />
        </Card>
      )}

      {warned.length > 0 && (
        <Card title="Notes about some rows" description="These rows can still be imported." flush>
          <PagedRows
            caption="Warnings"
            headers={['Row', 'Name', 'Note']}
            rows={warned}
            renderRow={(r) => (
              <tr key={r.rowNumber}>
                <td className="text-slate-500">{r.rowNumber}</td>
                <td>{r.contactName}</td>
                <td className="text-slate-600">{r.warnings.join(' ')}</td>
              </tr>
            )}
          />
        </Card>
      )}

      {invalid.length === 0 && duplicates.length === 0 && (
        <p className="text-sm text-slate-600">{plural(counts.new, 'row')} checked with no errors or duplicates.</p>
      )}

      <div className="flex justify-between gap-2">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext}>Continue</Button>
      </div>
    </div>
  );
}

function Matches({ row }: { row: ImportRowCheck }) {
  return (
    <ul className="flex flex-col gap-1">
      {row.matches.map((m) => (
        <li key={m.leadId}>
          <span className="text-slate-900">
            {m.contactName}
            {m.companyName ? ` at ${m.companyName}` : ''}
            {m.archived ? ' (archived)' : ''}
          </span>
          <span className="block text-xs text-slate-500">
            {m.reasons.map((reason) => DUPLICATE_REASON_LABELS[reason]).join(', ')}
            {!m.sameName && '. Different name'}
          </span>
        </li>
      ))}
      {row.sameAsRows.length > 0 && (
        <li className="text-xs text-slate-500">Repeats row {row.sameAsRows.join(', ')} of this file</li>
      )}
    </ul>
  );
}
