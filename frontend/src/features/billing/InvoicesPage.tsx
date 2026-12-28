import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Pager } from '../../components/Pager';
import {
  Button,
  Card,
  Empty,
  Input,
  PageHeader,
  QueryView,
  Select,
  Table,
} from '../../components/ui';
import { apiGet } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { formatDateTime, formatMoney } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { InvoiceSummary, Page } from '../../lib/types';
import { LogsLink } from '../logs/LogsLink';
import { InvoiceBadge } from './InvoiceBadge';
import { InvoiceModal } from './InvoiceModal';

export function InvoicesPage() {
  const user = useUser();
  const [params] = useSearchParams();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<InvoiceSummary | null>(null);
  const term = useDeferredValue(search.trim());

  const invoices = useQuery({
    queryKey: ['invoices', filter, term, page],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ filter, search: term, page: String(page) });
      return apiGet<Page<InvoiceSummary>>(`/billing/invoices?${query}`, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });

  return (
    <>
      <PageHeader title="Invoices" eyebrow={user.branch?.name ?? 'All branches'}>
        {user.role !== 'ADMIN' && <LogsLink />}
      </PageHeader>
      <Card>
        <div className="mb-4 grid gap-4 sm:grid-cols-[1fr_14rem]">
          <Input
            label="Search"
            type="search"
            placeholder="Invoice number, patient name, code or phone"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Show"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All invoices</option>
            <option value="due">With money due</option>
            <option value="refund">With a refund to make</option>
          </Select>
        </div>
        <QueryView query={invoices}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty title="No invoices here" />
            ) : (
              <>
                <Table head={['Invoice', 'Patient', 'Total', 'Paid', 'Status', 'Actions']}>
                  {data.items.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <p className="font-mono font-semibold">{invoice.number}</p>
                        <p className="text-on-surface-variant text-xs whitespace-nowrap">
                          {formatDateTime(invoice.createdAt)}
                        </p>
                      </td>
                      <td>
                        <p className="font-semibold">{invoice.patient.name}</p>
                        <p className="text-on-surface-variant text-xs">
                          {invoice.patient.patientCode}
                          {!user.branch && ` · ${invoice.branch.name}`}
                        </p>
                      </td>
                      <td className="tabular-nums">{formatMoney(invoice.totalPaisa)}</td>
                      <td className="tabular-nums">{formatMoney(invoice.paidPaisa)}</td>
                      <td>
                        <InvoiceBadge invoice={invoice} />
                      </td>
                      <td>
                        <Button size="sm" variant="secondary" onClick={() => setSelected(invoice)}>
                          Open
                        </Button>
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
        <InvoiceModal id={selected.id} number={selected.number} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
