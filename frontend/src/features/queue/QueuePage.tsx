import { useQuery } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AppointmentBadge, LiveBadge, SessionBadge } from '../../components/status';
import {
  Badge,
  Button,
  buttonClass,
  Card,
  CardTitle,
  Empty,
  PageHeader,
  QueryView,
  Select,
  Table,
} from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { ageFrom, dhakaDay, formatSerial, formatTime } from '../../lib/format';
import { LIVE_BACKUP_MS, useLiveSessions } from '../../lib/live';
import type {
  AppointmentStatus,
  QueueAppointment,
  SessionQueue,
  StaffSession,
} from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { LogsLink } from '../logs/LogsLink';
import { SessionActions } from '../sessions/SessionActions';
import { AddPatientModal } from './AddPatientModal';
import { PatientReportsModal } from './PatientReportsModal';

type RowAction = 'check-in' | 'rejoin' | 'no-show';

const rowActions: Partial<Record<AppointmentStatus, [RowAction, string][]>> = {
  BOOKED: [
    ['check-in', 'Check in'],
    ['no-show', 'Did not come'],
  ],
  CHECKED_IN: [['no-show', 'Has left']],
  SKIPPED: [
    ['rejoin', 'Rejoin queue'],
    ['no-show', 'Has left'],
  ],
};

/** From check-in on, a doctor may read the patient's reports. */
const seenByDoctor: AppointmentStatus[] = ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'];

function MedicalNotes({ notes }: { notes: NonNullable<QueueAppointment['patient']['notes']> }) {
  const lines = [
    ['Allergies', notes.allergies.join(', ')],
    ['Conditions', notes.chronicConditions],
    ['Medicines', notes.medications],
    ['Blood group', notes.bloodGroup],
  ].filter(([, value]) => value);
  if (lines.length === 0) return null;
  return (
    <dl className="border-outline-variant/50 mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2">
      {lines.map(([label, value]) => (
        <div key={label}>
          <dt className="text-on-surface-variant text-xs font-semibold">{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CurrentPatient({ queue }: { queue: SessionQueue }) {
  const current = queue.appointments.find(({ status }) => status === 'IN_CONSULTATION');
  const next = queue.appointments.find(({ status }) => status === 'CHECKED_IN');
  const callNext = useAction(() =>
    apiPost(`/sessions/${queue.id}/call-next`, { currentAppointmentId: current?.id ?? null }),
  );
  const skip = useAction((id: string) => apiPost(`/appointments/${id}/skip`));
  const finish = useAction(() => apiPost(`/sessions/${queue.id}/finish`), {
    success: 'Session finished',
  });
  const busy = callNext.isPending || skip.isPending || finish.isPending;
  const open = queue.status === 'SCHEDULED' || queue.status === 'IN_PROGRESS';

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="font-display bg-role-doctor flex size-16 items-center justify-center rounded-xl text-xl font-bold text-white tabular-nums">
            {current ? formatSerial(current.serialNo) : '--'}
          </span>
          <div>
            <p className="text-xs font-semibold text-teal-700">
              {current?.calledAt
                ? `With the doctor since ${formatTime(current.calledAt)}`
                : 'Nobody is with the doctor'}
            </p>
            {current && (
              <>
                <p className="font-display text-lg font-semibold">
                  {current.patient.name}, {ageFrom(current.patient.dateOfBirth)}
                </p>
                <p className="text-on-surface-variant font-mono text-xs">
                  {current.patient.patientCode}
                </p>
              </>
            )}
          </div>
        </div>
        {queue.canManage && open && (
          <div className="flex flex-wrap gap-2">
            {current && (
              <Button variant="secondary" disabled={busy} onClick={() => skip.mutate(current.id)}>
                Skip
              </Button>
            )}
            {(current || next) && (
              <Button variant="success" disabled={busy} onClick={() => callNext.mutate()}>
                {current && next
                  ? `Complete and call ${formatSerial(next.serialNo)}`
                  : current
                    ? 'Complete'
                    : `Call ${formatSerial(next!.serialNo)}`}
              </Button>
            )}
            {queue.status === 'IN_PROGRESS' && !current && !next && (
              <Button variant="secondary" disabled={busy} onClick={() => finish.mutate()}>
                Finish session
              </Button>
            )}
          </div>
        )}
      </div>
      {current?.patient.notes && <MedicalNotes notes={current.patient.notes} />}
    </Card>
  );
}

function QueueTable({ queue }: { queue: SessionQueue }) {
  const user = useUser();
  const [reportsOf, setReportsOf] = useState<QueueAppointment['patient'] | null>(null);
  const move = useAction(({ id, action }: { id: string; action: RowAction }) =>
    apiPost(`/appointments/${id}/${action}`),
  );
  const rank: Record<AppointmentStatus, number> = {
    IN_CONSULTATION: 0,
    CHECKED_IN: 1,
    BOOKED: 1,
    SKIPPED: 2,
    COMPLETED: 3,
    NO_SHOW: 4,
    CANCELLED: 5,
  };
  // The API sends queue order, which this sort keeps within each group.
  const rows = queue.appointments.toSorted((a, b) => rank[a.status] - rank[b.status]);
  if (rows.length === 0) return <Empty title="No bookings yet" />;
  return (
    <>
      <Table head={['Serial', 'Patient', 'Phone', 'Status', 'Actions']}>
        {rows.map(({ id, serialNo, status, patient }) => (
          <tr key={id}>
            <td className="font-mono font-semibold">{formatSerial(serialNo)}</td>
            <td>
              <p className="font-semibold">{patient.name}</p>
              <p className="text-on-surface-variant text-xs">
                {patient.patientCode} · {ageFrom(patient.dateOfBirth)} years
              </p>
            </td>
            <td className="font-mono text-xs">{patient.phone}</td>
            <td>
              <AppointmentBadge status={status} />
            </td>
            <td>
              <div className="flex flex-wrap gap-1.5">
                {user.role === 'DOCTOR' && seenByDoctor.includes(status) && (
                  <Button size="sm" variant="secondary" onClick={() => setReportsOf(patient)}>
                    Reports
                  </Button>
                )}
                {rowActions[status]?.map(([action, label], index) => (
                  <Button
                    key={action}
                    size="sm"
                    variant={index === 0 && status !== 'CHECKED_IN' ? 'secondary' : 'quiet'}
                    disabled={move.isPending}
                    onClick={() => move.mutate({ id, action })}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      {reportsOf && <PatientReportsModal patient={reportsOf} onClose={() => setReportsOf(null)} />}
    </>
  );
}

function SessionDesk({ sessionId }: { sessionId: string }) {
  const live = useLiveSessions([sessionId]);
  const [adding, setAdding] = useState(false);
  const queue = useQuery({
    queryKey: ['queue', sessionId],
    queryFn: ({ signal }) => apiGet<SessionQueue>(`/sessions/${sessionId}/queue`, signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  return (
    <QueryView query={queue}>
      {(data) => {
        const count = (status: AppointmentStatus) =>
          data.appointments.filter((appointment) => appointment.status === status).length;
        const open = data.status === 'SCHEDULED' || data.status === 'IN_PROGRESS';
        return (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <LiveBadge live={live} />
                <SessionBadge status={data.status} />
                {data.delayMinutes > 0 && (
                  <Badge tone="warning">{data.delayMinutes} min late</Badge>
                )}
                <span className="text-on-surface-variant text-xs">
                  {count('CHECKED_IN')} waiting · {count('BOOKED')} not arrived ·{' '}
                  {count('COMPLETED')} seen · about {data.averageMinutes} min each
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/display/${sessionId}`}
                  target="_blank"
                  className={buttonClass('secondary')}
                >
                  <Monitor className="size-4" aria-hidden="true" />
                  Waiting-room screen
                </Link>
                {data.canManage && open && (
                  <SessionActions
                    session={{
                      id: sessionId,
                      booked: count('BOOKED') + count('CHECKED_IN') + count('SKIPPED'),
                    }}
                  />
                )}
                {data.worksAtDesk && open && (
                  <Button onClick={() => setAdding(true)}>Add patient</Button>
                )}
              </div>
            </div>
            <CurrentPatient queue={data} />
            <Card>
              <CardTitle>Queue</CardTitle>
              <QueueTable queue={data} />
            </Card>
            {adding && (
              <AddPatientModal
                sessionId={sessionId}
                title={`Add a patient for ${data.doctor}`}
                onClose={() => setAdding(false)}
              />
            )}
          </div>
        );
      }}
    </QueryView>
  );
}

export function QueuePage() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) => apiGet<StaffSession[]>('/sessions', signal),
  });
  return (
    <>
      <PageHeader
        title={user.role === 'DOCTOR' ? "Today's queue" : 'Queue desk'}
        eyebrow={user.branch?.name}
      >
        <LogsLink />
      </PageHeader>
      <QueryView query={sessions}>
        {(all) => {
          const today = all.filter(({ startsAt }) => dhakaDay(startsAt) === dhakaDay());
          const isOpen = ({ status }: StaffSession) =>
            status === 'IN_PROGRESS' || status === 'SCHEDULED';
          const selected =
            today.find(({ id }) => id === params.get('session')) ?? today.find(isOpen) ?? today[0];
          if (!selected) {
            return (
              <Card>
                <Empty title="No sessions today">
                  <Link to="/sessions" className="text-primary font-semibold hover:underline">
                    See upcoming sessions
                  </Link>
                </Empty>
              </Card>
            );
          }
          return (
            <>
              {today.length > 1 && (
                <div className="mb-5 max-w-lg">
                  <Select
                    label="Session"
                    value={selected.id}
                    onChange={(event) =>
                      setParams({ session: event.target.value }, { replace: true })
                    }
                  >
                    {today.map((session) => (
                      <option key={session.id} value={session.id}>
                        {session.doctor}, {formatTime(session.startsAt)} to{' '}
                        {formatTime(session.endsAt)}
                        {session.room && `, room ${session.room}`}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <SessionDesk key={selected.id} sessionId={selected.id} />
            </>
          );
        }}
      </QueryView>
    </>
  );
}
