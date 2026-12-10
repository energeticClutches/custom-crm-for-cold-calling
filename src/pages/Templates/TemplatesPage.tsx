import { useCallback, useState, type ReactNode } from 'react';
import { CopyPlus, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { TEMPLATE_CATEGORIES, TEMPLATE_KINDS } from '@shared/constants/domain';
import type { Template } from '@shared/types/templates';
import { KIND_LABELS, TemplateFormDialog } from '../../components/templates/TemplateFormDialog';
import { UseTemplateDialog } from '../../components/templates/UseTemplateDialog';
import { Button, Card, ConfirmDialog, DataTable, ErrorState, LoadingState, SelectField, useToast, type Column } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { cn } from '../../utils/cn';
import { SearchBox } from '../Leads/SearchBox';

function Action({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" title={label} aria-label={label} className="px-2" onClick={onClick}>
      {icon}
    </Button>
  );
}

/** Reusable email and WhatsApp messages. The app only fills and copies them; it never sends. */
export function TemplatesPage() {
  const [params, setParams] = useSearchParams();
  const kind = TEMPLATE_KINDS.find((k) => k === params.get('kind')) ?? 'email';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'' | (typeof TEMPLATE_CATEGORIES)[number]>('');
  const list = useAsync(useCallback(() => api.templates.list({ kind, search, category }), [kind, search, category]));
  const toast = useToast();
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [using, setUsing] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const filtered = Boolean(search || category);
  // A reload in flight can still hold the other tab's templates.
  const rows = list.data?.filter((t) => t.kind === kind);

  async function duplicate(t: Template) {
    try {
      await api.templates.duplicate({ kind: t.kind, id: t.id });
      toast.success('Template duplicated', `${t.name} (copy)`);
      list.reload();
    } catch (err) {
      toast.error('The template was not duplicated', errorMessage(err));
    }
  }

  async function remove(t: Template) {
    setBusy(true);
    try {
      await api.templates.delete({ kind: t.kind, id: t.id });
      toast.success('Template deleted', t.name);
      setDeleting(null);
      list.reload();
    } catch (err) {
      toast.error('The template was not deleted', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<Template>[] = [
    {
      key: 'name',
      header: 'Template',
      render: (t) => (
        <span className="flex max-w-xl flex-col items-start">
          <button
            type="button"
            onClick={() => setUsing(t)}
            className="text-left font-medium text-slate-900 hover:text-brand-700 hover:underline"
          >
            {t.name}
          </button>
          <span className="line-clamp-1 text-xs text-slate-600">{t.subject || t.body}</span>
        </span>
      ),
    },
    { key: 'category', header: 'Category', render: (t) => t.category },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => (
        <span className="flex justify-end">
          <Action label="Preview and copy" icon={<Eye size={15} aria-hidden="true" />} onClick={() => setUsing(t)} />
          <Action label="Edit" icon={<Pencil size={15} aria-hidden="true" />} onClick={() => setEditing(t)} />
          <Action label="Duplicate" icon={<CopyPlus size={15} aria-hidden="true" />} onClick={() => void duplicate(t)} />
          <Action label="Delete" icon={<Trash2 size={15} aria-hidden="true" />} onClick={() => setDeleting(t)} />
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button icon={<Plus size={15} aria-hidden="true" />} onClick={() => setEditing('new')}>
          New {KIND_LABELS[kind]} template
        </Button>
      </div>

      <Card flush>
        <div role="tablist" aria-label="Template type" className="flex gap-1 border-b border-slate-200 px-3 pt-2">
          {TEMPLATE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={k === kind}
              onClick={() => setParams({ kind: k }, { replace: true })}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
                k === kind ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-900',
              )}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 py-3 md:grid-cols-3">
          <SearchBox label="Search" placeholder="Name or text" value={search} onSearch={setSearch} />
          <SelectField
            label="Category"
            placeholder="Any category"
            options={TEMPLATE_CATEGORIES}
            value={category}
            onChange={(e) => setCategory(TEMPLATE_CATEGORIES.find((c) => c === e.target.value) ?? '')}
          />
        </div>
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !rows ? (
          <LoadingState />
        ) : (
          <DataTable
            caption={`${KIND_LABELS[kind]} templates`}
            columns={columns}
            rows={rows}
            rowKey={(t) => t.id}
            emptyTitle={filtered ? 'No templates match' : `No ${KIND_LABELS[kind]} templates yet`}
            emptyDescription={
              filtered ? 'Try another search or category.' : 'Write a message once, then fill it in for any lead and copy it.'
            }
          />
        )}
      </Card>

      {editing && (
        <TemplateFormDialog
          kind={kind}
          existing={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={list.reload}
        />
      )}
      {using && <UseTemplateDialog template={using} onClose={() => setUsing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this template?"
        message={`"${deleting?.name ?? ''}" will be removed for good.`}
        confirmLabel="Delete template"
        cancelLabel="Keep it"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove(deleting!)}
      />
    </div>
  );
}
