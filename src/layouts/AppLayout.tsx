import { Outlet, useLocation } from 'react-router';
import { titleForPath } from '../app/navigation';
import { NotificationBell } from '../components/followups/NotificationBell';
import { ReminderAlerts } from '../components/followups/ReminderAlerts';
import { GlobalSearch } from '../components/leads/GlobalSearch';
import { QuickAddLead } from '../components/leads/QuickAddLead';
import { LeaveGuard } from '../components/ui';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={titleForPath(pathname)}
          actions={
            <>
              <GlobalSearch />
              <QuickAddLead />
              <NotificationBell />
            </>
          }
        />
        <main className="flex-1 overflow-y-auto px-6 pt-6">
          {/* The bottom space lets the last buttons on a page scroll clear of a notification. */}
          <div className="mx-auto max-w-7xl pb-24">
            <Outlet />
          </div>
        </main>
      </div>
      <ReminderAlerts />
      <LeaveGuard />
    </div>
  );
}
