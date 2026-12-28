import type { Payment } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, type Transaction } from '../../lib/prisma.js';
import { branchRoom, userRoom } from '../../lib/realtime.js';
import type { Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';

/** Discounts above this share of the bill need a department head or an admin. */
export const STAFF_DISCOUNT_LIMIT = 0.1;

interface NewInvoice {
  patientId: string;
  branchId: string;
  items: {
    description: string;
    amountPaisa: number;
    appointmentId?: string;
    labItemId?: string;
  }[];
}

/** Call inside the transaction that creates the appointment or lab order. */
export async function createInvoice(tx: Transaction, { items, ...invoice }: NewInvoice) {
  const [row] = await tx.$queryRaw<
    { number: bigint }[]
  >`SELECT nextval('invoice_number_seq') AS number`;
  return tx.invoice.create({
    data: { ...invoice, number: `INV-${row!.number}`, items: { create: items } },
  });
}

export interface Balance {
  grossPaisa: number;
  totalPaisa: number;
  paidPaisa: number;
  duePaisa: number;
  refundDuePaisa: number;
}

interface BalanceRow {
  invoice_id: string;
  gross: number;
  total: number;
  paid: number;
  due: number;
  refund_due: number;
}

export async function findBalances(
  tx: Transaction,
  invoiceIds: string[],
): Promise<Map<string, Balance>> {
  if (invoiceIds.length === 0) return new Map();
  const rows = await tx.$queryRaw<BalanceRow[]>`
    SELECT invoice_id, gross::float8, total::float8, paid::float8, due::float8, refund_due::float8
    FROM invoice_balances WHERE invoice_id = ANY(${invoiceIds}::uuid[])`;
  return new Map(
    rows.map((row) => [
      row.invoice_id,
      {
        grossPaisa: row.gross,
        totalPaisa: row.total,
        paidPaisa: row.paid,
        duePaisa: row.due,
        refundDuePaisa: row.refund_due,
      },
    ]),
  );
}

export const invoiceNotFound = () => new AppError(404, 'NOT_FOUND', 'This invoice does not exist.');

export function canUseInvoice(actor: Actor, invoice: { branchId: string }): boolean {
  return actor.role === 'ADMIN' || actor.branch?.id === invoice.branchId;
}

/** Locked first, so two payments or refunds at once cannot both rely on the same balance. */
async function lockInvoice(tx: Transaction, actor: Actor, invoiceId: string) {
  await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { patient: { select: { userId: true } } },
  });
  if (!invoice || !canUseInvoice(actor, invoice)) throw invoiceNotFound();
  const balance = (await findBalances(tx, [invoiceId])).get(invoiceId)!;
  return { invoice, balance };
}

function announce(
  ctx: AppContext,
  invoice: { branchId: string; patient: { userId: string | null } },
): void {
  const { userId } = invoice.patient;
  ctx.realtime.changed(branchRoom(invoice.branchId), ...(userId ? [userRoom(userId)] : []));
}

const taka = (paisa: number) => `৳${(paisa / 100).toLocaleString('en-IN')}`;

interface MoneyMove {
  invoiceId: string;
  type: 'PAYMENT' | 'REFUND';
  amountPaisa: number;
  reason?: string;
  idempotencyKey: string;
}

export async function recordMoney(
  ctx: AppContext,
  actor: Actor,
  { invoiceId, type, amountPaisa, reason, idempotencyKey }: MoneyMove,
): Promise<Payment> {
  const findEarlier = async (tx: Transaction) => {
    const earlier = await tx.payment.findUnique({ where: { idempotencyKey } });
    if (!earlier) return null;
    const isSame =
      earlier.invoiceId === invoiceId &&
      earlier.type === type &&
      earlier.amountPaisa === amountPaisa;
    if (isSame) return earlier;
    throw new AppError(409, 'KEY_REUSED', 'This request was already used for another payment.');
  };

  try {
    const { payment, invoice } = await ctx.db.$transaction(async (tx) => {
      const { invoice, balance } = await lockInvoice(tx, actor, invoiceId);
      const earlier = await findEarlier(tx);
      if (earlier) return { payment: earlier, invoice };

      if (invoice.status === 'VOID') {
        throw new AppError(409, 'INVOICE_VOID', 'This invoice is closed.');
      }
      const limit = type === 'PAYMENT' ? balance.duePaisa : balance.paidPaisa;
      if (amountPaisa > limit) {
        throw new AppError(
          409,
          'AMOUNT_TOO_HIGH',
          type === 'PAYMENT'
            ? `Only ${taka(limit)} is due on this invoice.`
            : `Only ${taka(limit)} has been paid, so no more can be refunded.`,
        );
      }

      const created = await tx.payment.create({
        data: { invoiceId, type, amountPaisa, reason, idempotencyKey, recordedBy: actor.userId },
      });
      // A cancelled visit that has been refunded in full is finished.
      const isSettled = type === 'REFUND' && amountPaisa === limit && balance.totalPaisa === 0;
      if (isSettled) {
        await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'VOID' } });
      }
      await recordAudit(tx, {
        actorId: actor.userId,
        branchId: invoice.branchId,
        action: type === 'PAYMENT' ? 'PAYMENT_RECORDED' : 'REFUND_ISSUED',
        entity: 'INVOICE',
        entityId: invoiceId,
        before: { paidPaisa: balance.paidPaisa },
        after: {
          paidPaisa: balance.paidPaisa + (type === 'PAYMENT' ? amountPaisa : -amountPaisa),
        },
        reason,
      });
      return { payment: created, invoice };
    });
    announce(ctx, invoice);
    return payment;
  } catch (error) {
    // The same key arrived for another invoice at the same moment.
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'KEY_REUSED', 'This request was already used for another payment.');
    }
    throw error;
  }
}

export async function setDiscount(
  ctx: AppContext,
  actor: Actor,
  invoiceId: string,
  discountPaisa: number,
  reason: string,
): Promise<void> {
  const invoice = await ctx.db.$transaction(async (tx) => {
    const { invoice, balance } = await lockInvoice(tx, actor, invoiceId);
    if (invoice.status === 'VOID') {
      throw new AppError(409, 'INVOICE_VOID', 'This invoice is closed.');
    }
    if (discountPaisa > balance.grossPaisa) {
      throw new AppError(409, 'AMOUNT_TOO_HIGH', 'A discount cannot be more than the bill.');
    }
    const needsHead = discountPaisa > balance.grossPaisa * STAFF_DISCOUNT_LIMIT;
    if (needsHead && !actor.isDeptHead && actor.role !== 'ADMIN') {
      throw new AppError(
        403,
        'HEAD_NEEDED',
        `Discounts above ${taka(balance.grossPaisa * STAFF_DISCOUNT_LIMIT)} need a department head.`,
      );
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { discountPaisa, discountApprovedBy: actor.userId },
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: invoice.branchId,
      action: 'DISCOUNT_SET',
      entity: 'INVOICE',
      entityId: invoiceId,
      before: { discountPaisa: invoice.discountPaisa },
      after: { discountPaisa },
      reason,
    });
    return invoice;
  });
  announce(ctx, invoice);
}

/**
 * Closes the unpaid invoices of visits that will not happen. A paid one stays open:
 * after a cancellation it shows as a refund to make, after a no-show finance decides.
 */
export async function voidUnpaidInvoices(tx: Transaction, appointmentIds: string[]): Promise<void> {
  if (appointmentIds.length === 0) return;
  const invoices = await tx.$queryRaw<{ id: string }[]>`
    SELECT i.id FROM invoices i
    WHERE i.status = 'OPEN' AND EXISTS (
      SELECT 1 FROM invoice_items item
      WHERE item.invoice_id = i.id AND item.appointment_id = ANY(${appointmentIds}::uuid[])
    )
    ORDER BY i.id
    FOR UPDATE`;
  const balances = await findBalances(
    tx,
    invoices.map(({ id }) => id),
  );
  const unpaid = [...balances].filter(([, { paidPaisa }]) => paidPaisa === 0).map(([id]) => id);
  await tx.invoice.updateMany({ where: { id: { in: unpaid } }, data: { status: 'VOID' } });
}
