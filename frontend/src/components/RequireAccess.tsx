import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';
import type { Role } from '../lib/types';
import { homePath } from './AppShell';
import { Loading } from './ui';

export function RequireAccess({ roles }: { roles?: Role[] }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <Loading label="Checking your session" />;
  if (user === null) {
    // Emailed links open the right page after signing in.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath(user.role)} replace />;
  return <Outlet />;
}
