import { Badge } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import type { InvoiceSummary } from '../../lib/types';

export function InvoiceBadge({ invoice }: { invoice: InvoiceSummary }) {
  if (invoice.refundDuePaisa > 0) {
    return <Badge tone="error">Refund {formatMoney(invoice.refundDuePaisa)}</Badge>;
  }
  if (invoice.status === 'VOID') return <Badge>Closed</Badge>;
  if (invoice.duePaisa === 0) return <Badge tone="success">Paid</Badge>;
  return <Badge tone="warning">Due {formatMoney(invoice.duePaisa)}</Badge>;
}
