import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { LeadListItem, Paged } from '@shared/types/leads';
import { api, errorMessage } from '../../services/api';
import { cn } from '../../utils/cn';
import { controlClass } from '../ui/FormField';

const LIMIT = 8;

interface Results {
  term: string;
  page: Paged<LeadListItem> | null;
  error: string | null;
}

/** Top bar search over active leads: name, company, phone, email, designation, industry. */
export function GlobalSearch() {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [results, setResults] = useState<Results | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const listId = useId();
  const term = text.trim();

  useEffect(() => {
    if (!term || !open) return;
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
          (page) => !cancelled && setResults({ term, page, error: null }),
          (err: unknown) => !cancelled && setResults({ term, page: null, error: errorMessage(err) }),
        );
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, open]);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const current = results?.term === term ? results : null;
  const items = current?.page?.items ?? [];
  const showPanel = open && term !== '';

  function go(path: string) {
    setOpen(false);
    setText('');
    navigate(path);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlight((h) => (items.length ? (Math.max(h, step > 0 ? -1 : 0) + step + items.length) % items.length : -1));
    } else if (e.key === 'Enter' && term) {
      e.preventDefault();
      const chosen = items[highlight];
      go(chosen ? `/leads/${chosen.id}` : `/leads?q=${encodeURIComponent(term)}`);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative w-72">
      <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        role="combobox"
        aria-label="Search leads"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-activedescendant={showPanel && items[highlight] ? `${listId}-${highlight}` : undefined}
        placeholder="Search leads"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setHighlight(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={cn(controlClass, 'h-9 border-slate-300 py-1 pl-8')}
      />
      {showPanel && (
        <div className="absolute right-0 z-40 mt-1 w-96 rounded-md border border-slate-200 bg-surface p-1 shadow-lg">
          <ul id={listId} role="listbox" aria-label="Matching leads">
            {items.map((lead, i) => (
              <li key={lead.id} id={`${listId}-${i}`} role="option" aria-selected={i === highlight}>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => go(`/leads/${lead.id}`)}
                  onMouseEnter={() => setHighlight(i)}
                  className={cn('block w-full rounded px-3 py-2 text-left', i === highlight && 'bg-slate-100')}
                >
                  <span className="block text-sm font-medium text-slate-900">{lead.contactName}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {[lead.companyName, lead.mobileNumber || lead.email, lead.leadStatus].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!current && <p className="px-3 py-2 text-sm text-slate-500">Searching…</p>}
          {current?.error && <p className="px-3 py-2 text-sm text-red-600">{current.error}</p>}
          {current?.page && items.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">No leads match.</p>}
          {current?.page && current.page.total > items.length && (
            <button
              type="button"
              onClick={() => go(`/leads?q=${encodeURIComponent(term)}`)}
              className="w-full rounded px-3 py-2 text-left text-xs font-medium text-brand-700 hover:bg-slate-100"
            >
              See all {current.page.total} results
            </button>
          )}
        </div>
      )}
    </div>
  );
}
