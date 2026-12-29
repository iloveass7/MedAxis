import {
  Building2,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Mail,
  Menu,
  Phone,
  ReceiptText,
  ScrollText,
  Stethoscope,
  Search,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth, useUser } from '../lib/auth';
import { roleNames, type Role } from '../lib/types';
import { Brand } from './Brand';
import { ConfirmEmailBanner } from './ConfirmEmailBanner';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
}

/** Hides pages a role cannot use. The API enforces the same rules on every request. */
export const navItems: NavItem[] = [
  { to: '/overview', label: 'Doctors', icon: Stethoscope, roles: ['PATIENT'] },
  {
    to: '/doctors',
    label: 'Find a doctor',
    icon: Search,
    roles: ['PATIENT'],
  },
  { to: '/appointments', label: 'My appointments', icon: CalendarCheck, roles: ['PATIENT'] },
  { to: '/reports', label: 'My reports', icon: FileText, roles: ['PATIENT'] },
  { to: '/lab', label: 'Laboratory', icon: FlaskConical, roles: ['LAB_TECHNICIAN', 'PATHOLOGIST'] },
  { to: '/bills', label: 'My bills', icon: ReceiptText, roles: ['PATIENT'] },
  { to: '/queue', label: 'Queue', icon: ListOrdered, roles: ['DOCTOR', 'RECEPTIONIST'] },
  { to: '/sessions', label: 'Sessions', icon: CalendarDays, roles: ['DOCTOR', 'RECEPTIONIST'] },
  { to: '/lab-orders', label: 'Lab orders', icon: FlaskConical, roles: ['RECEPTIONIST'] },
  { to: '/phone-list', label: 'Patients to phone', icon: Phone, roles: ['RECEPTIONIST'] },
  { to: '/profile', label: 'My profile', icon: UserRound, roles: ['PATIENT'] },
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN'] },
  { to: '/admin/staff', label: 'Staff', icon: UsersRound, roles: ['ADMIN'] },
  { to: '/admin/branches', label: 'Branches', icon: Building2, roles: ['ADMIN'] },
  {
    to: '/invoices',
    label: 'Invoices',
    icon: ReceiptText,
    roles: ['RECEPTIONIST', 'FINANCE', 'ADMIN'],
  },
  { to: '/collection', label: 'Collection report', icon: ChartColumn, roles: ['FINANCE', 'ADMIN'] },
  {
    to: '/logs',
    label: 'Department log',
    icon: History,
    roles: ['DOCTOR', 'RECEPTIONIST', 'LAB_TECHNICIAN', 'PATHOLOGIST', 'FINANCE'],
  },
  { to: '/admin/lab-tests', label: 'Lab tests', icon: FlaskConical, roles: ['ADMIN'] },
  { to: '/admin/emails', label: 'Sent emails', icon: Mail, roles: ['ADMIN'] },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, roles: ['ADMIN'] },
];

export const homePath = (role: Role) =>
  navItems.find((item) => item.roles.includes(role))?.to ?? '/welcome';

const roleColors: Record<Role, string> = {
  PATIENT: 'bg-role-patient text-white',
  // White on this teal is too faint to read.
  DOCTOR: 'bg-role-doctor text-on-surface',
  RECEPTIONIST: 'bg-role-reception text-white',
  LAB_TECHNICIAN: 'bg-role-lab text-white',
  PATHOLOGIST: 'bg-role-approver text-white',
  FINANCE: 'bg-role-finance text-white',
  ADMIN: 'bg-role-admin text-white',
};

export function AppShell() {
  const user = useUser();
  const { logOut } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:flex">
      <a
        href="#content"
        className="bg-tertiary text-on-tertiary sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <div className="bg-surface/85 sticky print:hidden top-0 z-30 flex items-center justify-between px-4 py-3 backdrop-blur-xl lg:hidden">
        <Brand detail={user.branch?.name} />
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="navigation"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="cursor-pointer rounded-md p-2"
        >
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>

      <aside
        id="navigation"
        className={`print:hidden border-surface-lowest/90 bg-surface/95 z-20 flex-col justify-between border p-5 shadow-lg backdrop-blur-xl lg:sticky lg:top-4 lg:m-4 lg:mr-0 lg:flex lg:h-[calc(100dvh-2rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:rounded-2xl lg:bg-surface/25 lg:backdrop-blur-none ${
          open ? 'fixed inset-x-0 top-16 bottom-0 flex overflow-y-auto' : 'hidden'
        }`}
      >
        <div>
          <div className="mb-6 hidden px-2 lg:block">
            <Brand detail={user.branch?.name} />
          </div>
          <nav aria-label="Main" className="flex flex-col gap-1">
            {navItems
              .filter((item) => item.roles.includes(user.role))
              .map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 font-semibold transition-colors duration-120 ${
                      isActive
                        ? 'bg-surface-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:bg-surface-lowest/60'
                    }`
                  }
                >
                  <Icon className="size-5" aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
          </nav>
        </div>

        <div className="bg-surface-lowest mt-6 flex items-center justify-between gap-2 rounded-lg p-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{user.name}</p>
            <span
              className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${roleColors[user.role]}`}
            >
              {roleNames[user.role]}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            aria-label="Sign out"
            title="Sign out"
            className="hover:bg-surface-low cursor-pointer rounded-md p-2"
          >
            <LogOut className="size-5" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <main id="content" className="min-w-0 flex-1 p-4 sm:p-7">
        <ConfirmEmailBanner />
        <Outlet />
      </main>
    </div>
  );
}
