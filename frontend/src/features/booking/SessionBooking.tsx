import { Clock, MapPin } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Badge, Button, Modal } from '../../components/ui';
import { apiPost } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dhakaDay, formatDate, formatMoney, formatSerial, formatTime } from '../../lib/format';
import type { DoctorResult, OpenSession } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const dayLabel = (startsAt: string) =>
  dhakaDay(startsAt) === dhakaDay() ? 'Today' : formatDate(startsAt);

function BookModal({
  doctor,
  session,
  onClose,
}: {
  doctor: DoctorResult;
  session: OpenSession;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  // One key per opened form, so pressing twice or retrying books only once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const book = useAction(
    () =>
      apiPost<{ id: string; serialNo: number }>(
        `/sessions/${session.id}/appointments`,
        {},
        idempotencyKey,
      ),
    { success: 'Your serial is booked', onSuccess: ({ id }) => navigate(`/appointments/${id}`) },
  );
  return (
    <Modal title={`Book ${doctor.name}`} onClose={onClose}>
      <dl className="grid grid-cols-[7rem_1fr] gap-y-2.5">
        <dt className="text-on-surface-variant">When</dt>
        <dd className="font-semibold">
          {dayLabel(session.startsAt)}, {formatTime(session.startsAt)} to{' '}
          {formatTime(session.endsAt)}
        </dd>
        <dt className="text-on-surface-variant">Where</dt>
        <dd className="font-semibold">
          {session.branch.name}
          {session.room && `, room ${session.room}`}
        </dd>
        <dt className="text-on-surface-variant">Fee</dt>
        <dd className="font-semibold">{formatMoney(doctor.feePaisa)}, paid at the counter</dd>
      </dl>
      <p className="bg-surface-low text-on-surface-variant mt-4 rounded-md p-3">
        You will get the next free serial
        {session.nextSerial && `, about ${formatSerial(session.nextSerial)}`}. The number is final
        once booked.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Go back
        </Button>
        <Button busy={book.isPending} onClick={() => book.mutate()}>
          Confirm booking
        </Button>
      </div>
    </Modal>
  );
}

export function SessionRow({
  session,
  canBook,
  onBook,
}: {
  session: OpenSession;
  canBook: boolean;
  onBook: () => void;
}) {
  return (
    <li className="bg-surface-low flex items-center justify-between gap-3 rounded-lg p-3">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          {dayLabel(session.startsAt)}, {formatTime(session.startsAt)} to{' '}
          {formatTime(session.endsAt)}
        </p>
        <p className="text-on-surface-variant mt-1 flex items-center gap-1.5 text-xs">
          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
          {session.branch.name}
          {session.distanceKm ? ` · ${session.distanceKm} km away` : ''}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge
            tone={
              session.placesLeft === 0 ? 'error' : session.placesLeft < 4 ? 'warning' : 'success'
            }
          >
            {session.placesLeft === 0 ? 'Full' : `${session.placesLeft} places left`}
          </Badge>
          {session.delayMinutes > 0 && (
            <Badge tone="warning">{session.delayMinutes} min late</Badge>
          )}
        </p>
      </div>
      {canBook && (
        <Button size="sm" disabled={session.placesLeft === 0} onClick={onBook}>
          Book
        </Button>
      )}
    </li>
  );
}

/** Opens the booking form, or the sign-in page first for a visitor. */
export function useBooking() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [booking, setBooking] = useState<{ doctor: DoctorResult; session: OpenSession } | null>(
    null,
  );
  return {
    canBook: !user || user.role === 'PATIENT',
    book: (doctor: DoctorResult, session: OpenSession) =>
      user
        ? setBooking({ doctor, session })
        : navigate('/login', { state: { from: `/doctors/${doctor.id}` } }),
    form: booking && <BookModal {...booking} onClose={() => setBooking(null)} />,
  };
}
