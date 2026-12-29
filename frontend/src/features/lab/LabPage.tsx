import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LabBadge, labStageNames } from '../../components/status';
import { Button, Card, CardTitle, Empty, PageHeader, QueryView, Table } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { ageFrom, formatDateTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { LabStage, LabWorkItem } from '../../lib/types';
import { LogsLink } from '../logs/LogsLink';
import { LabItemModal } from './LabItemModal';

const stages = Object.keys(labStageNames) as LabStage[];

export function LabPage() {
  const user = useUser();
  // Approvers start with what waits for them.
  const [stage, setStage] = useState<LabStage | null>(
    user.role === 'PATHOLOGIST' ? 'RESULT_ENTERED' : null,
  );
  const [selected, setSelected] = useState<LabWorkItem | null>(null);
  const work = useQuery({
    queryKey: ['lab-items', stage],
    queryFn: ({ signal }) =>
      apiGet<{ counts: Record<LabStage, number>; items: LabWorkItem[] }>(
        `/lab/items${stage ? `?stage=${stage}` : ''}`,
        signal,
      ),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });

  return (
    <>
      <PageHeader title="Laboratory" eyebrow={user.branch?.name}>
        <LogsLink />
      </PageHeader>
      <QueryView query={work}>
        {({ counts, items }) => (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {stages.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={stage === name}
                  onClick={() => setStage(stage === name ? null : name)}
                  className="border-outline-variant/40 bg-surface-lowest/90 shadow-card aria-pressed:border-primary aria-pressed:ring-primary cursor-pointer rounded-xl border p-4 text-left aria-pressed:ring-1"
                >
                  <span className="text-on-surface-variant block text-xs font-semibold">
                    {labStageNames[name]}
                  </span>
                  <span className="font-display text-2xl font-semibold tabular-nums">
                    {counts[name]}
                  </span>
                </button>
              ))}
            </div>
            <Card>
              <CardTitle
                aside={
                  stage === 'APPROVED' || stage === 'DELIVERED' ? 'Newest first' : 'Oldest first'
                }
              >
                {stage ? labStageNames[stage] : 'Tests in progress'}
              </CardTitle>
              {items.length === 0 ? (
                <Empty title="No tests here" />
              ) : (
                <Table head={['Sample', 'Test', 'Patient', 'Ordered', 'Stage', 'Actions']}>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="font-mono text-xs">{item.barcode ?? '-'}</td>
                      <td className="font-semibold">{item.test}</td>
                      <td className="text-xs">
                        {item.patient.patientCode}
                        <span className="text-on-surface-variant">
                          {' '}
                          · {ageFrom(item.patient.dateOfBirth)} years
                        </span>
                      </td>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDateTime(item.orderedAt)}
                      </td>
                      <td>
                        <LabBadge stage={item.stage} />
                      </td>
                      <td>
                        <Button size="sm" variant="secondary" onClick={() => setSelected(item)}>
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </>
        )}
      </QueryView>
      {selected && (
        <LabItemModal id={selected.id} title={selected.test} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
