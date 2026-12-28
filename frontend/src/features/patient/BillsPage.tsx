import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Card, Empty, PageHeader, QueryView, StatTile } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatFullDate, formatMoney } from '../../lib/format';
import type { InvoiceSummary } from '../../lib/types';
import { InvoiceBadge } from '../billing/InvoiceBadge';
import { InvoiceModal } from '../billing/InvoiceModal';

export function BillsPage() {
  const [selected, setSelected] = useState<InvoiceSummary | null>(null);
  const bills = useQuery({
    queryKey: ['my-bills'],
    queryFn: ({ signal }) => apiGet<InvoiceSummary[]>('/billing/invoices/mine', signal),
  });
  return (
    <>
      <PageHeader title="My bills" eyebrow="Pay at the reception desk of the branch" />
      <QueryView query={bills}>
        {(list) => {
          const due = list.reduce((sum, { duePaisa }) => sum + duePaisa, 0);
          const refund = list.reduce((sum, { refundDuePaisa }) => sum + refundDuePaisa, 0);
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-2">
                <StatTile label="To pay" value={formatMoney(due)} />
                {refund > 0 && <StatTile label="We owe you" value={formatMoney(refund)} />}
              </div>
              <Card>
                {list.length === 0 ? (
                  <Empty title="No bills yet" />
                ) : (
                  <ul className="divide-outline-variant/40 divide-y">
                    {list.map((invoice) => (
                      <li
                        key={invoice.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div>
                          <p className="font-mono font-semibold">{invoice.number}</p>
                          <p className="text-on-surface-variant text-xs">
                            {invoice.branch.name}, {formatFullDate(invoice.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold tabular-nums">
                            {formatMoney(invoice.totalPaisa)}
                          </span>
                          <InvoiceBadge invoice={invoice} />
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelected(invoice)}
                          >
                            Details
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          );
        }}
      </QueryView>
      {selected && (
        <InvoiceModal id={selected.id} number={selected.number} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
