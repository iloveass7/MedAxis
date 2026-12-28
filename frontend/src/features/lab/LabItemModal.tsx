import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LabBadge, labStageNames } from '../../components/status';
import { Button, ErrorNote, Input, Modal, QueryView, TextArea } from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { ageFrom, formatDateTime, sentenceCase } from '../../lib/format';
import type { LabItemDetail, LabStage, Role } from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { normalRange, ResultTable } from './ResultTable';

interface Step {
  path: string;
  label: string;
  role: Role;
  /** Asks for a reason first. */
  reason?: string;
}

const steps: Partial<Record<LabStage, Step[]>> = {
  ORDERED: [{ path: 'collect', label: 'Sample collected', role: 'LAB_TECHNICIAN' }],
  SAMPLE_COLLECTED: [
    { path: 'start', label: 'Start processing', role: 'LAB_TECHNICIAN' },
    {
      path: 'reject-sample',
      label: 'Reject sample',
      role: 'LAB_TECHNICIAN',
      reason: 'What is wrong with the sample?',
    },
  ],
  PROCESSING: [
    {
      path: 'reject-sample',
      label: 'Reject sample',
      role: 'LAB_TECHNICIAN',
      reason: 'What is wrong with the sample?',
    },
  ],
  RESULT_ENTERED: [
    { path: 'approve', label: 'Approve and release', role: 'PATHOLOGIST' },
    {
      path: 'return',
      label: 'Return to the lab',
      role: 'PATHOLOGIST',
      reason: 'What should the technician check?',
    },
  ],
  APPROVED: [
    {
      path: 'correct',
      label: 'Correct this report',
      role: 'PATHOLOGIST',
      reason: 'Why is it corrected? The patient will see this.',
    },
  ],
  DELIVERED: [
    {
      path: 'correct',
      label: 'Correct this report',
      role: 'PATHOLOGIST',
      reason: 'Why is it corrected? The patient will see this.',
    },
  ],
};

function LabItem({ item, onClose }: { item: LabItemDetail; onClose: () => void }) {
  const { role } = useUser();
  const [asking, setAsking] = useState<Step | null>(null);
  // Fixed when opened. If someone else changes the test, saving fails instead of overwriting.
  const [version] = useState(item.version);
  const run = useAction(
    ({ path, body }: { path: string; body?: object }) =>
      apiPost(`/lab/items/${item.id}/${path}`, { version, ...body }),
    { success: 'Test updated', onSuccess: onClose, quiet: true },
  );
  const [latest] = item.results;
  const available = (steps[item.stage] ?? []).filter((step) => step.role === role);
  const isEntering = item.stage === 'PROCESSING' && role === 'LAB_TECHNICIAN';
  const returned = item.events[0]?.reason;

  return (
    <div className="flex flex-col gap-5">
      {run.error && <ErrorNote error={run.error} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <LabBadge stage={item.stage} />
        <span className="font-mono text-xs">{item.barcode ?? 'No sample yet'}</span>
        <span className="text-on-surface-variant text-xs">
          {item.patient.patientCode} · {ageFrom(item.patient.dateOfBirth)} years
          {item.patient.gender && ` · ${sentenceCase(item.patient.gender)}`}
        </span>
      </div>

      {returned && item.stage !== 'APPROVED' && item.stage !== 'DELIVERED' && (
        <p className="bg-warning-container text-on-warning-container rounded-md px-4 py-3">
          {returned}
        </p>
      )}
      {latest && !isEntering && <ResultTable rows={latest.rows} />}
      {latest && !isEntering && (
        <p className="text-on-surface-variant text-xs">
          Version {latest.version}, entered by {latest.enteredBy}
          {latest.approvedBy && `, approved by ${latest.approvedBy}`}
        </p>
      )}

      {isEntering && !asking && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const values = Object.fromEntries(
              item.fields.map(({ key }) => [key, Number(form.get(key))]),
            );
            run.mutate({ path: 'result', body: { values } });
          }}
        >
          {item.fields.map((field) => (
            <Input
              key={field.key}
              label={`${field.label} (${field.unit})`}
              name={field.key}
              type="number"
              step="any"
              min={0}
              hint={`Normal range: ${normalRange(field)}`}
              required
            />
          ))}
          <Button type="submit" busy={run.isPending}>
            Save result for approval
          </Button>
        </form>
      )}

      {asking ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const reason = new FormData(event.currentTarget).get('reason');
            run.mutate({ path: asking.path, body: { reason } });
          }}
        >
          <TextArea label={asking.reason!} name="reason" minLength={3} required autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAsking(null)}>
              Go back
            </Button>
            <Button type="submit" busy={run.isPending}>
              {asking.label}
            </Button>
          </div>
        </form>
      ) : (
        available.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {available.map((step) => (
              <Button
                key={step.path}
                variant={step.reason ? 'secondary' : 'success'}
                disabled={run.isPending}
                onClick={() => (step.reason ? setAsking(step) : run.mutate({ path: step.path }))}
              >
                {step.label}
              </Button>
            ))}
          </div>
        )
      )}

      <details>
        <summary className="cursor-pointer font-semibold">History</summary>
        <ol className="mt-3 flex flex-col gap-2.5">
          {item.events.map((event) => (
            <li key={`${event.createdAt}${event.toStage}`} className="text-xs">
              <span className="font-semibold">{labStageNames[event.toStage]}</span> by {event.actor}
              , {formatDateTime(event.createdAt)}
              {event.reason && <p className="text-on-surface-variant">{event.reason}</p>}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

export function LabItemModal({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  const item = useQuery({
    queryKey: ['lab-item', id],
    queryFn: ({ signal }) => apiGet<LabItemDetail>(`/lab/items/${id}`, signal),
    gcTime: 0,
  });
  return (
    <Modal title={title} onClose={onClose}>
      <QueryView query={item}>{(data) => <LabItem item={data} onClose={onClose} />}</QueryView>
    </Modal>
  );
}
