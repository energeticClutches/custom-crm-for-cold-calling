import type { ReactNode } from 'react';
import { AppMenu } from './AppMenu';

/**
 * Top bar: page title on the left, global actions on the right. Global search, the
 * notification bell and quick-add are added here by the modules that provide them
 * (leads, reminders), so no control appears before it can do something.
 */
export function TopBar({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-surface px-6">
      <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
      <div className="flex items-center gap-2">
        {actions}
        <AppMenu />
      </div>
    </header>
  );
}
