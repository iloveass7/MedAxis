import { Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { CanvasBackground } from './components/CanvasBackground';
import { RequireAccess } from './components/RequireAccess';
import { ServerStatusBanner } from './components/ServerStatusBanner';
import { AuditPage } from './features/admin/AuditPage';
import { BranchesPage } from './features/admin/BranchesPage';
import { StaffPage } from './features/admin/StaffPage';
import { LoginPage } from './features/auth/LoginPage';
import { WelcomePage } from './features/auth/WelcomePage';
import { LandingPage } from './features/landing/LandingPage';
import { NotFoundPage } from './features/landing/NotFoundPage';
import { ProfilePage } from './features/patient/ProfilePage';

export function App() {
  return (
    <>
      <CanvasBackground />
      <ServerStatusBanner />
      <Routes>
        <Route index element={<LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route element={<RequireAccess />}>
          <Route element={<AppShell />}>
            <Route path="welcome" element={<WelcomePage />} />
            <Route element={<RequireAccess roles={['PATIENT']} />}>
              <Route path="profile" element={<ProfilePage />} />
            </Route>
            <Route path="admin" element={<RequireAccess roles={['ADMIN']} />}>
              <Route path="staff" element={<StaffPage />} />
              <Route path="branches" element={<BranchesPage />} />
              <Route path="audit" element={<AuditPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
