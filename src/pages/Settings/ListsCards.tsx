import { useState } from 'react';
import { Lock } from 'lucide-react';
import { LIST_KEYS, type ListKey } from '@shared/constants/settings';
import type { ListEntry, SettingsLists } from '@shared/types/settings';
import { FormModal } from '../../components/activities/FormModal';
import { Button, Card, ConfirmDialog, TextField, useToast, useUnsavedInput } from '../../components/ui';
import { announceSettingsChange } from '../../hooks/settings-changes';
import { api, errorMessage } from '../../services/api';
import { plural } from '../../utils/format';

const LISTS: Record<ListKey, { title: string; description: string; record: string; renaming: string }> = {
  lead_statuses: {
    title: 'Lead statuses',
    description: 'New, Interested and Converted are built in because the dashboard and reports count them.',
    record: 'lead',
    renaming: 'Leads with this status are renamed too.',
  },
  lead_sources: {
    title: 'Lead sources',
    description: 'Where a lead came from.',
    record: 'lead',
    renaming: 'Leads with this source are renamed too.',
  },
  call_outcomes: {
    title: 'Call outcomes',
    description: 'The standard outcomes are built in because the reports count them. Add your own beside them.',
    record: 'call',
    renaming: 'Calls already saved keep the old name, because call history never changes.',
  },
  followup_categories: {
    title: 'Follow-up categories',
    description: 'The types you can choose for a follow-up.',
    record: 'follow-up',
    renaming: 'Follow-ups already saved keep the old name.',
  },
};

interface Target {
  list: ListKey;
  entry: ListEntry;
}

export function ListsCards({ lists, onChanged }: { lists: SettingsLists; onChanged: () => void }) {
  const toast = useToast();
  const [renaming, setRenaming] = useState<Target | null>(null);
  const [removing, setRemoving] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);

  function changed(message: string) {
    announceSettingsChange();
    onChanged();
    toast.success(message);
  }

  async function remove({ list, entry }: Target) {
    setBusy(true);
    try {
      await api.settings.listRemove({ list, value: entry.value });
      changed(`"${entry.value}" removed`);
    } catch (err) {
      toast.error('Not removed', errorMessage(err));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <>
      {LIST_KEYS.map((list) => (
        <Card key={list} title={LISTS[list].title} description={LISTS[list].description}>
          <ul className="mb-3 max-w-xl divide-y divide-slate-100" aria-label={LISTS[list].title}>
            {lists[list].map((entry) => (
              <li key={entry.value} className="flex min-h-10 items-center gap-3 py-1 text-sm">
                <span className="min-w-0 flex-1 break-words text-slate-900">{entry.value}</span>
                <span className="text-xs text-slate-500">
                  {entry.used > 0 ? plural(entry.used, LISTS[list].record) : 'Not used'}
                </span>
                {entry.locked ? (
                  <span className="flex w-40 items-center justify-end gap-1 text-xs text-slate-500">
                    <Lock size={12} aria-hidden="true" /> Built in
                  </span>
                ) : (
                  <span className="flex w-40 justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Rename ${entry.value}`}
                      onClick={() => setRenaming({ list, entry })}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${entry.value}`}
                      disabled={lists[list].length === 1}
                      onClick={() => setRemoving({ list, entry })}
                    >
                      Remove
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <AddValue list={list} onAdded={(value) => changed(`"${value}" added`)} />
        </Card>
      ))}

      {renaming && (
        <RenameDialog
          target={renaming}
          onClose={() => setRenaming(null)}
          onRenamed={(value) => {
            setRenaming(null);
            changed(`Renamed to "${value}"`);
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title={`Remove "${removing?.entry.value ?? ''}"?`}
        message={
          removing && removing.entry.used > 0
            ? `It will no longer be offered as a choice. ${plural(removing.entry.used, LISTS[removing.list].record)} already using it will keep it.`
            : 'It will no longer be offered as a choice.'
        }
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onConfirm={() => removing && void remove(removing)}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}

function AddValue({ list, onAdded }: { list: ListKey; onAdded: (value: string) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const release = useUnsavedInput(value.trim() !== '', () => setValue(''));

  async function add() {
    setBusy(true);
    try {
      await api.settings.listAdd({ list, value: value.trim() });
      release();
      onAdded(value.trim());
      setValue('');
      setError(undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex max-w-xl items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) void add();
      }}
    >
      <TextField
        label={`Add to ${LISTS[list].title.toLowerCase()}`}
        containerClassName="flex-1"
        maxLength={60}
        value={value}
        error={error}
        onChange={(e) => {
          setValue(e.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit" variant="secondary" className="mt-[1.4rem]" loading={busy} disabled={!value.trim()}>
        Add
      </Button>
    </form>
  );
}

function RenameDialog({
  target,
  onClose,
  onRenamed,
}: {
  target: Target;
  onClose: () => void;
  onRenamed: (value: string) => void;
}) {
  const { list, entry } = target;
  const [value, setValue] = useState(entry.value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = value !== entry.value;

  async function save() {
    if (!value.trim()) {
      setError('Enter a name.');
      return;
    }
    setSaving(true);
    try {
      await api.settings.listRename({ list, from: entry.value, to: value.trim() });
      onRenamed(value.trim());
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <FormModal
      size="sm"
      title={`Rename "${entry.value}"`}
      submitLabel="Rename"
      submitDisabled={!dirty}
      dirty={dirty}
      saving={saving}
      error={error}
      onClose={onClose}
      onSubmit={() => void save()}
    >
      <TextField label="New name" data-autofocus maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} />
      <p className="text-xs text-slate-500">{LISTS[list].renaming}</p>
    </FormModal>
  );
}
