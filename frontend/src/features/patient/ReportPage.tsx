import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useParams } from 'react-router';
import { Brand } from '../../components/Brand';
import { Button, Card, PageHeader, QueryView } from '../../components/ui';
import { apiPost } from '../../lib/api';
import { ageFrom, formatDateTime, sentenceCase } from '../../lib/format';
import { REPORT_KEY } from '../../lib/refresh';
import type { Report } from '../../lib/types';
import { ResultTable } from '../lab/ResultTable';

export function ReportPage() {
  const { id } = useParams();
  const report = useQuery({
    queryKey: [REPORT_KEY, id],
    queryFn: () => apiPost<Report>(`/lab/reports/${id}/open`),
    // Each load is recorded as a view, so it loads once per visit and is not kept.
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Lab report">
          {report.data && (
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" />
              Print
            </Button>
          )}
        </PageHeader>
      </div>
      <QueryView query={report}>
        {(data) => (
          <Card className="max-w-3xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <Brand detail={data.branch} />
              <p className="text-on-surface-variant text-right text-xs">
                Approved {formatDateTime(data.approvedAt)}
                <br />
                Version {data.version}
              </p>
            </div>
            <h2 className="font-display mt-6 text-xl font-semibold">{data.test}</h2>
            <p className="text-on-surface-variant mt-1">
              {data.patient.name}, {ageFrom(data.patient.dateOfBirth)} years
              {data.patient.gender && `, ${sentenceCase(data.patient.gender)}`} ·{' '}
              <span className="font-mono text-xs">{data.patient.patientCode}</span>
            </p>
            {data.correctionReason && (
              <p className="bg-warning-container text-on-warning-container mt-4 rounded-md px-4 py-3">
                This replaces an earlier report. Reason: {data.correctionReason}
              </p>
            )}
            <div className="mt-5">
              <ResultTable rows={data.rows} />
            </div>
            <p className="border-outline-variant/50 mt-6 border-t pt-4 text-xs">
              Approved by {data.approvedBy}. Ordered {formatDateTime(data.orderedAt)}. Ask your
              doctor what these results mean for you.
            </p>
          </Card>
        )}
      </QueryView>
    </>
  );
}
