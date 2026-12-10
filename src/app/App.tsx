import { createHashRouter, Navigate, RouterProvider } from 'react-router';
import { ToastProvider } from '../components/ui';
import { AppLayout } from '../layouts/AppLayout';
import { CallsPage } from '../pages/Calls/CallsPage';
import { DashboardPage } from '../pages/Dashboard/DashboardPage';
import { FollowupsPage } from '../pages/Followups/FollowupsPage';
import { LeadsPage } from '../pages/Leads/LeadsPage';
import { MeetingsPage } from '../pages/Meetings/MeetingsPage';
import { RemindersPage } from '../pages/Reminders/RemindersPage';
import { ReportsPage } from '../pages/Reports/ReportsPage';
import { SettingsPage } from '../pages/Settings/SettingsPage';
import { TemplatesPage } from '../pages/Templates/TemplatesPage';
import { ErrorBoundary } from './ErrorBoundary';

// Hash routing works with file:// loading in the packaged app.
const router = createHashRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'leads', element: <LeadsPage /> },
      { path: 'calls', element: <CallsPage /> },
      { path: 'followups', element: <FollowupsPage /> },
      { path: 'reminders', element: <RemindersPage /> },
      { path: 'meetings', element: <MeetingsPage /> },
      { path: 'templates', element: <TemplatesPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
]);

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ErrorBoundary>
  );
}
