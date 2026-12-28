import { Link, Outlet } from 'react-router';
import { useAuth } from '../lib/auth';
import { AppShell } from './AppShell';
import { Brand } from './Brand';
import { buttonClass, Loading } from './ui';

/** Pages anyone can open. Signed-in people keep their usual menu. */
export function PublicLayout() {
  const { user } = useAuth();
  if (user === undefined) return <Loading label="Checking your session" />;
  if (user) return <AppShell />;
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-7">
      <header className="mb-8 flex items-center justify-between">
        <Link to="/" className="rounded-md">
          <Brand />
        </Link>
        <Link to="/login" className={buttonClass('secondary')}>
          Sign in
        </Link>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
