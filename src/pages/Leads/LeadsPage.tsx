import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Phone, Plus, Trash2, Upload } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  ARCHIVE_FILTERS,
  DEFAULT_LEAD_SORT,
  LEAD_SORT_KEYS,
  PAGE_SIZES,
  toPageSize,
  type ExportFormat,
} from '@shared/constants/lead';
import { isCalendarDate, type LeadFilter, type LeadListQuery } from '@shared/schemas/lead';
import type { LeadListItem } from '@shared/types/leads';
import { LogCallDialog } from '../../components/activities/LogCallDialog';
import { DeletionDialog, removedSummary } from '../../components/data/DeletionDialog';
import { LeadsTabs } from '../../components/leads/LeadsTabs';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  DateField,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  SelectField,
  StatusBadge,
  useToast,
  type Column,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDate, formatDateTime, plural } from '../../utils/format';
import { ExportMenu } from './ExportMenu';
import { SearchBox } from './SearchBox';

/** URL parameter for each filter, so the list looks the same after going back to it. */
const PARAMS: Record<keyof LeadFilter, string> = {
  search: 'q',
  status: 'status',
  source: 'source',
  industry: 'industry',
  assignedFrom: 'from',
  assignedTo: 'to',
  show: 'show',
  contacted: 'contacted',
  dnp: 'dnp',
  followupPending: 'followup',
  overdue: 'overdue',
  meetingOpen: 'meeting',
};

/** Yes/no filters that combine with each other and with the others. */
const FLAG_FILTERS = [
  { key: 'contacted', label: 'Contacted' },
  { key: 'dnp', label: 'Had a DNP call' },
  { key: 'followupPending', label: 'Follow-up pending' },
  { key: 'overdue', label: 'Follow-up overdue' },
  { key: 'meetingOpen', label: 'Meeting scheduled' },
] as const;

function readQuery(params: URLSearchParams): LeadListQuery {
  const get = (key: string) => params.get(key) ?? '';
  const date = (key: string) => (isCalendarDate(get(key)) ? get(key) : '');
  const size = Number(get('size'));
  return {
    filter: {
      search: get('q').slice(0, 200),
      status: get('status'),
      source: get('source'),
      industry: get('industry'),
      assignedFrom: date('from'),
      assignedTo: date('to'),
      show: ARCHIVE_FILTERS.find((s) => s === get('show')) ?? 'active',
      ...Object.fromEntries(FLAG_FILTERS.filter((f) => get(PARAMS[f.key]) === '1').map((f) => [f.key, true])),
    },
    // No sort in the address means the order of the sheet, first row first.
    sort: {
      key: LEAD_SORT_KEYS.find((k) => k === get('sort')) ?? DEFAULT_LEAD_SORT.key,
      direction: get('dir') === 'desc' ? 'desc' : 'asc',
    },
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    pageSize: toPageSize(size),
  };
}

export function LeadsPage() {
  const [params, setParams] = useSearchParams();
  const paramText = params.toString();
  const latestParams = useRef(paramText);
  // Follow the address when it changes from outside (links, back and forward).
  useLayoutEffect(() => {
    latestParams.current = paramText;
  }, [paramText]);
  const query = useMemo(() => readQuery(new URLSearchParams(paramText)), [paramText]);
  const { filter, sort } = query;

  const list = useAsync(useCallback(() => api.leads.list(query), [query]));
  const options = useAsync(api.leads.filterOptions);
  // The filters also list removed values still in use; only current ones can be assigned.
  const settings = useAsync(api.settings.getAll);
  const formats = useDateFormats();
  const navigate = useNavigate();
  const toast = useToast();

  // The selection is cleared when the filters change, so a bulk action never touches hidden leads.
  const filterKey = JSON.stringify(filter);
  const [selection, setSelection] = useState({ filterKey, ids: new Set<number>() });
  if (selection.filterKey !== filterKey) setSelection({ filterKey, ids: new Set() });
  const selected = selection.ids;
  const setSelected = (ids: Set<number>) => setSelection({ filterKey, ids });

  const [bulkStatus, setBulkStatus] = useState('');
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [callFor, setCallFor] = useState<LeadListItem | null>(null);

  /** Writes changes to the URL. Anything except paging goes back to page 1. */
  const update = useCallback(
    (changes: Record<string, string>) => {
      // Built on the last change, not on the last render: two quick changes must both stay.
      const next = new URLSearchParams(latestParams.current);
      if (!('page' in changes)) next.delete('page');
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      latestParams.current = next.toString();
      setParams(next, { replace: true });
    },
    [setParams],
  );
  const setFilter = (key: keyof LeadFilter, value: string) => update({ [PARAMS[key]]: value });
  const search = useCallback((value: string) => update({ q: value }), [update]);

  const filtered =
    filter.search !== '' ||
    filter.status !== '' ||
    filter.source !== '' ||
    filter.industry !== '' ||
    filter.assignedFrom !== '' ||
    filter.assignedTo !== '' ||
    FLAG_FILTERS.some((f) => filter[f.key] === true) ||
    filter.show !== 'active';
  const clearFilters = () => update(Object.fromEntries(Object.values(PARAMS).map((p) => [p, ''])));

  async function applyBulkStatus() {
    setBusy(true);
    try {
      const result = await api.leads.setStatus([...selected], bulkStatus);
      toast.success(
        `${plural(result.updated, 'lead')} updated`,
        result.unchanged ? `${plural(result.unchanged, 'lead')} already had that status.` : undefined,
      );
      setSelected(new Set());
      setBulkStatus('');
      list.reload();
    } catch (err) {
      toast.error('Status was not changed', errorMessage(err));
    } finally {
      setBusy(false);
      setConfirmBulk(false);
    }
  }

  async function exportAs(format: ExportFormat) {
    try {
      const result = await api.leads.export({ format, ids: selected.size ? [...selected] : null, filter, sort });
      if (result) toast.success(`${plural(result.count, 'lead')} exported`, result.filePath);
    } catch (err) {
      toast.error('Export failed', errorMessage(err));
    }
  }

  // Kept between renders so that ticking a checkbox does not redraw all 1000 rows of a big page.
  const columns = useMemo<Column<LeadListItem>[]>(
    () => [
      {
        key: 'contactName',
        header: 'Name',
        sortValue: (l) => l.contactName,
        render: (l) => (
          <span className="flex items-center gap-2">
            <Link
              to={`/leads/${l.id}`}
              // The row is clickable too; without this one click would add two history entries.
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-slate-900 hover:text-brand-700 hover:underline"
            >
              {l.contactName}
            </Link>
            {l.archived && <StatusBadge status="Archived" />}
          </span>
        ),
      },
      { key: 'companyName', header: 'Company', sortValue: (l) => l.companyName },
      { key: 'designation', header: 'Designation', sortValue: (l) => l.designation },
      {
        key: 'mobileNumber',
        header: 'Phone',
        sortValue: (l) => l.mobileNumber,
        className: 'whitespace-nowrap',
        render: (l) => (
          <span className="flex items-center justify-between gap-2">
            {l.mobileNumber}
            {!l.archived && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto px-2"
                icon={<Phone size={14} aria-hidden="true" />}
                aria-label={`Log call for ${l.contactName}`}
                title="Log call"
                onClick={(e) => {
                  e.stopPropagation();
                  setCallFor(l);
                }}
              />
            )}
          </span>
        ),
      },
      { key: 'industry', header: 'Industry', sortValue: (l) => l.industry },
      {
        key: 'leadStatus',
        header: 'Status',
        sortValue: (l) => l.leadStatus,
        render: (l) => <StatusBadge status={l.leadStatus} />,
      },
      {
        key: 'lastContactedAt',
        header: 'Last contacted',
        sortValue: (l) => l.lastContactedAt,
        render: (l) => formatDate(l.lastContactedAt, formats) || <span className="text-slate-400">Never</span>,
      },
      {
        key: 'nextFollowupAt',
        header: 'Next follow-up',
        sortValue: (l) => l.nextFollowupAt,
        render: (l) => formatDateTime(l.nextFollowupAt, formats) || <span className="text-slate-400">None</span>,
      },
    ],
    [formats],
  );

  const openLead = useCallback((l: LeadListItem) => navigate(`/leads/${l.id}`), [navigate]);

  const sheetOrder = sort.key === 'sheetOrder';
  const orderLabel = sheetOrder
    ? sort.direction === 'asc'
      ? 'sheet order (first row of the file first)'
      : 'sheet order (last row first)'
    : `${columns.find((c) => c.key === sort.key)?.header ?? sort.key}, ${sort.direction === 'asc' ? 'ascending' : 'descending'}`;

  const data = list.data;
  const noLeadsAtAll = data?.total === 0 && !filtered;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LeadsTabs />
        <div className="flex items-center gap-2">
          <Button variant="secondary" icon={<Upload size={15} aria-hidden="true" />} onClick={() => navigate('/leads/import')}>
            Import
          </Button>
          <ExportMenu
            label={selected.size ? `Export ${selected.size} selected` : 'Export'}
            disabled={!data || (data.total === 0 && selected.size === 0)}
            onExport={exportAs}
          />
          <Button icon={<Plus size={15} aria-hidden="true" />} onClick={() => navigate('/leads/new')}>
            Add lead
          </Button>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <SearchBox
            label="Search"
            placeholder="Name, company, phone, email"
            value={filter.search}
            onSearch={search}
            className="col-span-2"
          />
          <SelectField
            label="Status"
            placeholder="Any status"
            options={options.data?.statuses ?? []}
            value={filter.status}
            onChange={(e) => setFilter('status', e.target.value)}
          />
          <SelectField
            label="Industry"
            placeholder="Any industry"
            options={options.data?.industries ?? []}
            value={filter.industry}
            onChange={(e) => setFilter('industry', e.target.value)}
          />
          <SelectField
            label="Source"
            placeholder="Any source"
            options={options.data?.sources ?? []}
            value={filter.source}
            onChange={(e) => setFilter('source', e.target.value)}
          />
          <DateField label="Assigned from" value={filter.assignedFrom} onChange={(e) => setFilter('assignedFrom', e.target.value)} />
          <DateField label="Assigned to" value={filter.assignedTo} onChange={(e) => setFilter('assignedTo', e.target.value)} />
          <SelectField
            label="Show"
            options={[
              { value: 'active', label: 'Active leads' },
              { value: 'archived', label: 'Archived leads' },
              { value: 'all', label: 'All leads' },
            ]}
            value={filter.show}
            onChange={(e) => setFilter('show', e.target.value === 'active' ? '' : e.target.value)}
          />
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
            <legend className="sr-only">Only leads that</legend>
            {FLAG_FILTERS.map((f) => (
              <label key={f.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={filter[f.key] ?? false}
                  onChange={(e) => setFilter(f.key, e.target.checked ? '1' : '')}
                />
                {f.label}
              </label>
            ))}
          </fieldset>
        </div>
        {filtered && (
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        )}
      </Card>

      {selected.size > 0 && (
        <div
          role="region"
          aria-label="Selected leads"
          className="flex flex-wrap items-end gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3"
        >
          <span className="pb-2 text-sm font-medium text-slate-900">{plural(selected.size, 'lead')} selected</span>
          <SelectField
            label="Change status to"
            placeholder="Choose a status"
            options={settings.data?.lead_statuses ?? []}
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
            containerClassName="w-56"
          />
          <Button disabled={!bulkStatus} onClick={() => setConfirmBulk(true)}>
            Update status
          </Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
          <Button
            variant="danger"
            className="ml-auto"
            icon={<Trash2 size={15} aria-hidden="true" />}
            onClick={() => setConfirmDelete(true)}
          >
            Delete selected
          </Button>
        </div>
      )}

      <Card flush>
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !data ? (
          <LoadingState />
        ) : noLeadsAtAll ? (
          <EmptyState
            title="No leads yet"
            description="Add your first lead, or import a list from Excel or CSV."
            action={
              <div className="flex gap-2">
                <Button onClick={() => navigate('/leads/new')}>Add lead</Button>
                <Button variant="secondary" onClick={() => navigate('/leads/import')}>
                  Import a file
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-2 text-xs text-slate-600">
              <span>
                Order: <strong className="font-medium text-slate-900">{orderLabel}</strong>
              </span>
              {sheetOrder ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => update(sort.direction === 'asc' ? { sort: 'sheetOrder', dir: 'desc' } : { sort: '', dir: '' })}
                >
                  {sort.direction === 'asc' ? 'Show last row first' : 'Show first row first'}
                </Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => update({ sort: '', dir: '' })}>
                  Back to sheet order
                </Button>
              )}
            </div>
            <DataTable
              caption="Leads"
              columns={columns}
              rows={data.items}
              rowKey={(l) => l.id}
              emptyTitle="No leads match"
              emptyDescription="Try a different search or clear the filters."
              sort={sort}
              onSortChange={(next) => update({ sort: next.key, dir: next.direction })}
              onRowClick={openLead}
              selection={{
                selected,
                onChange: (keys) => setSelected(new Set([...keys].map(Number))),
                rowLabel: (l) => `Select ${l.contactName}`,
              }}
            />
            {data.total > 0 && (
              <Pagination
                page={data.page}
                pageSize={query.pageSize}
                total={data.total}
                pageSizes={PAGE_SIZES}
                onPageChange={(page) => update({ page: String(page) })}
                onPageSizeChange={(size) => update({ size: String(size) })}
              />
            )}
          </>
        )}
      </Card>

      {callFor && <LogCallDialog lead={callFor} onClose={() => setCallFor(null)} onSaved={list.reload} />}

      <DeletionDialog
        open={confirmDelete}
        title="Delete the selected leads?"
        question={`${plural(selected.size, 'selected lead')} will be deleted, with their calls, follow-ups, reminders and meetings. To keep a lead but hide it, archive it instead.`}
        confirmLabel="Delete selected"
        loadPreview={() => api.leads.deletePreview([...selected])}
        run={() => api.leads.delete([...selected])}
        onCancel={() => setConfirmDelete(false)}
        onDone={(result) => {
          setConfirmDelete(false);
          toast.show({
            tone: 'success',
            title: `${plural(result.removed.leads, 'lead')} deleted`,
            message: `${removedSummary(result.removed)} A backup was saved first.`,
          });
          setSelected(new Set());
          list.reload();
          options.reload();
        }}
      />

      <ConfirmDialog
        open={confirmBulk}
        title="Update status"
        message={`Change the status of ${plural(selected.size, 'lead')} to "${bulkStatus}"?`}
        confirmLabel="Update"
        busy={busy}
        onConfirm={() => void applyBulkStatus()}
        onCancel={() => setConfirmBulk(false)}
      />
    </div>
  );
}
