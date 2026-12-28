import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, ErrorNote, Input, Modal, QueryView } from '../../components/ui';
import { apiGet, apiPost, apiPut } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { formatDateTime, formatMoney } from '../../lib/format';
import type { InvoiceDetail } from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { InvoiceBadge } from './InvoiceBadge';

type Form = 'payment' | 'refund' | 'discount';
const toPaisa = (value: FormDataEntryValue | null) => Math.round(Number(value) * 100);

function Line({ label, amount, strong }: { label: string; amount: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 ${strong ? 'font-semibold' : ''}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{amount}</dd>
    </div>
  );
}

function MoneyForm({
  form,
  invoice,
  onDone,
}: {
  form: Form;
  invoice: InvoiceDetail;
  onDone: () => void;
}) {
  // One key per opened form, so pressing twice records the money once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const path = `/billing/invoices/${invoice.id}`;
  const save = useAction(
    (body: { amountPaisa: number; reason: string }) =>
      form === 'discount'
        ? apiPut(`${path}/discount`, { discountPaisa: body.amountPaisa, reason: body.reason })
        : apiPost(`${path}/${form}s`, body, idempotencyKey),
    {
      success: { payment: 'Payment recorded', refund: 'Refund recorded', discount: 'Discount set' }[
        form
      ],
      onSuccess: onDone,
      quiet: true,
    },
  );
  const settings = {
    payment: { label: 'Amount received (৳)', max: invoice.duePaisa, value: invoice.duePaisa },
    refund: {
      label: 'Amount returned (৳)',
      max: invoice.paidPaisa,
      value: invoice.refundDuePaisa || invoice.paidPaisa,
    },
    discount: {
      label: 'Total discount (৳)',
      max: invoice.grossPaisa,
      value: invoice.discountPaisa,
    },
  }[form];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save.mutate({
      amountPaisa: toPaisa(data.get('amount')),
      reason: String(data.get('reason') ?? ''),
    });
  }

  return (
    <form className="bg-surface-low flex flex-col gap-4 rounded-lg p-4" onSubmit={submit}>
      {save.error && <ErrorNote error={save.error} />}
      <Input
        label={settings.label}
        name="amount"
        type="number"
        min={form === 'discount' ? 0 : 0.01}
        step={0.01}
        max={settings.max / 100}
        defaultValue={settings.value / 100}
        hint={
          form === 'discount'
            ? `Above ${formatMoney(invoice.staffDiscountLimitPaisa)} needs a department head`
            : undefined
        }
        required
        autoFocus
      />
      {form !== 'payment' && <Input label="Reason" name="reason" minLength={3} required />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Go back
        </Button>
        <Button
          type="submit"
          variant={form === 'refund' ? 'danger' : 'primary'}
          busy={save.isPending}
        >
          {{ payment: 'Record payment', refund: 'Record refund', discount: 'Set discount' }[form]}
        </Button>
      </div>
    </form>
  );
}

function Invoice({ invoice }: { invoice: InvoiceDetail }) {
  const { role } = useUser();
  const [form, setForm] = useState<Form | null>(null);
  const isStaff = role !== 'PATIENT';
  const canRefund = (role === 'FINANCE' || role === 'ADMIN') && invoice.paidPaisa > 0;
  const isOpen = invoice.status === 'OPEN';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="font-semibold">{invoice.patient.name}</span>{' '}
          <span className="text-on-surface-variant font-mono text-xs">
            {invoice.patient.patientCode}
          </span>
          <br />
          <span className="text-on-surface-variant text-xs">
            {invoice.branch.name}, {formatDateTime(invoice.createdAt)}
          </span>
        </p>
        <InvoiceBadge invoice={invoice} />
      </div>
      <dl>
        {invoice.items.map((item) => (
          <Line key={item.id} label={item.description} amount={formatMoney(item.amountPaisa)} />
        ))}
        {invoice.discountPaisa > 0 && (
          <Line label="Discount" amount={`−${formatMoney(invoice.discountPaisa)}`} />
        )}
        <div className="border-outline-variant/60 mt-1 border-t pt-1">
          {invoice.totalPaisa === 0 && invoice.grossPaisa > invoice.discountPaisa ? (
            <Line label="Cancelled, nothing to pay" amount={formatMoney(0)} strong />
          ) : (
            <Line label="Total" amount={formatMoney(invoice.totalPaisa)} strong />
          )}
        </div>
      </dl>

      {invoice.payments.length > 0 && (
        <section>
          <h3 className="mb-1 font-semibold">Payments</h3>
          <ul className="divide-outline-variant/40 divide-y">
            {invoice.payments.map((payment) => (
              <li key={payment.id} className="flex justify-between gap-4 py-2">
                <div>
                  <p>{payment.type === 'REFUND' ? 'Refund' : 'Payment'}</p>
                  <p className="text-on-surface-variant text-xs">
                    {formatDateTime(payment.createdAt)}
                    {payment.recordedBy && `, ${payment.recordedBy}`}
                    {payment.reason && `. ${payment.reason}`}
                  </p>
                </div>
                <p className={`tabular-nums ${payment.type === 'REFUND' ? 'text-error' : ''}`}>
                  {payment.type === 'REFUND' && '−'}
                  {formatMoney(payment.amountPaisa)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isStaff &&
        isOpen &&
        (form ? (
          <MoneyForm key={form} form={form} invoice={invoice} onDone={() => setForm(null)} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {invoice.duePaisa > 0 && (
              <Button onClick={() => setForm('payment')}>Take payment</Button>
            )}
            {canRefund && (
              <Button variant="secondary" onClick={() => setForm('refund')}>
                Refund
              </Button>
            )}
            <Button variant="secondary" onClick={() => setForm('discount')}>
              Discount
            </Button>
          </div>
        ))}
    </div>
  );
}

export function InvoiceModal({
  id,
  number,
  onClose,
}: {
  id: string;
  number: string;
  onClose: () => void;
}) {
  const invoice = useQuery({
    queryKey: ['invoice', id],
    queryFn: ({ signal }) => apiGet<InvoiceDetail>(`/billing/invoices/${id}`, signal),
  });
  return (
    <Modal title={number} onClose={onClose}>
      <QueryView query={invoice}>{(data) => <Invoice invoice={data} />}</QueryView>
    </Modal>
  );
}
