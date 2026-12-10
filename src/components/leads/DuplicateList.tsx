import { DUPLICATE_REASON_LABELS } from '@shared/constants/lead';
import type { DuplicateMatch } from '@shared/types/leads';
import { Button, StatusBadge } from '../ui';

/** Saved leads that look like the one being entered, with why. */
export function DuplicateList({ matches, onOpen }: { matches: DuplicateMatch[]; onOpen: (leadId: number) => void }) {
  return (
    <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
      {matches.map((m) => (
        <li key={m.leadId} className="flex items-start justify-between gap-3 rounded-md border border-slate-200 p-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900">
              {m.contactName}
              {m.companyName && <span className="font-normal text-slate-500"> at {m.companyName}</span>}
              {m.archived && <StatusBadge status="Archived" className="ml-2" />}
            </p>
            <p className="mt-0.5 text-xs break-all text-slate-500">
              {[m.designation, m.mobileNumber, m.email].filter(Boolean).join(' · ') || 'No contact details'}
            </p>
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              {m.reasons.map((r) => (
                <StatusBadge key={r} status={DUPLICATE_REASON_LABELS[r]} tone="warning" />
              ))}
            </p>
            {!m.sameName && (
              <p className="mt-1.5 text-xs text-slate-600">
                The name is different, so this may be a colleague who shares a number or email.
              </p>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={() => onOpen(m.leadId)}>
            Open
          </Button>
        </li>
      ))}
    </ul>
  );
}
