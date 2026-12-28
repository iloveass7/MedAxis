import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Rating } from '../../components/Rating';
import {
  Card,
  CardTitle,
  Empty,
  PageHeader,
  QueryView,
  Select,
  StatTile,
  Table,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { dhakaDay, formatMoney } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { Branch, Dashboard } from '../../lib/types';
import { ColumnChart } from './ColumnChart';

const DAY_MS = 24 * 60 * 60 * 1000;
const periods = { 7: 'Last 7 days', 14: 'Last 14 days', 30: 'Last 30 days', 90: 'Last 90 days' };
const shortDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

const percent = (part: number, whole: number) =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`;

const hours = (value: number | null) =>
  value === null ? '-' : value < 1 ? 'Under 1 hr' : `${value} hr`;

function Figures({ data }: { data: Dashboard }) {
  const { now, patients, lab, days } = data;
  const visits = days.reduce((sum, day) => sum + day.completed, 0);
  const collected = days.reduce((sum, day) => sum + day.collectedPaisa, 0);
  const label = (day: string) => shortDay.format(new Date(day));

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="now-title">
        <h2 id="now-title" className="mb-3 font-semibold">
          Right now
        </h2>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile label="Patients waiting" value={now.waiting} />
          <StatTile label="Booked, not arrived" value={now.expected} />
          <StatTile label="Sessions running" value={now.sessions} />
          <StatTile label="Lab tests in progress" value={lab.pending} />
        </div>
      </section>
      <section aria-labelledby="period-title">
        <h2 id="period-title" className="mb-3 font-semibold">
          In this period
        </h2>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile label="Visits completed" value={visits.toLocaleString('en')} />
          <StatTile label="Money collected, after refunds" value={formatMoney(collected)} />
          <StatTile
            label="Patients seen before"
            value={percent(patients.returning, patients.seen)}
          />
          <StatTile label="Usual time to a lab report" value={hours(lab.medianHours)} />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <ColumnChart
          title="Visits completed"
          unit="Visits"
          columns={days.map((day) => ({ label: label(day.day), value: day.completed }))}
          format={(value) => value.toLocaleString('en')}
        />
        <ColumnChart
          title="Money collected"
          unit="Taka, after refunds"
          columns={days.map((day) => ({
            label: label(day.day),
            // A day with more refunds than payments shows as zero. The table below has the total.
            value: Math.max(0, day.collectedPaisa / 100),
          }))}
          format={(value) => formatMoney(value * 100)}
        />
      </div>

      <Card>
        <CardTitle>Branches</CardTitle>
        <Table
          head={['Branch', 'Visits', 'Did not come', 'Average wait', 'Lab reports', 'Collected']}
        >
          {data.branches.map((branch) => (
            <tr key={branch.id} className="tabular-nums">
              <td className="font-semibold">{branch.name}</td>
              <td>{branch.completed}</td>
              <td>{percent(branch.noShows, branch.completed + branch.noShows)}</td>
              <td>
                {branch.averageWaitMinutes === null ? '-' : `${branch.averageWaitMinutes} min`}
              </td>
              <td>{branch.reports}</td>
              <td>{formatMoney(branch.collectedPaisa)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <CardTitle aside="Ratings are from visits in this period">Doctors</CardTitle>
        {data.doctors.length === 0 ? (
          <Empty title="No sessions in this period" />
        ) : (
          <Table head={['Doctor', 'Patients seen', 'Sessions', 'Cancelled', 'Delayed', 'Rating']}>
            {data.doctors.map((doctor) => (
              <tr key={doctor.id} className="tabular-nums">
                <td>
                  <p className="font-semibold">{doctor.name}</p>
                  <p className="text-on-surface-variant text-xs">{doctor.specialty}</p>
                </td>
                <td>{doctor.completed}</td>
                <td>{doctor.sessions}</td>
                <td>{doctor.cancelled}</td>
                <td>{doctor.delays}</td>
                <td>
                  {doctor.rating === null ? (
                    <span className="text-on-surface-variant">No reviews</span>
                  ) : (
                    <Rating average={doctor.rating} count={doctor.reviews} />
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <p className="text-on-surface-variant text-xs">
        {patients.registered} new patients registered across all branches in this period. The
        average wait runs from check-in, or the session start if later, until the patient is called.
      </p>
    </div>
  );
}

export function DashboardPage() {
  const [days, setDays] = useState(14);
  const [branchId, setBranchId] = useState('');
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });
  const dashboard = useQuery({
    queryKey: ['dashboard', days, branchId],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        from: dhakaDay(new Date(Date.now() - (days - 1) * DAY_MS)),
        to: dhakaDay(),
        ...(branchId && { branchId }),
      });
      return apiGet<Dashboard>(`/dashboard?${query}`, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });

  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="mb-5 grid max-w-xl gap-4 sm:grid-cols-2">
        <Select
          label="Period"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
        >
          {Object.entries(periods).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          label="Branch"
          value={branchId}
          onChange={(event) => setBranchId(event.target.value)}
        >
          <option value="">All branches</option>
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
      </div>
      <div className={dashboard.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
        <QueryView query={dashboard}>{(data) => <Figures data={data} />}</QueryView>
      </div>
    </>
  );
}
