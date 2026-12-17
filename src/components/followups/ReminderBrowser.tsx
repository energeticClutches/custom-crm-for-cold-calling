import { useCallback, useState } from 'react';
import { REMINDER_TYPES, type ReminderTab } from '@shared/constants/domain';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '@shared/constants/lead';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';
import { cn } from '../../utils/cn';
import { SearchBox } from '../../pages/Leads/SearchBox';
import { Button, ErrorState, LoadingState, Pagination, SelectField } from '../ui';
import { useReminderChanges } from './changes';
import { ReminderList } from './ReminderList';

export const TAB_LABELS: Record<ReminderTab, string> = {
  due: 'Due',
  missed: 'Missed',
  upcoming: 'Upcoming',
  completed: 'Completed',
  cancelled: 'Cancelled',
  all: 'All',
};

const EMPTY: Record<ReminderTab, { title: string; description?: string }> = {
  due: { title: 'Nothing is due', description: 'Reminders appear here when their time comes.' },
  missed: { title: 'No missed reminders', description: 'Reminders that fall due while the app is closed are kept here.' },
  upcoming: { title: 'No upcoming reminders' },
  completed: { title: 'No completed reminders' },
  cancelled: { title: 'No cancelled reminders' },
  all: { title: 'No reminders yet' },
};

/** Tabs of reminders with search and a category filter. The notification centre and the Reminders page use it. */
export function ReminderBrowser({
  tabs,
  tab,
  onTabChange,
  leadId = null,
  compact = false,
  onOpenLead,
}: {
  tabs: readonly ReminderTab[];
  tab: ReminderTab;
  onTabChange: (tab: ReminderTab) => void;
  leadId?: number | null;
  compact?: boolean;
  onOpenLead?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const list = useAsync(
    useCallback(
      () => api.reminders.list({ tab, leadId, search, type, page, pageSize }),
      [tab, leadId, search, type, page, pageSize],
    ),
  );
  useReminderChanges(list.reload);
  const searchFor = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);
  const data = list.data;

  return (
    <div className="flex min-h-0 flex-col">
      <div role="tablist" aria-label="Reminders" className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            onClick={() => {
              onTabChange(t);
              setPage(1);
            }}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              t === tab ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
          >
            {TAB_LABELS[t]}
            {data && data.counts[t] > 0 && (
              <span
                className={cn(
                  'ml-1.5 rounded-full px-1.5 text-xs',
                  (t === 'due' || t === 'missed') ? 'bg-amber-100 text-amber-800' : 'text-slate-400',
                )}
              >
                {data.counts[t]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className={cn('grid gap-3 border-b border-slate-100 px-4 py-3', compact ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3')}>
        <SearchBox
          label="Search"
          placeholder="Title, contact or company"
          value={search}
          onSearch={searchFor}
        />
        <SelectField
          label="Category"
          placeholder="Any category"
          options={REMINDER_TYPES}
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <div role="tabpanel" aria-label={TAB_LABELS[tab]} className={compact ? 'max-h-[55vh] overflow-y-auto' : undefined}>
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !data ? (
          <LoadingState />
        ) : (
          <ReminderList
            items={data.items}
            showLead={leadId === null}
            emptyTitle={search || type ? 'No reminders match' : EMPTY[tab].title}
            emptyDescription={search || type ? 'Try another search or category.' : EMPTY[tab].description}
            onOpenLead={onOpenLead}
          />
        )}
      </div>
      {data && data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={pageSize}
          total={data.total}
          pageSizes={PAGE_SIZES}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
