import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Clock, MapPin } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Rating } from '../../components/Rating';
import {
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  PageHeader,
  QueryView,
  Select,
} from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dhakaDay, formatDate, formatMoney, formatSerial, formatTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { Branch, DoctorResult, OpenSession } from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { DoctorReviewsModal } from './DoctorReviewsModal';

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

function SessionRow({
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

function DoctorCard({
  doctor,
  filtered,
  canBook,
  onBook,
}: {
  doctor: DoctorResult;
  filtered: boolean;
  canBook: boolean;
  onBook: (session: OpenSession) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [readingReviews, setReadingReviews] = useState(false);
  const matching = doctor.sessions.filter((session) => session.matches);
  const onlyAlternatives = filtered && matching.length === 0 && doctor.sessions.length > 0;
  const list = showAll || onlyAlternatives ? doctor.sessions : matching;
  const visible = showAll ? list : list.slice(0, 2);

  return (
    <Card className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{doctor.name}</h2>
          <p className="text-xs font-semibold text-teal-700">{doctor.specialty}</p>
          <p className="text-on-surface-variant mt-0.5 font-mono text-xs">{doctor.bmdcNumber}</p>
          {doctor.rating && (
            <button
              type="button"
              onClick={() => setReadingReviews(true)}
              className="mt-1 cursor-pointer rounded-sm hover:underline"
            >
              <Rating {...doctor.rating} />
            </button>
          )}
        </div>
        <p className="font-semibold tabular-nums">{formatMoney(doctor.feePaisa)}</p>
      </div>
      {doctor.about && <p className="text-on-surface-variant mt-2 text-xs">{doctor.about}</p>}
      <div className="mt-4 flex flex-1 flex-col">
        {onlyAlternatives && (
          <p className="text-warning mb-2 text-xs font-semibold">
            Not available for your choice. Other times and branches:
          </p>
        )}
        {doctor.sessions.length === 0 ? (
          <p className="text-on-surface-variant text-xs">No sessions in the next 7 days</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visible.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                canBook={canBook}
                onBook={() => onBook(session)}
              />
            ))}
          </ul>
        )}
        {doctor.sessions.length > visible.length && !showAll && (
          <Button
            variant="quiet"
            size="sm"
            className="mt-2 self-start"
            onClick={() => setShowAll(true)}
          >
            Show all {doctor.sessions.length} sessions
          </Button>
        )}
      </div>
      {readingReviews && (
        <DoctorReviewsModal doctor={doctor} onClose={() => setReadingReviews(false)} />
      )}
    </Card>
  );
}

const noFilters = { search: '', specialty: '', branchId: '', date: '' };

export function DoctorsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Cancellation emails link here with the doctor already searched for.
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ ...noFilters, search: params.get('search') ?? '' });
  const [booking, setBooking] = useState<{ doctor: DoctorResult; session: OpenSession } | null>(
    null,
  );
  const deferred = useDeferredValue(filters);

  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });
  const specialties = useQuery({
    queryKey: ['specialties'],
    queryFn: ({ signal }) => apiGet<string[]>('/doctors/specialties', signal),
  });
  const doctors = useQuery({
    queryKey: ['doctors', deferred],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams(Object.entries(deferred).filter(([, value]) => value));
      return apiGet<DoctorResult[]>(`/doctors?${params}`, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });
  const change = (key: keyof typeof filters) => (event: { target: { value: string } }) =>
    setFilters({ ...filters, [key]: event.target.value });

  return (
    <>
      <PageHeader title="Find a doctor" eyebrow="Sessions in the next 7 days" />
      <Card className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Doctor or specialty"
          type="search"
          value={filters.search}
          onChange={change('search')}
        />
        <Select label="Specialty" value={filters.specialty} onChange={change('specialty')}>
          <option value="">All specialties</option>
          {specialties.data?.map((specialty) => (
            <option key={specialty}>{specialty}</option>
          ))}
        </Select>
        <Select label="Branch" value={filters.branchId} onChange={change('branchId')}>
          <option value="">All branches</option>
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
        <Input
          label="Date"
          type="date"
          min={dhakaDay()}
          value={filters.date}
          onChange={change('date')}
        />
      </Card>
      <QueryView query={doctors}>
        {(list) =>
          list.length === 0 ? (
            <Card>
              <Empty title="No doctors match your search">
                <Button variant="quiet" onClick={() => setFilters(noFilters)}>
                  Clear the filters
                </Button>
              </Empty>
            </Card>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.map((doctor) => (
                <li key={doctor.id}>
                  <DoctorCard
                    doctor={doctor}
                    filtered={Boolean(filters.branchId || filters.date)}
                    canBook={!user || user.role === 'PATIENT'}
                    onBook={(session) =>
                      user
                        ? setBooking({ doctor, session })
                        : navigate('/login', {
                            state: {
                              from: `/doctors?${new URLSearchParams({ search: doctor.name })}`,
                            },
                          })
                    }
                  />
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {booking && <BookModal {...booking} onClose={() => setBooking(null)} />}
    </>
  );
}
