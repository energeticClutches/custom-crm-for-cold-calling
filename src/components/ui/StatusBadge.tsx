import { cn } from '../../utils/cn';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
};

/**
 * Default tones for common status words. Unknown (custom) statuses fall back to neutral,
 * so user-defined values from settings always render.
 */
const STATUS_TONES: Record<string, BadgeTone> = {
  new: 'brand',
  'not contacted': 'neutral',
  contacted: 'info',
  'follow-up required': 'warning',
  'follow-up needed': 'warning',
  'discussion ongoing': 'info',
  'not reachable': 'warning',
  archived: 'neutral',
  interested: 'success',
  'not interested': 'neutral',
  'meeting scheduled': 'info',
  converted: 'success',
  connected: 'success',
  dnp: 'warning',
  busy: 'warning',
  'switched off': 'warning',
  'number not reachable': 'warning',
  'wrong number': 'danger',
  'call back requested': 'info',
  pending: 'info',
  upcoming: 'info',
  due: 'warning',
  overdue: 'danger',
  snoozed: 'neutral',
  completed: 'success',
  cancelled: 'neutral',
  scheduled: 'info',
  rescheduled: 'warning',
  'no show': 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
};

export function toneForStatus(status: string): BadgeTone {
  return STATUS_TONES[status.trim().toLowerCase()] ?? 'neutral';
}

export function StatusBadge({ status, tone, className }: { status: string; tone?: BadgeTone; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        tones[tone ?? toneForStatus(status)],
        className,
      )}
    >
      {status}
    </span>
  );
}
