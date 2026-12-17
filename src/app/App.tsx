import { createHashRouter, Navigate, RouterProvider, useLocation } from 'react-router';
import { ToastProvider } from '../components/ui';
import { AppLayout } from '../layouts/AppLayout';
import { CallsPage } from '../pages/Calls/CallsPage';
import { DashboardPage } from '../pages/Dashboard/DashboardPage';
import { FollowupsPage } from '../pages/Followups/FollowupsPage';
import { LeadDetailsPage } from '../pages/LeadDetails/LeadDetailsPage';
import { CompaniesPage } from '../pages/Leads/CompaniesPage';
import { CompanyDetailsPage } from '../pages/Leads/CompanyDetailsPage';
import { CompanyFormPage } from '../pages/Leads/CompanyFormPage';
import { ImportPage } from '../pages/Leads/import/ImportPage';
import { LeadFormPage } from '../pages/Leads/LeadFormPage';
import { LeadsPage } from '../pages/Leads/LeadsPage';
import { UploadsPage } from '../pages/Leads/UploadsPage';
import { MeetingsPage } from '../pages/Meetings/MeetingsPage';
import { RemindersPage } from '../pages/Reminders/RemindersPage';
import { ActivityPage } from '../pages/Reports/ActivityPage';
import { EodPage } from '../pages/Reports/EodPage';
import { ReportsPage } from '../pages/Reports/ReportsPage';
import { SettingsPage } from '../pages/Settings/SettingsPage';
import { TemplatesPage } from '../pages/Templates/TemplatesPage';
import { ErrorBoundary } from './ErrorBoundary';

/** Starts the page afresh when the address changes, e.g. from one lead straight to another. */
function Fresh({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <div key={pathname}>{children}</div>;
}

const fresh = (page: React.ReactNode) => <Fresh>{page}</Fresh>;

// Hash routing works with file:// loading in the packaged app.
const router = createHashRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'leads', element: <LeadsPage /> },
      { path: 'leads/new', element: fresh(<LeadFormPage />) },
      { path: 'leads/import', element: <ImportPage /> },
      { path: 'leads/uploads', element: <UploadsPage /> },
      { path: 'leads/companies', element: <CompaniesPage /> },
      { path: 'leads/companies/new', element: fresh(<CompanyFormPage />) },
      { path: 'leads/companies/:id', element: fresh(<CompanyDetailsPage />) },
      { path: 'leads/companies/:id/edit', element: fresh(<CompanyFormPage />) },
      { path: 'leads/:id', element: fresh(<LeadDetailsPage />) },
      { path: 'leads/:id/edit', element: fresh(<LeadFormPage />) },
      { path: 'calls', element: <CallsPage /> },
      { path: 'followups', element: <FollowupsPage /> },
      { path: 'reminders', element: <RemindersPage /> },
      { path: 'meetings', element: <MeetingsPage /> },
      { path: 'templates', element: <TemplatesPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'reports/eod', element: <EodPage /> },
      { path: 'reports/activity', element: <ActivityPage /> },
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
