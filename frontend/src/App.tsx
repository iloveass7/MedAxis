import { Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { CanvasBackground } from './components/CanvasBackground';
import { PublicLayout } from './components/PublicLayout';
import { RequireAccess } from './components/RequireAccess';
import { ServerStatusBanner } from './components/ServerStatusBanner';
import { AuditPage } from './features/admin/AuditPage';
import { BranchesPage } from './features/admin/BranchesPage';
import { EmailsPage } from './features/admin/EmailsPage';
import { StaffPage } from './features/admin/StaffPage';
import { LoginPage } from './features/auth/LoginPage';
import { WelcomePage } from './features/auth/WelcomePage';
import { FinanceReportPage } from './features/billing/FinanceReportPage';
import { InvoicesPage } from './features/billing/InvoicesPage';
import { AppointmentsPage } from './features/booking/AppointmentsPage';
import { DoctorsPage } from './features/booking/DoctorsPage';
import { LiveQueuePage } from './features/booking/LiveQueuePage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { LandingPage } from './features/landing/LandingPage';
import { NotFoundPage } from './features/landing/NotFoundPage';
import { BillsPage } from './features/patient/BillsPage';
import { ProfilePage } from './features/patient/ProfilePage';
import { DisplayPage } from './features/queue/DisplayPage';
import { QueuePage } from './features/queue/QueuePage';
import { ReportPage } from './features/patient/ReportPage';
import { ReportsPage } from './features/patient/ReportsPage';
import { LabOrdersPage } from './features/lab/LabOrdersPage';
import { LabPage } from './features/lab/LabPage';
import { PhoneListPage } from './features/reception/PhoneListPage';
import { SessionsPage } from './features/sessions/SessionsPage';

export function App() {
  return (
    <>
      <CanvasBackground />
      <ServerStatusBanner />
      <Routes>
        <Route index element={<LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="display/:sessionId" element={<DisplayPage />} />
        <Route element={<PublicLayout />}>
          <Route path="doctors" element={<DoctorsPage />} />
        </Route>
        <Route element={<RequireAccess />}>
          <Route element={<AppShell />}>
            <Route path="welcome" element={<WelcomePage />} />
            <Route element={<RequireAccess roles={['PATIENT']} />}>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="bills" element={<BillsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="appointments" element={<AppointmentsPage />} />
              <Route path="appointments/:id" element={<LiveQueuePage />} />
            </Route>
            <Route element={<RequireAccess roles={['DOCTOR', 'RECEPTIONIST']} />}>
              <Route path="queue" element={<QueuePage />} />
              <Route path="sessions" element={<SessionsPage />} />
            </Route>
            <Route element={<RequireAccess roles={['RECEPTIONIST']} />}>
              <Route path="phone-list" element={<PhoneListPage />} />
              <Route path="lab-orders" element={<LabOrdersPage />} />
            </Route>
            <Route element={<RequireAccess roles={['PATIENT', 'RECEPTIONIST']} />}>
              <Route path="reports/:id" element={<ReportPage />} />
            </Route>
            <Route element={<RequireAccess roles={['LAB_TECHNICIAN', 'PATHOLOGIST']} />}>
              <Route path="lab" element={<LabPage />} />
            </Route>
            <Route element={<RequireAccess roles={['RECEPTIONIST', 'FINANCE', 'ADMIN']} />}>
              <Route path="invoices" element={<InvoicesPage />} />
            </Route>
            <Route element={<RequireAccess roles={['FINANCE', 'ADMIN']} />}>
              <Route path="collection" element={<FinanceReportPage />} />
            </Route>
            <Route path="admin" element={<RequireAccess roles={['ADMIN']} />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="staff" element={<StaffPage />} />
              <Route path="branches" element={<BranchesPage />} />
              <Route path="emails" element={<EmailsPage />} />
              <Route path="audit" element={<AuditPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
