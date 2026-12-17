import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, type ArchiveFilter } from '@shared/constants/lead';
import type { CompanyListItem } from '@shared/types/leads';
import { LeadsTabs } from '../../components/leads/LeadsTabs';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  SelectField,
  StatusBadge,
  type Column,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';
import { SearchBox } from './SearchBox';

const columns: Column<CompanyListItem>[] = [
  {
    key: 'name',
    header: 'Company',
    render: (c) => (
      <span className="flex items-center gap-2">
        <Link
          to={`/leads/companies/${c.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-medium text-slate-900 hover:text-brand-700 hover:underline"
        >
          {c.name}
        </Link>
        {c.archived && <StatusBadge status="Archived" />}
      </span>
    ),
  },
  { key: 'industry', header: 'Industry', render: (c) => c.industry },
  { key: 'location', header: 'Location', render: (c) => c.location },
  { key: 'website', header: 'Website', render: (c) => c.website },
  { key: 'activeLeads', header: 'Active leads', align: 'right', render: (c) => c.activeLeads },
];

export function CompaniesPage() {
  const [query, setQuery] = useState({
    search: '',
    show: 'active' as ArchiveFilter,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const { pageSize } = query;
  const list = useAsync(useCallback(() => api.companies.list(query), [query]));
  const navigate = useNavigate();
  const search = useCallback((text: string) => setQuery((q) => ({ ...q, search: text, page: 1 })), []);
  const data = list.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LeadsTabs />
        <Button icon={<Plus size={15} aria-hidden="true" />} onClick={() => navigate('/leads/companies/new')}>
          Add company
        </Button>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SearchBox
            label="Search"
            placeholder="Name, industry, location"
            value={query.search}
            onSearch={search}
            className="md:col-span-2"
          />
          <SelectField
            label="Show"
            options={[
              { value: 'active', label: 'Active companies' },
              { value: 'archived', label: 'Archived companies' },
              { value: 'all', label: 'All companies' },
            ]}
            value={query.show}
            onChange={(e) => setQuery((q) => ({ ...q, show: e.target.value as ArchiveFilter, page: 1 }))}
          />
        </div>
      </Card>

      <Card flush>
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !data ? (
          <LoadingState />
        ) : data.total === 0 && !query.search && query.show === 'active' ? (
          <EmptyState title="No companies yet" description="Companies are added with your leads, or you can add one here." />
        ) : (
          <>
            <DataTable
              caption="Companies"
              columns={columns}
              rows={data.items}
              rowKey={(c) => c.id}
              emptyTitle="No companies match"
              onRowClick={(c) => navigate(`/leads/companies/${c.id}`)}
            />
            {data.total > 0 && (
              <Pagination
                page={data.page}
                pageSize={pageSize}
                total={data.total}
                pageSizes={PAGE_SIZES}
                onPageChange={(page) => setQuery((q) => ({ ...q, page }))}
                onPageSizeChange={(size) => setQuery((q) => ({ ...q, pageSize: size, page: 1 }))}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}
