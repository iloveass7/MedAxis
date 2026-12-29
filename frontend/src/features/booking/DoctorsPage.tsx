import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DoctorAvatar } from '../../components/DoctorAvatar';
import { Rating } from '../../components/Rating';
import {
  Button,
  buttonClass,
  Card,
  Empty,
  Input,
  PageHeader,
  QueryView,
  Select,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { dhakaDay, formatMoney } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { Branch, DoctorResult, OpenSession } from '../../lib/types';
import { SessionRow, useBooking } from './SessionBooking';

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
  const matching = doctor.sessions.filter((session) => session.matches);
  const onlyAlternatives = filtered && matching.length === 0 && doctor.sessions.length > 0;
  const list = showAll || onlyAlternatives ? doctor.sessions : matching;
  const visible = showAll ? list : list.slice(0, 2);

  return (
    <Card className="flex h-full flex-col">
      <div className="flex items-start gap-3">
        <DoctorAvatar doctor={doctor} closeUp className="size-14 rounded-lg text-lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">
            <Link to={`/doctors/${doctor.id}`} className="rounded-sm hover:underline">
              {doctor.name}
            </Link>
          </h2>
          <p className="text-xs font-semibold text-teal-700">{doctor.specialty}</p>
          <p className="text-on-surface-variant mt-0.5 font-mono text-xs">{doctor.bmdcNumber}</p>
          {doctor.rating && (
            <p className="mt-1">
              <Rating {...doctor.rating} />
            </p>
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
      <Link
        to={`/doctors/${doctor.id}`}
        aria-label={`View the profile of ${doctor.name}`}
        className={buttonClass('secondary', 'sm') + ' mt-4 w-full'}
      >
        View profile
      </Link>
    </Card>
  );
}

const noFilters = { search: '', specialty: '', branchId: '', date: '' };

export function DoctorsPage() {
  const { canBook, book, form } = useBooking();
  // Cancellation emails link here with the doctor already searched for.
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ ...noFilters, search: params.get('search') ?? '' });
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
                    canBook={canBook}
                    onBook={(session) => book(doctor, session)}
                  />
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {form}
    </>
  );
}
