import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { AppointmentBadge } from '../../components/status';
import {
  Button,
  buttonClass,
  Card,
  CardTitle,
  Empty,
  PageHeader,
  QueryView,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatDate, formatSerial, formatTime } from '../../lib/format';
import { useLiveSessions } from '../../lib/live';
import type { AppointmentStatus, MyAppointment } from '../../lib/types';
import { ReviewModal } from './ReviewModal';

const activeStatuses: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'SKIPPED'];
const isActive = (appointment: MyAppointment) => activeStatuses.includes(appointment.status);

function AppointmentRow({ appointment }: { appointment: MyAppointment }) {
  const { session } = appointment;
  const [reviewing, setReviewing] = useState(false);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div className="flex items-center gap-4">
        <span className="font-display text-primary w-12 text-xl font-bold tabular-nums">
          {formatSerial(appointment.serialNo)}
        </span>
        <div>
          <p className="font-semibold">{session.doctor}</p>
          <p className="text-on-surface-variant text-xs">
            {formatDate(session.startsAt)}, {formatTime(session.startsAt)} · {session.branch}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <AppointmentBadge status={appointment.status} />
        {isActive(appointment) && (
          <Link to={`/appointments/${appointment.id}`} className={buttonClass('primary', 'sm')}>
            Follow the queue
          </Link>
        )}
        {appointment.status === 'COMPLETED' &&
          (appointment.rating ? (
            <span className="text-on-surface-variant text-xs">
              You rated {appointment.rating} of 5
            </span>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setReviewing(true)}>
              Leave a review
            </Button>
          ))}
      </div>
      {reviewing && <ReviewModal appointment={appointment} onClose={() => setReviewing(false)} />}
    </li>
  );
}

export function AppointmentsPage() {
  const appointments = useQuery({
    queryKey: ['my-appointments'],
    queryFn: ({ signal }) => apiGet<MyAppointment[]>('/appointments/mine', signal),
  });
  useLiveSessions(
    (appointments.data ?? [])
      .filter(isActive)
      .slice(0, 20)
      .map(({ session }) => session.id),
  );
  return (
    <>
      <PageHeader title="My appointments">
        <Link to="/doctors" className={buttonClass()}>
          Book a doctor
        </Link>
      </PageHeader>
      <QueryView query={appointments}>
        {(list) => {
          const active = list.filter(isActive).toReversed();
          const past = list.filter((appointment) => !isActive(appointment));
          return (
            <div className="flex flex-col gap-5">
              <Card>
                <CardTitle>Upcoming</CardTitle>
                {active.length === 0 ? (
                  <Empty title="No upcoming appointments">Book a doctor to get a serial.</Empty>
                ) : (
                  <ul className="divide-outline-variant/40 divide-y">
                    {active.map((item) => (
                      <AppointmentRow key={item.id} appointment={item} />
                    ))}
                  </ul>
                )}
              </Card>
              {past.length > 0 && (
                <Card>
                  <CardTitle>Past</CardTitle>
                  <ul className="divide-outline-variant/40 divide-y">
                    {past.map((item) => (
                      <AppointmentRow key={item.id} appointment={item} />
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
