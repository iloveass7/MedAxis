import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Card,
  CardTitle,
  Empty,
  Input,
  PageHeader,
  QueryView,
  Select,
  StatTile,
  Table,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { dhakaDay, formatFullDate, formatMoney } from '../../lib/format';
import type { Branch, FinanceReport } from '../../lib/types';
import { toCsv } from './csv';

const DAY_MS = 24 * 60 * 60 * 1000;

function download({ days }: FinanceReport, from: string, to: string) {
  const csv = toCsv([
    ['Date', 'Branch', 'Payments', 'Collected (BDT)', 'Refunded (BDT)', 'Net (BDT)'],
    ...days.map((row) => [
      row.day,
      row.branch,
      row.payments,
      row.collectedPaisa / 100,
      row.refundedPaisa / 100,
      (row.collectedPaisa - row.refundedPaisa) / 100,
    ]),
  ]);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `medaxis-collection-${from}-to-${to}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function FinanceReportPage() {
  const user = useUser();
  const [range, setRange] = useState(() => ({
    from: dhakaDay(new Date(Date.now() - 6 * DAY_MS)),
    to: dhakaDay(),
  }));
  const [branchId, setBranchId] = useState('');
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
    enabled: !user.branch,
  });
  const report = useQuery({
    queryKey: ['finance-report', range, branchId],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ ...range, ...(branchId && { branchId }) });
      return apiGet<FinanceReport>(`/billing/report?${query}`, signal);
    },
    enabled: Boolean(range.from && range.to),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title="Collection report" eyebrow={user.branch?.name ?? 'All branches'}>
        <Button
          variant="secondary"
          disabled={!report.data?.days.length}
          onClick={() => download(report.data!, range.from, range.to)}
        >
          <Download className="size-4" aria-hidden="true" />
          Download CSV
        </Button>
      </PageHeader>
      <Card className="mb-5 grid gap-4 sm:grid-cols-3">
        <Input
          label="From"
          type="date"
          max={range.to}
          value={range.from}
          onChange={(event) => setRange({ ...range, from: event.target.value })}
        />
        <Input
          label="To"
          type="date"
          min={range.from}
          max={dhakaDay()}
          value={range.to}
          onChange={(event) => setRange({ ...range, to: event.target.value })}
        />
        {!user.branch && (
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
        )}
      </Card>
      <QueryView query={report}>
        {(data) => {
          const sum = (key: 'collectedPaisa' | 'refundedPaisa') =>
            data.days.reduce((total, row) => total + row[key], 0);
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile
                  label="Collected in this period"
                  value={formatMoney(sum('collectedPaisa'))}
                />
                <StatTile
                  label="Refunded in this period"
                  value={formatMoney(sum('refundedPaisa'))}
                />
                <StatTile
                  label="Patients still owe, today"
                  value={formatMoney(data.outstandingPaisa)}
                />
                <StatTile
                  label="Refunds to make, today"
                  value={formatMoney(data.refundsDuePaisa)}
                />
              </div>
              <Card>
                <CardTitle>By day and branch</CardTitle>
                {data.days.length === 0 ? (
                  <Empty title="No payments in this period" />
                ) : (
                  <Table head={['Date', 'Branch', 'Payments', 'Collected', 'Refunded', 'Net']}>
                    {data.days.map((row) => (
                      <tr key={`${row.day}${row.branch}`} className="tabular-nums">
                        <td className="font-semibold whitespace-nowrap">
                          {formatFullDate(row.day)}
                        </td>
                        <td>{row.branch}</td>
                        <td>{row.payments}</td>
                        <td>{formatMoney(row.collectedPaisa)}</td>
                        <td>{formatMoney(row.refundedPaisa)}</td>
                        <td className="font-semibold">
                          {formatMoney(row.collectedPaisa - row.refundedPaisa)}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </>
          );
        }}
      </QueryView>
    </>
  );
}
