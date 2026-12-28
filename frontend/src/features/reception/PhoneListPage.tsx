import { useQuery } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import {
  Badge,
  Button,
  buttonClass,
  Card,
  Empty,
  PageHeader,
  QueryView,
} from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { formatDate, formatTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { PatientToPhone } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const news: Record<PatientToPhone['type'], string> = {
  SESSION_CANCELLED: 'cancelled',
  SESSION_DELAYED: 'running late',
  REPORT_READY: 'A lab report is ready to collect',
};

export function PhoneListPage() {
  const list = useQuery({
    queryKey: ['to-phone'],
    queryFn: ({ signal }) => apiGet<PatientToPhone[]>('/notifications/to-phone', signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  const done = useAction((id: string) => apiPost(`/notifications/${id}/phoned`), {
    success: 'Marked as phoned',
  });
  return (
    <>
      <PageHeader
        title="Patients to phone"
        eyebrow="They have no email, or the email could not be delivered"
      />
      <Card>
        <QueryView query={list}>
          {(patients) =>
            patients.length === 0 ? (
              <Empty title="Nobody to phone">
                Patients appear here when a session changes or a report is ready and we cannot email
                them.
              </Empty>
            ) : (
              <ul className="divide-outline-variant/40 divide-y">
                {patients.map(({ id, type, status, doctor, startsAt, patient }) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div>
                      <p className="font-semibold">
                        {patient.name}{' '}
                        <span className="text-on-surface-variant font-mono text-xs">
                          {patient.patientCode}
                        </span>
                      </p>
                      <p className="text-on-surface-variant mt-0.5">
                        {startsAt && (
                          <>
                            {doctor}, {formatDate(startsAt)} {formatTime(startsAt)}:{' '}
                          </>
                        )}
                        <strong className={type === 'REPORT_READY' ? 'text-success' : 'text-error'}>
                          {news[type]}
                        </strong>
                      </p>
                      <div className="mt-1.5">
                        <Badge tone={status === 'FAILED' ? 'error' : 'neutral'}>
                          {status === 'FAILED' ? 'Email failed' : 'No email'}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <a href={`tel:${patient.phone}`} className={buttonClass('secondary')}>
                        <Phone className="size-4" aria-hidden="true" />
                        {patient.phone}
                      </a>
                      <Button disabled={done.isPending} onClick={() => done.mutate(id)}>
                        Phoned
                      </Button>
                    </div>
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
