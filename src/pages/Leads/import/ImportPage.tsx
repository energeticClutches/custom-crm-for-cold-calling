import { useState } from 'react';
import { ArrowLeft, FileSpreadsheet } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { DuplicateAction } from '@shared/constants/lead';
import type { ColumnMapping, RowDecision } from '@shared/schemas/import';
import type { ImportAnalysis, ImportFileInfo, ImportResult, ImportSheetPreview } from '@shared/types/leads';
import { Button, Card, EmptyState, ErrorState } from '../../../components/ui';
import { api, errorMessage } from '../../../services/api';
import { cn } from '../../../utils/cn';
import { CheckStep } from './CheckStep';
import { ConfirmStep } from './ConfirmStep';
import { MapStep } from './MapStep';
import { ResultStep } from './ResultStep';

const STEPS = ['Choose file', 'Map columns', 'Check rows', 'Confirm', 'Results'];

/** Where the wizard is. Each stage holds only what that stage and later ones need. */
interface Wizard {
  step: number;
  file: ImportFileInfo | null;
  preview: ImportSheetPreview | null;
  mapping: ColumnMapping;
  analysis: ImportAnalysis | null;
  duplicateAction: DuplicateAction;
  decisions: ReadonlyMap<number, RowDecision>;
  result: ImportResult | null;
}

const START: Wizard = {
  step: 0,
  file: null,
  preview: null,
  mapping: {},
  analysis: null,
  duplicateAction: 'skip',
  decisions: new Map(),
  result: null,
};

export function ImportPage() {
  const [wizard, setWizard] = useState<Wizard>(START);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { step, file, preview, mapping, analysis, duplicateAction, decisions, result } = wizard;
  const update = (patch: Partial<Wizard>) => setWizard((w) => ({ ...w, ...patch }));

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const chooseFile = () =>
    attempt(async () => {
      const chosen = await api.import.selectFile();
      if (chosen) {
        setWizard({ ...START, step: 1, file: chosen, preview: chosen.preview, mapping: chosen.preview.suggestedMapping });
      }
    });

  const chooseSheet = (sheet: number) =>
    attempt(async () => {
      const next = await api.import.preview({ token: file!.token, sheet });
      update({ preview: next, mapping: next.suggestedMapping });
    });

  const check = () =>
    attempt(async () => {
      const checked = await api.import.analyse({ token: file!.token, sheet: preview!.sheet, mapping });
      update({ step: 2, analysis: checked, decisions: new Map() });
    });

  const run = () =>
    attempt(async () => {
      const done = await api.import.run({
        token: file!.token,
        sheet: preview!.sheet,
        mapping,
        duplicateAction,
        decisions: [...decisions.values()],
      });
      update({ step: 4, result: done });
    });

  const goTo = (target: number) => {
    setError(null);
    update({ step: target });
  };

  return (
    <div className="flex flex-col gap-4">
      <Link to="/leads" className="inline-flex items-center gap-1.5 self-start text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} aria-hidden="true" /> All leads
      </Link>
      <h2 className="text-base font-semibold text-slate-900">
        Import leads{file && <span className="font-normal text-slate-500"> from {file.fileName}</span>}
      </h2>

      <ol aria-label="Import steps" className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((name, i) => (
          <li
            key={name}
            aria-current={i === step ? 'step' : undefined}
            className={cn(
              'rounded-full px-3 py-1 font-medium',
              i === step ? 'bg-brand-600 text-white' : i < step ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500',
            )}
          >
            {i + 1}. {name}
          </li>
        ))}
      </ol>

      {error && (
        <Card>
          <ErrorState message={error} />
        </Card>
      )}

      {step === 0 && (
        <Card>
          <EmptyState
            icon={<FileSpreadsheet size={20} aria-hidden="true" />}
            title="Choose an Excel or CSV file"
            description="Columns can be in any order and the headings need not be in the first row: the app finds the columns itself. You can check and change everything before anything is saved."
            action={
              <Button loading={busy} onClick={() => void chooseFile()}>
                Choose file
              </Button>
            }
          />
        </Card>
      )}

      {step === 1 && file && preview && (
        <MapStep
          file={file}
          preview={preview}
          mapping={mapping}
          busy={busy}
          onMapping={(next) => update({ mapping: next })}
          onSheet={(sheet) => void chooseSheet(sheet)}
          onChooseFile={() => void chooseFile()}
          onNext={() => void check()}
        />
      )}

      {step === 2 && analysis && (
        <CheckStep
          analysis={analysis}
          duplicateAction={duplicateAction}
          decisions={decisions}
          onDuplicateAction={(action) => update({ duplicateAction: action })}
          onDecisions={(next) => update({ decisions: next })}
          onBack={() => goTo(1)}
          onNext={() => goTo(3)}
        />
      )}

      {step === 3 && analysis && (
        <ConfirmStep
          analysis={analysis}
          duplicateAction={duplicateAction}
          decisions={decisions}
          busy={busy}
          onBack={() => goTo(2)}
          onImport={() => void run()}
        />
      )}

      {step === 4 && file && result && (
        <ResultStep
          token={file.token}
          result={result}
          onAnother={() => {
            setError(null);
            setWizard(START);
          }}
          onDone={() => navigate('/leads')}
        />
      )}
    </div>
  );
}
