import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ImportBatch } from '@shared/types/leads';
import { DeletionDialog, removedSummary } from '../../components/data/DeletionDialog';
import { LeadsTabs } from '../../components/leads/LeadsTabs';
import { Button, Card, DataTable, ErrorState, LoadingState, useToast, type Column } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api } from '../../services/api';
import { formatDateTime, plural } from '../../utils/format';

/** Every file that was imported, with the leads it still has in the app. */
export function UploadsPage() {
  const list = useAsync(api.import.batches);
  const formats = useDateFormats();
  const toast = useToast();
  const [target, setTarget] = useState<ImportBatch | null>(null);

  const columns: Column<ImportBatch>[] = [
    {
      key: 'fileName',
      header: 'File',
      render: (b) => <span className="font-medium text-slate-900">{b.fileName}</span>,
    },
    {
      key: 'importedAt',
      header: 'Uploaded',
      render: (b) => formatDateTime(b.importedAt, formats),
    },
    {
      key: 'leadsCreated',
      header: 'Leads created',
      align: 'right',
      render: (b) => b.leadsCreated.toLocaleString('en-US'),
    },
    {
      key: 'leadCount',
      header: 'Leads still in the app',
      align: 'right',
      render: (b) => b.leadCount.toLocaleString('en-US'),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (b) => (
        <Button
          variant="secondary"
          size="sm"
          disabled={b.leadCount === 0}
          icon={<Trash2 size={14} aria-hidden="true" />}
          aria-label={`Delete these leads from ${b.fileName}`}
          onClick={() => setTarget(b)}
        >
          Delete these leads
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <LeadsTabs />
      <Card
        title="Uploads"
        description="Every file you imported. Leads added by hand, and leads imported before this list existed, are not shown here."
        flush
      >
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !list.data ? (
          <LoadingState />
        ) : (
          <DataTable
            caption="Uploads"
            columns={columns}
            rows={list.data}
            rowKey={(b) => b.id}
            emptyTitle="No uploads yet"
            emptyDescription="Files you import from Excel or CSV will be listed here."
          />
        )}
      </Card>

      {target && (
        <DeletionDialog
          open
          title="Delete the leads from this upload?"
          question={
            <>
              {plural(target.leadCount, 'lead')} from <strong className="break-all">{target.fileName}</strong> will be
              deleted, with their calls, follow-ups, reminders and meetings. Leads from other uploads stay.
            </>
          }
          confirmLabel="Delete these leads"
          loadPreview={() => api.import.deleteBatchPreview(target.id)}
          run={() => api.import.deleteBatch(target.id)}
          onCancel={() => setTarget(null)}
          onDone={(result) => {
            setTarget(null);
            toast.show({
              tone: 'success',
              title: `Leads from ${target.fileName} deleted`,
              message: `${removedSummary(result.removed)} A backup was saved first.`,
            });
            list.reload();
          }}
        />
      )}
    </div>
  );
}
