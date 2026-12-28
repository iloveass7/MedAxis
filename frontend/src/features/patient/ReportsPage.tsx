import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { labStageNames } from '../../components/status';
import { Badge, buttonClass, Card, Empty, PageHeader, QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatFullDate } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { LabStage, MyReport } from '../../lib/types';

const progress = Object.keys(labStageNames).slice(0, 5) as LabStage[];

/** Shows how far a test has come, in words and as a bar. */
function Progress({ stage }: { stage: LabStage }) {
  const step = stage === 'DELIVERED' ? progress.length : progress.indexOf(stage) + 1;
  return (
    <div className="mt-2 w-full max-w-xs">
      <div className="flex gap-1" aria-hidden="true">
        {progress.map((name, index) => (
          <span
            key={name}
            className={`h-1.5 flex-1 rounded-full ${index < step ? 'bg-primary' : 'bg-outline-variant/60'}`}
          />
        ))}
      </div>
      <p className="text-on-surface-variant mt-1.5 text-xs">
        Step {step} of {progress.length}: {labStageNames[stage]}
      </p>
    </div>
  );
}

export function ReportsPage() {
  const reports = useQuery({
    queryKey: ['reports'],
    queryFn: ({ signal }) => apiGet<MyReport[]>('/lab/reports', signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  return (
    <>
      <PageHeader title="My reports" eyebrow="From every branch" />
      <Card>
        <QueryView query={reports}>
          {(list) =>
            list.length === 0 ? (
              <Empty title="No tests yet">Reports appear here after a lab test.</Empty>
            ) : (
              <ul className="divide-outline-variant/40 divide-y">
                {list.map((report) => (
                  <li
                    key={report.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-semibold">
                        {report.test}
                        {report.isNew && <Badge tone="info">New</Badge>}
                      </p>
                      <p className="text-on-surface-variant text-xs">
                        {report.branch}, {formatFullDate(report.orderedAt)}
                      </p>
                      {!report.isReady && <Progress stage={report.stage} />}
                    </div>
                    {report.isReady && (
                      <Link
                        to={`/reports/${report.id}`}
                        className={buttonClass(report.isNew ? 'primary' : 'secondary')}
                      >
                        Open report
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )
          }
        </QueryView>
      </Card>
    </>
  );
}
