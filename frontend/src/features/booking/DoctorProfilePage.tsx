import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { DoctorAvatar } from '../../components/DoctorAvatar';
import { Rating } from '../../components/Rating';
import { buttonClass, Card, CardTitle, Empty, PageHeader, QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatFullDate, formatMoney } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { DoctorResult, Review } from '../../lib/types';
import { SessionRow, useBooking } from './SessionBooking';

function Details({ doctor }: { doctor: DoctorResult }) {
  const branches = [...new Set(doctor.sessions.map(({ branch }) => branch.name))];
  const lines: [string, string][] = [
    ['Specialty', doctor.specialty],
    ['BMDC number', doctor.bmdcNumber],
    ['Consultation fee', `${formatMoney(doctor.feePaisa)}, paid at the counter`],
    ['Sits at', branches.join(', ') || 'No sessions in the next 7 days'],
  ];
  return (
    <Card>
      <CardTitle aside={doctor.rating && <Rating {...doctor.rating} />}>About</CardTitle>
      <div className="flex flex-col gap-4 sm:flex-row">
        <DoctorAvatar doctor={doctor} className="h-44 w-full rounded-lg text-4xl sm:w-52" />
        <p className="leading-relaxed whitespace-pre-line">
          {doctor.about || 'This doctor has not written a description yet.'}
        </p>
      </div>
      <dl className="border-outline-variant/50 mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt className="text-on-surface-variant text-xs font-semibold">{label}</dt>
            <dd className="mt-0.5 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Reviews({ doctorId }: { doctorId: string }) {
  const reviews = useQuery({
    queryKey: ['reviews', doctorId],
    queryFn: ({ signal }) => apiGet<Review[]>(`/doctors/${doctorId}/reviews`, signal),
  });
  return (
    <Card>
      <CardTitle aside="Latest 20, from completed visits">Patient reviews</CardTitle>
      <QueryView query={reviews}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No reviews yet" />
          ) : (
            <ul className="divide-outline-variant/40 divide-y">
              {list.map((review) => (
                <li key={review.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs">
                    <span className="font-semibold">{review.rating} of 5</span>
                    <span className="text-on-surface-variant">
                      {' '}
                      · Patient, {formatFullDate(review.createdAt)}
                    </span>
                  </p>
                  {review.comment && <p className="mt-1">{review.comment}</p>}
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </Card>
  );
}

const allDoctors = (
  <Link to="/doctors" className={buttonClass('secondary')}>
    <ArrowLeft className="size-4" aria-hidden="true" />
    All doctors
  </Link>
);

export function DoctorProfilePage() {
  const { id = '' } = useParams();
  const { canBook, book, form } = useBooking();
  const doctor = useQuery({
    queryKey: ['doctors', 'profile', id],
    queryFn: async ({ signal }) => {
      const found = await apiGet<DoctorResult[]>(
        `/doctors?${new URLSearchParams({ doctorId: id })}`,
        signal,
      );
      return found.find((result) => result.id === id) ?? null;
    },
    refetchInterval: LIVE_BACKUP_MS,
  });
  return (
    <QueryView query={doctor}>
      {(data) =>
        data === null ? (
          <>
            <PageHeader title="Doctor not found">{allDoctors}</PageHeader>
            <Card>
              <Empty title="This doctor is not available">The link may be old.</Empty>
            </Card>
          </>
        ) : (
          <>
            <PageHeader title={data.name} eyebrow={data.specialty}>
              {allDoctors}
            </PageHeader>
            <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr] lg:grid-rows-[auto_1fr]">
              <Details doctor={data} />
              <Card className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <CardTitle aside="Next 7 days">Sessions</CardTitle>
                {data.sessions.length === 0 ? (
                  <Empty title="No sessions to book" />
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.sessions.map((session) => (
                      <SessionRow
                        key={session.id}
                        session={session}
                        canBook={canBook}
                        onBook={() => book(data, session)}
                      />
                    ))}
                  </ul>
                )}
              </Card>
              <Reviews doctorId={data.id} />
            </div>
            {form}
          </>
        )
      }
    </QueryView>
  );
}
