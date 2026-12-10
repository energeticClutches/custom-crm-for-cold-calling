import { useEffect, useState } from 'react';
import type { LeadListItem } from '@shared/types/leads';
import { api, errorMessage } from '../../services/api';
import { TextField } from '../ui';

const LIMIT = 6;

interface Results {
  term: string;
  items: LeadListItem[];
  total: number;
  error: string | null;
}

/** Finds an active lead by name, company or phone. */
export function LeadPicker({ onChoose, error }: { onChoose: (lead: LeadListItem) => void; error?: string }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<Results | null>(null);
  const term = text.trim();

  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api.leads
        .list({
          filter: { search: term, status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' },
          sort: { key: 'contactName', direction: 'asc' },
          page: 1,
          pageSize: LIMIT,
        })
        .then(
          (page) => !cancelled && setResults({ term, items: page.items, total: page.total, error: null }),
          (err: unknown) => !cancelled && setResults({ term, items: [], total: 0, error: errorMessage(err) }),
        );
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term]);

  const current = term && results?.term === term ? results : null;

  return (
    <div className="flex flex-col gap-1.5">
      <TextField
        label="Lead"
        placeholder="Search by name, company or phone"
        data-autofocus
        autoComplete="off"
        maxLength={200}
        value={text}
        error={error}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (current?.items.length === 1) onChoose(current.items[0]!);
        }}
      />
      {current && current.items.length > 0 && (
        <ul aria-label="Matching leads" className="rounded-md border border-slate-200 p-1">
          {current.items.map((lead) => (
            <li key={lead.id}>
              <button
                type="button"
                onClick={() => onChoose(lead)}
                className="block w-full rounded px-3 py-1.5 text-left hover:bg-slate-100 focus:bg-slate-100"
              >
                <span className="text-sm font-medium text-slate-900">{lead.contactName}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {[lead.companyName, lead.mobileNumber].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {current?.error && <p className="text-sm text-red-600">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <p className="text-sm text-slate-500">No active leads match.</p>
      )}
      {current && current.total > current.items.length && (
        <p className="text-xs text-slate-500">{current.total} match. Type more to narrow them down.</p>
      )}
    </div>
  );
}
