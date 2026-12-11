import { useState } from 'react';
import { DatabaseBackup, RotateCcw } from 'lucide-react';
import type { BackupPreview } from '@shared/types/settings';
import { Button, Card, ConfirmDialog, Modal } from '../../components/ui';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDateTime, plural } from '../../utils/format';

type Outcome = { tone: 'good' | 'bad'; text: string } | null;

/** Saves a backup to a folder the user picks, and restores one after checking and asking. */
export function BackupCard() {
  const formats = useDateFormats();
  const [busy, setBusy] = useState<'backup' | 'choose' | 'restore' | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [safetyCopy, setSafetyCopy] = useState<string | null>(null);

  async function run(what: 'backup' | 'choose' | 'restore', action: () => Promise<void>) {
    setBusy(what);
    setOutcome(null);
    try {
      await action();
    } catch (err) {
      setOutcome({ tone: 'bad', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  const backUp = () =>
    run('backup', async () => {
      const saved = await api.backup.create();
      if (saved) setOutcome({ tone: 'good', text: `Backup saved and checked: ${saved.filePath}` });
    });
  const choose = () =>
    run('choose', async () => {
      setPreview(await api.backup.choose());
    });
  const restore = (token: string) =>
    run('restore', async () => {
      try {
        setSafetyCopy((await api.backup.restore(token)).safetyCopyPath);
      } finally {
        setPreview(null);
      }
    });

  /** Every page has to read the restored data afresh. */
  function reload() {
    window.location.hash = '#/dashboard';
    window.location.reload();
  }

  return (
    <Card
      title="Backup and restore"
      description="A backup is one file holding all your data. Keep one somewhere other than this computer."
    >
      <div className="flex flex-wrap gap-2">
        <Button icon={<DatabaseBackup size={15} aria-hidden="true" />} loading={busy === 'backup'} onClick={() => void backUp()}>
          Back up now
        </Button>
        <Button
          variant="secondary"
          icon={<RotateCcw size={15} aria-hidden="true" />}
          loading={busy === 'choose'}
          onClick={() => void choose()}
        >
          Restore from a backup
        </Button>
      </div>
      {outcome && (
        <p
          role={outcome.tone === 'bad' ? 'alert' : 'status'}
          className={
            outcome.tone === 'bad'
              ? 'mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm break-all text-red-700 select-text'
              : 'mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm break-all text-emerald-800 select-text'
          }
        >
          {outcome.text}
        </p>
      )}

      <ConfirmDialog
        open={preview !== null}
        title="Replace your data with this backup?"
        tone="danger"
        confirmLabel="Restore backup"
        busy={busy === 'restore'}
        onCancel={() => setPreview(null)}
        onConfirm={() => preview && void restore(preview.token)}
        message={
          preview && (
            <div className="flex flex-col gap-2">
              <p className="break-all">{preview.filePath}</p>
              <p>
                Saved {formatDateTime(preview.savedAt, formats)}. It holds {plural(preview.leads, 'lead')},{' '}
                {plural(preview.calls, 'call')}, {plural(preview.followups, 'follow-up')} and{' '}
                {plural(preview.meetings, 'meeting')}.
              </p>
              <p>
                Everything now in the app is replaced, settings included. A copy of your current data is saved first.
              </p>
            </div>
          )
        }
      />

      <Modal
        open={safetyCopy !== null}
        title="Backup restored"
        size="sm"
        dismissible={false}
        onClose={reload}
        footer={
          <Button data-autofocus onClick={reload}>
            Continue
          </Button>
        }
      >
        <div className="flex flex-col gap-2 text-sm text-slate-600">
          <p>Your data now matches the backup.</p>
          <p className="break-all select-text">The data you had before was saved to {safetyCopy}</p>
        </div>
      </Modal>
    </Card>
  );
}
