import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  PageHeader,
  QueryView,
  Select,
  Table,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatDateTime, sentenceCase } from '../../lib/format';
import { roleNames, type AuditEntry, type Branch, type Page } from '../../lib/types';

function AuditModal({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  return (
    <Modal title={sentenceCase(entry.action)} onClose={onClose}>
      <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-3">
        <dt className="font-semibold">Who</dt>
        <dd>{entry.actor ? `${entry.actor.name} (${roleNames[entry.actor.role]})` : 'System'}</dd>
        <dt className="font-semibold">When</dt>
        <dd>{formatDateTime(entry.createdAt)}</dd>
        <dt className="font-semibold">Why</dt>
        <dd>{entry.reason ?? 'No reason was asked for'}</dd>
        <dt className="font-semibold">Record</dt>
        <dd className="font-mono text-xs break-all">
          {entry.entity} {entry.entityId}
        </dd>
        {(['before', 'after'] as const).map(
          (key) =>
            entry[key] != null && (
              <div key={key} className="col-span-2">
                <dt className="mb-1 font-semibold">{sentenceCase(key)}</dt>
                <dd>
                  <pre className="bg-surface-low overflow-x-auto rounded-md p-3 font-mono text-xs">
                    {JSON.stringify(entry[key], null, 2)}
                  </pre>
                </dd>
              </div>
            ),
        )}
      </dl>
    </Modal>
  );
}

export function AuditPage() {
  const [filters, setFilters] = useState({ search: '', branchId: '', role: '' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const deferred = useDeferredValue(filters);

  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });
  const logs = useQuery({
    queryKey: ['audit', deferred, page],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(page) });
      for (const [key, value] of Object.entries(deferred)) if (value) params.set(key, value);
      return apiGet<Page<AuditEntry>>(`/audit-logs?${params}`, signal);
    },
    placeholderData: keepPreviousData,
  });
  const change = (key: keyof typeof filters) => (event: { target: { value: string } }) => {
    setFilters({ ...filters, [key]: event.target.value });
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Audit log" eyebrow="Who changed what, when and why" />
      <Card className="mb-5 grid gap-4 sm:grid-cols-3">
        <Input
          label="Search"
          type="search"
          placeholder="Action, person or reason"
          value={filters.search}
          onChange={change('search')}
        />
        <Select label="Branch" value={filters.branchId} onChange={change('branchId')}>
          <option value="">All branches</option>
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
        <Select label="Role" value={filters.role} onChange={change('role')}>
          <option value="">All roles</option>
          {Object.entries(roleNames).map(([role, name]) => (
            <option key={role} value={role}>
              {name}
            </option>
          ))}
        </Select>
      </Card>
      <Card>
        <QueryView query={logs}>
          {({ items, total, pageSize }) =>
            items.length === 0 ? (
              <Empty title="No matching entries" />
            ) : (
              <>
                <Table head={['When', 'Who', 'What', 'Why', 'Branch', 'Details']}>
                  {items.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td>
                        <p className="font-semibold">{entry.actor?.name ?? 'System'}</p>
                        {entry.actor && <Badge>{roleNames[entry.actor.role]}</Badge>}
                      </td>
                      <td>{sentenceCase(entry.action)}</td>
                      <td className="text-on-surface-variant">{entry.reason ?? '-'}</td>
                      <td>{entry.branch ?? '-'}</td>
                      <td>
                        <Button size="sm" variant="quiet" onClick={() => setSelected(entry)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </Table>
                <div className="mt-4 flex items-center justify-between">
                  <p className="text-on-surface-variant text-xs">
                    {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page === 1}
                      onClick={() => setPage(page - 1)}
                    >
                      Newer
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page * pageSize >= total}
                      onClick={() => setPage(page + 1)}
                    >
                      Older
                    </Button>
                  </div>
                </div>
              </>
            )
          }
        </QueryView>
      </Card>
      {selected && <AuditModal entry={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
