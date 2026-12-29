import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarCheck,
  CircleCheck,
  Clock,
  FileText,
  Search,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { DoctorAvatar, initialsOf } from '../../components/DoctorAvatar';
import { Rating } from '../../components/Rating';
import { Card, CardTitle, Empty, PageHeader, QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { dhakaDay, formatDate, formatMoney, formatSerial, formatTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { DoctorResult, MyAppointment, MyReport, OpenSession } from '../../lib/types';
import { isActive } from '../booking/active';
import { useBooking } from '../booking/SessionBooking';
import { weeklyActivity } from './activity';
import { ActivityCard } from './ActivityCard';

const DAY_MS = 24 * 60 * 60 * 1000;
const pill = 'rounded-full bg-surface-lowest border-outline-variant/60 border';

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function SummaryTile({
  to,
  label,
  value,
  icon: Icon,
  color,
}: {
  to: string;
  label: string;
  value: number | undefined;
  icon: LucideIcon;
  color: string;
}) {
  return (
    <Link
      to={to}
      className="border-outline-variant/60 bg-surface-lowest/75 shadow-card hover:bg-surface-lowest flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors duration-120"
    >
      <span className={`flex size-9 items-center justify-center rounded-full ${color}`}>
        <Icon className="size-4.5" aria-hidden="true" />
      </span>
      <span>
        <span className="text-on-surface-variant block text-xs">{label}</span>
        <span className="font-display block text-2xl font-semibold tabular-nums">
          {value ?? '–'}
        </span>
      </span>
    </Link>
  );
}

function DatePicker({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const [days] = useState(() =>
    Array.from({ length: 7 }, (_, index) => new Date(Date.now() + index * DAY_MS)),
  );
  const part = (day: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', ...options }).format(day);
  return (
    <Card>
      <CardTitle aside={part(new Date(date), { month: 'long', year: 'numeric' })}>
        Select date
      </CardTitle>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const value = dhakaDay(day);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={value === date}
              aria-label={formatDate(day)}
              onClick={() => onChange(value)}
              className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-lg py-0.5 text-xs"
            >
              <span className={value === date ? 'font-semibold' : 'text-on-surface-variant'}>
                {part(day, { weekday: 'short' })}
              </span>
              <span
                className={`flex size-8 items-center justify-center rounded-full font-mono tabular-nums ${
                  value === date
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'group-hover:bg-surface-container'
                }`}
              >
                {part(day, { day: '2-digit' })}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

interface Chamber {
  doctor: DoctorResult;
  session: OpenSession;
}

/** The patient's own place in a session, or the button to book one. */
function BookOrFollow({
  chamber,
  mine,
  onBook,
}: {
  chamber: Chamber;
  mine: MyAppointment | undefined;
  onBook: () => void;
}) {
  if (mine) {
    return (
      <Link
        to={`/appointments/${mine.id}`}
        className={`${pill} text-primary px-3 py-1.5 text-xs font-semibold whitespace-nowrap`}
      >
        Queue {formatSerial(mine.serialNo)}
      </Link>
    );
  }
  const full = chamber.session.placesLeft === 0;
  return (
    <button
      type="button"
      disabled={full}
      onClick={onBook}
      aria-label={full ? undefined : `Book ${chamber.doctor.name}`}
      className={`${pill} cursor-pointer px-3 py-1.5 text-xs font-semibold hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {full ? 'Full' : 'Book'}
    </button>
  );
}

function FeaturedDoctor({
  doctor,
  session,
  mine,
  onBook,
}: {
  doctor: DoctorResult;
  session: OpenSession | undefined;
  mine: MyAppointment | undefined;
  onBook: (session: OpenSession) => void;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-on-surface-variant text-xs font-semibold">Featured specialist</p>
        <Link
          to={`/doctors/${doctor.id}`}
          aria-label={`Open the profile of ${doctor.name}`}
          title="Open the profile"
          className="bg-surface-low hover:bg-surface-container flex size-8 items-center justify-center rounded-full"
        >
          <ArrowUpRight className="size-4.5" aria-hidden="true" />
        </Link>
      </div>
      <div aria-live="polite">
        <h2 className="font-display text-[22px] font-semibold">{doctor.name}</h2>
        <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
          <span className="bg-role-doctor size-2 rounded-full" aria-hidden="true" />
          {doctor.specialty} · {doctor.bmdcNumber}
        </p>
      </div>
      <div className="bg-surface-low rounded-xl p-2">
        <DoctorAvatar doctor={doctor} className="h-52 w-full rounded-lg text-5xl" />
      </div>
      <div>
        <h3 className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          About {doctor.name}
          {doctor.rating && <Rating {...doctor.rating} />}
        </h3>
        <p className="text-on-surface-variant mt-1 text-xs leading-relaxed text-pretty">
          {doctor.about || 'This doctor has not written a description yet.'}
        </p>
      </div>
      <div className="border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="text-on-surface-variant flex items-center gap-1.5">
          <Clock className="text-primary size-3.5" aria-hidden="true" />
          {session
            ? `${formatDate(session.startsAt)}, ${formatTime(session.startsAt)}`
            : 'No session on this day'}
        </span>
        <span className="font-semibold tabular-nums">
          {session?.nextSerial && `Serial ${formatSerial(session.nextSerial)} · `}
          {formatMoney(doctor.feePaisa)}
        </span>
      </div>
      {mine ? (
        <Link
          to={`/appointments/${mine.id}`}
          className="bg-tertiary text-on-tertiary rounded-full py-3 text-center font-semibold hover:opacity-90"
        >
          Follow the queue, {formatSerial(mine.serialNo)}
        </Link>
      ) : (
        <button
          type="button"
          disabled={!session || session.placesLeft === 0}
          onClick={() => onBook(session!)}
          className="bg-tertiary text-on-tertiary cursor-pointer rounded-full py-3 font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {session?.placesLeft === 0 ? 'This session is full' : 'Book appointment'}
        </button>
      )}
    </Card>
  );
}

/** The patient's first page: their own numbers, and who they can see on a chosen day. */
export function OverviewPage() {
  const user = useUser();
  const { book, form } = useBooking();
  const [date, setDate] = useState(() => dhakaDay());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const featured = useRef<HTMLDivElement>(null);

  const doctors = useQuery({
    queryKey: ['doctors', 'overview'],
    queryFn: ({ signal }) => apiGet<DoctorResult[]>('/doctors', signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  const appointments = useQuery({
    queryKey: ['my-appointments'],
    queryFn: ({ signal }) => apiGet<MyAppointment[]>('/appointments/mine', signal),
  });
  const reports = useQuery({
    queryKey: ['reports'],
    queryFn: ({ signal }) => apiGet<MyReport[]>('/lab/reports', signal),
  });

  const active = appointments.data?.filter(isActive);
  const visits = appointments.data?.filter(({ status }) => status === 'COMPLETED');
  const mineIn = (session: OpenSession | undefined) =>
    active?.find((appointment) => appointment.session.id === session?.id);
  const sessionOn = (doctor: DoctorResult) =>
    doctor.sessions.find((session) => dhakaDay(session.startsAt) === date);
  const dayName = date === dhakaDay() ? 'Today' : formatDate(date);

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        subtitle="Browse verified specialists across MedAxis branches and book your next serial"
      >
        <Link
          to="/doctors"
          className={`${pill} hover:bg-surface-low flex items-center gap-2 px-4 py-2.5 text-xs font-semibold shadow-sm`}
        >
          <Search className="text-primary size-4" aria-hidden="true" />
          All doctors
        </Link>
        <Link
          to="/profile"
          className={`${pill} hover:bg-surface-low flex items-center gap-2.5 py-1.5 pr-4 pl-2 shadow-sm`}
        >
          <span
            aria-hidden="true"
            className="bg-primary text-on-primary flex size-7 items-center justify-center rounded-full text-xs font-semibold"
          >
            {initialsOf(user.name)}
          </span>
          <span>
            <span className="block text-xs font-semibold">{user.name}</span>
            <span className="text-on-surface-variant block font-mono text-[11px]">
              {user.patientCode}
            </span>
          </span>
        </Link>
      </PageHeader>

      <QueryView query={doctors}>
        {(list) => {
          const chambers = list.flatMap((doctor) => {
            const session = sessionOn(doctor);
            return session ? [{ doctor, session }] : [];
          });
          const chosen = list.find(({ id }) => id === selectedId) ?? chambers[0]?.doctor ?? list[0];
          const chosenSession = chosen && sessionOn(chosen);
          return (
            <div className="grid items-start gap-5 min-[1100px]:grid-cols-[2fr_1fr] min-[1100px]:grid-rows-[auto_1fr]">
              <div className="flex min-w-0 flex-col gap-5">
                <section
                  aria-label="Your summary"
                  className="grid grid-cols-2 gap-4 sm:grid-cols-4"
                >
                  <SummaryTile
                    to="/appointments"
                    label="My serials"
                    value={active?.length}
                    icon={CalendarCheck}
                    color="bg-blue-50 text-role-patient"
                  />
                  <SummaryTile
                    to="/reports"
                    label="Lab reports ready"
                    value={reports.data?.filter(({ isReady }) => isReady).length}
                    icon={FileText}
                    color="bg-rose-50 text-role-approver"
                  />
                  <SummaryTile
                    to="/appointments"
                    label="Completed visits"
                    value={visits?.length}
                    icon={CircleCheck}
                    color="bg-warning-container text-on-warning-container"
                  />
                  <SummaryTile
                    to="/doctors"
                    label="Specialists"
                    value={list.length}
                    icon={Stethoscope}
                    color="bg-success-container text-on-success-container"
                  />
                </section>
                {visits && reports.data && (
                  <ActivityCard
                    weeks={weeklyActivity(
                      visits.map(({ session }) => session.startsAt),
                      reports.data.map(({ orderedAt }) => orderedAt),
                    )}
                  />
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1">
                <DatePicker date={date} onChange={setDate} />
                {chosen && (
                  <div ref={featured} className="scroll-mt-20">
                    <FeaturedDoctor
                      doctor={chosen}
                      session={chosenSession}
                      mine={mineIn(chosenSession)}
                      onBook={(session) => book(chosen, session)}
                    />
                  </div>
                )}
              </div>

              <div className="grid min-w-0 gap-5 md:grid-cols-2">
                <Card>
                  <CardTitle aside={dayName}>Open chambers</CardTitle>
                  {chambers.length === 0 ? (
                    <Empty title="No chambers on this day">Choose another date.</Empty>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {chambers.map((chamber) => (
                        <li
                          key={chamber.session.id}
                          className="bg-surface-low flex items-center justify-between gap-3 rounded-lg p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">
                              {chamber.doctor.specialty} · {chamber.session.branch.name}
                            </p>
                            <p className="text-on-surface-variant mt-0.5 text-xs">
                              {formatTime(chamber.session.startsAt)} to{' '}
                              {formatTime(chamber.session.endsAt)} · {chamber.session.placesLeft}{' '}
                              left
                            </p>
                          </div>
                          <BookOrFollow
                            chamber={chamber}
                            mine={mineIn(chamber.session)}
                            onBook={() => book(chamber.doctor, chamber.session)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card>
                  <CardTitle aside="Select to inspect">Specialists</CardTitle>
                  <ul className="-mx-2 flex flex-col gap-1.5">
                    {list.map((doctor) => (
                      <li key={doctor.id}>
                        <button
                          type="button"
                          aria-pressed={doctor.id === chosen?.id}
                          onClick={() => {
                            setSelectedId(doctor.id);
                            // On a phone the card is above the list, so bring it back into view.
                            featured.current?.scrollIntoView({ block: 'nearest' });
                          }}
                          className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border p-2.5 text-left transition-colors duration-120 ${
                            doctor.id === chosen?.id
                              ? 'border-primary/30 bg-blue-50/70'
                              : 'hover:bg-surface-low border-transparent'
                          }`}
                        >
                          <DoctorAvatar
                            doctor={doctor}
                            closeUp
                            className="size-10 rounded-full text-sm"
                          />
                          <span className="min-w-0 flex-1 text-xs">
                            <span className="block font-semibold">{doctor.name}</span>
                            <span className="block text-teal-700">{doctor.specialty}</span>
                          </span>
                          <span className="font-mono text-xs tabular-nums">
                            {formatMoney(doctor.feePaisa)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            </div>
          );
        }}
      </QueryView>
      {form}
    </>
  );
}
