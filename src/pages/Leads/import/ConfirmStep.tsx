import type { DuplicateAction } from '@shared/constants/lead';
import type { RowDecision } from '@shared/schemas/import';
import type { ImportAnalysis } from '@shared/types/leads';
import { Button, Card } from '../../../components/ui';
import { plural } from '../../../utils/format';
import { planImport } from './plan';

export function ConfirmStep({
  analysis,
  duplicateAction,
  decisions,
  busy,
  onBack,
  onImport,
}: {
  analysis: ImportAnalysis;
  duplicateAction: DuplicateAction;
  decisions: ReadonlyMap<number, RowDecision>;
  busy: boolean;
  onBack: () => void;
  onImport: () => void;
}) {
  const plan = planImport(analysis, duplicateAction, decisions);
  const changes = plan.add + plan.update;

  return (
    <Card title="Ready to import" description={`${plural(analysis.counts.total, 'row')} in the file.`}>
      <ul className="flex flex-col gap-1.5 text-sm text-slate-700">
        <li>
          <strong>{plural(plan.add, 'new lead')}</strong> will be added.
        </li>
        <li>
          {plan.update > 0 ? (
            <>
              <strong>{plural(plan.update, 'saved lead')}</strong> will be updated.
            </>
          ) : (
            'No saved lead will be changed.'
          )}
        </li>
        {plan.unchanged > 0 && (
          <li>{plural(plan.unchanged, 'matching row')} will change nothing: there is nothing new to add.</li>
        )}
        {plan.skipDuplicates > 0 && <li>{plural(plan.skipDuplicates, 'duplicate row')} will be skipped.</li>}
        {plan.errors > 0 && <li>{plural(plan.errors, 'row')} with errors will not be imported.</li>}
        {plan.merged > 0 && <li>{plural(plan.merged, 'row')} repeat a person already in the file and will be merged into that lead.</li>}
        {plan.blank > 0 && <li>{plural(plan.blank, 'empty row')} will be skipped.</li>}
      </ul>
      {changes === 0 && <p className="mt-3 text-sm text-amber-800">With these choices nothing would be imported.</p>}
      <div className="mt-5 flex justify-between gap-2">
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button onClick={onImport} loading={busy} disabled={changes === 0}>
          Import now
        </Button>
      </div>
    </Card>
  );
}
