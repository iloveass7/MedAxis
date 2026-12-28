import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pager } from '../../components/Pager';
import {
  Badge,
  Button,
  Card,
  Empty,
  Modal,
  PageHeader,
  QueryView,
  Select,
  Table,
  type Tone,
} from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { Page, SentEmail } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const statuses: Record<SentEmail['status'], [Tone, string]> = {
  PENDING: ['warning', 'Waiting'],
  SENT: ['success', 'Sent'],
  FAILED: ['error', 'Failed'],
  NO_EMAIL: ['neutral', 'No email'],
};

export function EmailsPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<SentEmail | null>(null);
  const emails = useQuery({
    queryKey: ['emails', status, page],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), ...(status && { status }) });
      return apiGet<Page<SentEmail>>(`/notifications?${params}`, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });
  const retry = useAction((id: string) => apiPost(`/notifications/${id}/retry`), {
    success: 'The email will be sent again',
  });

  return (
    <>
      <PageHeader title="Sent emails" eyebrow="Every message the system has written to patients" />
      <Card>
        <div className="mb-4 max-w-60">
          <Select
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            {Object.entries(statuses).map(([value, [, label]]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <QueryView query={emails}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty title="No emails here" />
            ) : (
              <>
                <Table head={['Created', 'To', 'Subject', 'Status', 'Actions']}>
                  {data.items.map((email) => (
                    <tr key={email.id}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDateTime(email.createdAt)}
                      </td>
                      <td>
                        <p className="font-semibold">{email.patient.name}</p>
                        <p className="text-on-surface-variant text-xs">{email.recipient ?? '-'}</p>
                      </td>
                      <td>{email.subject}</td>
                      <td>
                        <Badge tone={statuses[email.status][0]}>{statuses[email.status][1]}</Badge>
                        {email.lastError && (
                          <p className="text-on-surface-variant mt-1 text-xs">
                            {email.lastError} (tried {email.attempts}{' '}
                            {email.attempts === 1 ? 'time' : 'times'})
                          </p>
                        )}
                      </td>
                      <td>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="quiet" onClick={() => setSelected(email)}>
                            Read
                          </Button>
                          {email.status === 'FAILED' && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={retry.isPending}
                              onClick={() => retry.mutate(email.id)}
                            >
                              Try again
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager data={data} onChange={setPage} />
              </>
            )
          }
        </QueryView>
      </Card>
      {selected && (
        <Modal title={selected.subject} onClose={() => setSelected(null)}>
          <p className="text-on-surface-variant mb-3 text-xs">To {selected.recipient ?? '-'}</p>
          <p className="bg-surface-low rounded-md p-4 leading-relaxed break-words whitespace-pre-line">
            {selected.body}
          </p>
        </Modal>
      )}
    </>
  );
}
