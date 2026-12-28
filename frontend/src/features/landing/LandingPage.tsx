import {
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  ListOrdered,
  ReceiptText,
  ShieldCheck,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { homePath } from '../../components/AppShell';
import { Brand } from '../../components/Brand';
import { PanelDiscs } from '../../components/CanvasBackground';
import { buttonClass } from '../../components/ui';
import { useAuth } from '../../lib/auth';

interface Service {
  title: string;
  text: string;
  icon: LucideIcon;
  color: string;
}

const services: Service[] = [
  {
    title: 'Doctor booking',
    text: 'Choose a doctor, branch and session. Each serial belongs to one patient only.',
    icon: CalendarCheck,
    color: 'text-role-patient',
  },
  {
    title: 'Live queue',
    text: 'See who is being served, how many are ahead of you and your estimated wait.',
    icon: ListOrdered,
    color: 'text-role-patient',
  },
  {
    title: 'Doctor console',
    text: 'Publish sessions, call the next patient and announce delays.',
    icon: Stethoscope,
    color: 'text-role-doctor',
  },
  {
    title: 'Reception desk',
    text: 'Register walk-ins, check patients in and help anyone who missed their turn.',
    icon: ClipboardList,
    color: 'text-role-reception',
  },
  {
    title: 'Sample tracking',
    text: 'Follow every sample from collection to result.',
    icon: FlaskConical,
    color: 'text-role-lab',
  },
  {
    title: 'Report approval',
    text: 'A second person approves each result before the patient can see it.',
    icon: ClipboardCheck,
    color: 'text-role-approver',
  },
  {
    title: 'Billing and dues',
    text: 'Invoices, partial payments and refunds in one ledger.',
    icon: ReceiptText,
    color: 'text-role-finance',
  },
  {
    title: 'Accountability',
    text: 'Every important change records who made it, when and why.',
    icon: ShieldCheck,
    color: 'text-role-admin',
  },
];

export function LandingPage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-6 sm:px-7">
      <header className="flex items-center justify-between">
        <Brand detail="3 branches · Dhaka" />
        <Link to={user ? homePath(user.role) : '/login'} className={buttonClass('secondary')}>
          {user ? 'Open my workspace' : 'Sign in'}
        </Link>
      </header>

      <main className="flex-1">
        <section className="from-surface/90 to-surface/35 relative isolate mt-8 rounded-[28px] border border-white/80 bg-linear-to-b px-5 py-16 text-center shadow-[0_24px_60px_rgb(74_95_152/0.14)] sm:py-24">
          <PanelDiscs />
          <h1 className="font-display mx-auto max-w-2xl text-3xl font-bold tracking-tight text-balance sm:text-[40px] sm:leading-12">
            Unified and transparent healthcare
          </h1>
          <p className="text-on-surface-variant mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty">
            One platform across all branches. Know when you will be seen, follow the live queue and
            read approved reports online.
          </p>
          <Link to="/doctors" className={`${buttonClass()} mt-7`}>
            Find a doctor
          </Link>
        </section>

        <section aria-labelledby="services-title" className="mt-14">
          <h2 id="services-title" className="font-display text-center text-[22px] font-semibold">
            Our services
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {services.map(({ title, text, icon: Icon, color }) => (
              <li
                key={title}
                className="border-outline-variant/40 bg-surface-lowest/90 shadow-card rounded-xl border p-5"
              >
                <span className="bg-surface-low inline-flex size-10 items-center justify-center rounded-md">
                  <Icon className={`size-5 ${color}`} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-semibold">{title}</h3>
                <p className="text-on-surface-variant mt-1.5 leading-relaxed">{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="text-on-surface-variant mt-10 text-xs">
        Demonstration project. All patients, doctors and reports are fictional.
      </footer>
    </div>
  );
}
