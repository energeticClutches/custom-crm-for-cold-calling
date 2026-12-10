import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Removes inner padding, for tables that run edge to edge. */
  flush?: boolean;
}

export function Card({ title, description, actions, flush = false, className, children, ...rest }: CardProps) {
  return (
    <section className={cn('rounded-lg border border-slate-200 bg-surface shadow-sm', className)} {...rest}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? undefined : 'p-5'}>{children}</div>
    </section>
  );
}

/** A compact figure card (dashboard metrics). Renders as a button when clickable. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </>
  );
  const base = 'rounded-lg border border-slate-200 bg-surface p-4 text-left shadow-sm';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(base, 'transition-colors hover:border-brand-200 hover:bg-brand-50/40')}>
      {body}
    </button>
  ) : (
    <div className={base}>{body}</div>
  );
}
