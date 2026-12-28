import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Pager } from '../../components/Pager';
import {
  Badge,
  Card,
  Empty,
  Input,
  PageHeader,
  QueryView,
  Select,
  Table,
} from '../../components/ui';
import { actionName } from '../../lib/actions';
import { apiGet } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { dhakaDay, formatDateTime } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import { roleNames, type DepartmentLog } from '../../lib/types';

const noFilters = { action: '', person: '', date: '' };

export function LogsPage() {
  const user = useUser();
  const [filters, setFilters] = useState(noFilters);
  const [page, setPage] = useState(1);
  const deferred = useDeferredValue(filters);
  const log = useQuery({
    queryKey: ['logs', deferred, page],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ page: String(page) });
      for (const [key, value] of Object.entries(deferred)) if (value) query.set(key, value);
      return apiGet<DepartmentLog>(`/logs?${query}`, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });
  const change = (key: keyof typeof filters) => (event: { target: { value: string } }) => {
    setFilters({ ...filters, [key]: event.target.value });
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Department log"
        eyebrow={[log.data?.department, user.branch?.name].filter(Boolean).join(' · ')}
      />
      <Card className="mb-5 grid gap-4 sm:grid-cols-3">
        <Select label="What happened" value={filters.action} onChange={change('action')}>
          <option value="">Everything</option>
          {log.data?.actions.map((action) => (
            <option key={action} value={action}>
              {actionName(action)}
            </option>
          ))}
        </Select>
        <Input
          label="Staff member"
          type="search"
          value={filters.person}
          onChange={change('person')}
        />
        <Input
          label="Date"
          type="date"
          max={dhakaDay()}
          value={filters.date}
          onChange={change('date')}
        />
      </Card>
      <Card>
        <QueryView query={log}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty title="Nothing recorded">
                {Object.values(filters).some(Boolean)
                  ? 'Try fewer filters.'
                  : 'Work done in this department appears here.'}
              </Empty>
            ) : (
              <>
                <Table head={['When', 'What happened', 'Record', 'Who', 'Reason']}>
                  {data.items.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className="font-semibold">{actionName(entry.action)}</td>
                      <td>{entry.record ?? '-'}</td>
                      <td>
                        <p>{entry.actor?.name ?? 'System'}</p>
                        {entry.actor && entry.actor.role !== 'PATIENT' && (
                          <Badge>{roleNames[entry.actor.role]}</Badge>
                        )}
                      </td>
                      <td className="text-on-surface-variant">{entry.reason ?? '-'}</td>
                    </tr>
                  ))}
                </Table>
                <Pager data={data} onChange={setPage} />
              </>
            )
          }
        </QueryView>
      </Card>
    </>
  );
}
