import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { DELETE_ALL_WORD, RESET_WORD } from '@shared/schemas/deletion';
import { DeletionDialog, removedSummary } from '../../components/data/DeletionDialog';
import { Button, Card, useToast } from '../../components/ui';
import { api } from '../../services/api';

type Action = 'delete-all' | 'reset' | null;

/** The two ways to clear the app: delete every lead, or start again from nothing. */
export function DataCard() {
  const toast = useToast();
  const [action, setAction] = useState<Action>(null);
  const [savedTo, setSavedTo] = useState<string | null>(null);

  function finished(title: string, summary: string, backupPath: string) {
    setAction(null);
    setSavedTo(backupPath);
    toast.show({
      tone: 'success',
      title,
      message: `${summary} A backup was saved first.`,
    });
  }

  return (
    <Card
      title="Data"
      description="Remove your data from the app. A backup is always saved first, so you can restore it from the section above."
    >
      <div className="flex flex-col divide-y divide-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="max-w-xl">
            <h3 className="text-sm font-medium text-slate-900">Delete all leads</h3>
            <p className="text-xs text-slate-500">
              Removes every lead with its calls, follow-ups, reminders and meetings. Companies, upload history, settings
              and message templates stay.
            </p>
          </div>
          <Button
            variant="danger"
            icon={<Trash2 size={15} aria-hidden="true" />}
            onClick={() => setAction('delete-all')}
          >
            Delete all leads
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <div className="max-w-xl">
            <h3 className="text-sm font-medium text-slate-900">Reset the app</h3>
            <p className="text-xs text-slate-500">
              Starts again from nothing: removes all leads, companies, calls, follow-ups, reminders, meetings, upload
              history and saved end-of-day summaries. Your settings, lists and message templates are kept.
            </p>
          </div>
          <Button variant="danger" icon={<RotateCcw size={15} aria-hidden="true" />} onClick={() => setAction('reset')}>
            Reset the app
          </Button>
        </div>
      </div>
      {savedTo && (
        <p
          role="status"
          className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm break-all text-emerald-800 select-text"
        >
          The backup saved before deleting: {savedTo}
        </p>
      )}

      <DeletionDialog
        open={action === 'delete-all'}
        title="Delete all leads?"
        question="Every lead will be deleted, with its calls, follow-ups, reminders and meetings."
        keeps="Companies, upload history, settings and message templates stay."
        confirmLabel="Delete all leads"
        confirmWord={DELETE_ALL_WORD}
        loadPreview={api.data.deleteAllPreview}
        run={api.data.deleteAll}
        onCancel={() => setAction(null)}
        onDone={(r) => finished('All leads deleted', removedSummary(r.removed), r.backupPath)}
      />
      <DeletionDialog
        open={action === 'reset'}
        title="Reset the app?"
        question="The app will go back to how it was when first installed: no leads, companies, calls, follow-ups, reminders, meetings or upload history."
        keeps="Your settings, lists (statuses, outcomes, categories) and message templates are kept."
        confirmLabel="Reset the app"
        confirmWord={RESET_WORD}
        loadPreview={api.data.resetPreview}
        run={api.data.reset}
        onCancel={() => setAction(null)}
        onDone={(r) => finished('The app was reset', removedSummary(r.removed), r.backupPath)}
      />
    </Card>
  );
}
