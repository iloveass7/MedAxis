import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';
import { AppointmentBadge, LiveBadge } from '../../components/status';
import { Button, Card, Modal, PageHeader, QueryView } from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { formatDate, formatSerial, formatTime, formatWait } from '../../lib/format';
import { LIVE_BACKUP_MS, useLiveSessions } from '../../lib/live';
import type { LiveAppointment } from '../../lib/types';
import { useAction } from '../../lib/useAction';

/** Tells the patient what to do now, in one sentence. */
function advice({ status, sessionStatus, peopleAhead }: LiveAppointment): string {
  switch (status) {
    case 'IN_CONSULTATION':
      return 'It is your turn. Please go in.';
    case 'COMPLETED':
      return 'Your visit is complete.';
    case 'SKIPPED':
      return 'Your turn was called but you were not there. Go to the reception desk to rejoin.';
    case 'NO_SHOW':
      return 'You were marked as not present. Please ask the reception desk.';
    case 'CANCELLED':
      return sessionStatus === 'CANCELLED'
        ? 'The doctor cancelled this session.'
        : 'This appointment was cancelled.';
    case 'BOOKED':
      return 'Please check in at the reception desk when you arrive.';
    case 'CHECKED_IN':
      return (peopleAhead ?? 0) <= 2
        ? 'Please stay near the room. Your turn is close.'
        : 'You are checked in. This page updates by itself.';
  }
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-low rounded-lg p-4">
      <dt className="text-on-surface-variant text-xs font-semibold">{label}</dt>
      <dd className="font-display mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function LiveQueue({ appointment }: { appointment: LiveAppointment }) {
  const live = useLiveSessions([appointment.sessionId]);
  const [confirming, setConfirming] = useState(false);
  const cancel = useAction(() => apiPost(`/appointments/${appointment.id}/cancel`), {
    success: 'Appointment cancelled',
    onSuccess: () => setConfirming(false),
  });
  const waiting = appointment.status === 'BOOKED' || appointment.status === 'CHECKED_IN';

  return (
    <Card className="mx-auto max-w-2xl sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-xl font-semibold">{appointment.doctor}</p>
          <p className="text-on-surface-variant mt-0.5">
            {appointment.specialty} · {appointment.branch}
            {appointment.room && `, room ${appointment.room}`}
          </p>
          <p className="text-on-surface-variant mt-0.5">
            {formatDate(appointment.startsAt)}, {formatTime(appointment.startsAt)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <LiveBadge live={live} />
          <AppointmentBadge status={appointment.status} />
        </div>
      </div>

      <div className="my-7 text-center">
        <p className="text-on-surface-variant text-xs font-semibold">Your serial</p>
        <p className="font-display text-primary text-7xl font-bold tabular-nums">
          {formatSerial(appointment.serialNo)}
        </p>
      </div>

      <p
        role="status"
        className="bg-primary/10 text-primary rounded-lg px-4 py-3 text-center text-base font-semibold"
      >
        {advice(appointment)}
      </p>

      {waiting && (
        <>
          <dl className="mt-5 grid gap-3 sm:grid-cols-3">
            <Figure
              label="Now serving"
              value={appointment.nowServing ? formatSerial(appointment.nowServing) : 'Nobody yet'}
            />
            <Figure label="People ahead" value={String(appointment.peopleAhead ?? 0)} />
            <Figure label="Estimated wait" value={formatWait(appointment.estimatedMinutes ?? 0)} />
          </dl>
          <p className="text-on-surface-variant mt-3 text-xs">
            This is an estimate, from about {appointment.averageMinutes} min for each patient
            {appointment.delayMinutes > 0 &&
              ` and the doctor's ${appointment.delayMinutes} min delay`}
            .
          </p>
          <Button
            variant="quiet"
            size="sm"
            className="text-error mt-5"
            onClick={() => setConfirming(true)}
          >
            Cancel appointment
          </Button>
        </>
      )}

      {confirming && (
        <Modal title="Cancel this appointment?" onClose={() => setConfirming(false)}>
          <p className="text-on-surface-variant">
            Your serial will go to someone else. To return, you would need to book again.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button variant="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>
              Cancel appointment
            </Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

export function LiveQueuePage() {
  const { id } = useParams();
  const appointment = useQuery({
    queryKey: ['live', id],
    queryFn: ({ signal }) => apiGet<LiveAppointment>(`/appointments/${id}/live`, signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  return (
    <>
      <PageHeader title="Live queue" />
      <QueryView query={appointment}>{(data) => <LiveQueue appointment={data} />}</QueryView>
    </>
  );
}
