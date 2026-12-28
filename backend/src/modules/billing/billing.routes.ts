import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../../lib/dhaka-time.js';
import { AppError } from '../../lib/errors.js';
import {
  idempotencyKeyOf,
  idParams,
  idSchema,
  pageQuery,
  reasonSchema,
} from '../../lib/validation.js';
import { actorOf, requireRole, type Actor } from '../../middleware/authenticate.js';
import {
  canUseInvoice,
  findBalances,
  invoiceNotFound,
  recordMoney,
  setDiscount,
  STAFF_DISCOUNT_LIMIT,
} from './billing.service.js';

const MAX_REPORT_DAYS = 92;

const amountSchema = z.number().int().min(1).max(100_000_000);

const listQuery = pageQuery.extend({
  filter: z.enum(['all', 'due', 'refund']).default('all'),
  search: z.string().trim().max(100).optional(),
});

const reportQuery = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'Choose a later end date.' })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) < MAX_REPORT_DAYS * DAY_MS, {
    path: ['to'],
    message: `Choose at most ${MAX_REPORT_DAYS} days.`,
  });

/** Everyone but an admin works within one branch. */
const branchFilter = (actor: Actor) =>
  actor.role === 'ADMIN'
    ? Prisma.sql`true`
    : Prisma.sql`i.branch_id = ${actor.branch?.id ?? null}::uuid`;

export function billingRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();
  const cashier = requireRole('RECEPTIONIST', 'FINANCE', 'ADMIN');
  const finance = requireRole('FINANCE', 'ADMIN');

  const summaryFields = {
    id: true,
    number: true,
    status: true,
    createdAt: true,
    branch: { select: { name: true } },
    patient: { select: { name: true, patientCode: true, phone: true } },
  } satisfies Prisma.InvoiceSelect;

  async function withBalances<T extends { id: string }>(invoices: T[]) {
    const balances = await findBalances(
      db,
      invoices.map(({ id }) => id),
    );
    return invoices.map((invoice) => ({ ...invoice, ...balances.get(invoice.id)! }));
  }

  router.get('/invoices', cashier, async (req, res) => {
    const { page, pageSize, filter, search } = listQuery.parse(req.query);
    const conditions = [branchFilter(actorOf(req))];
    if (filter === 'due') conditions.push(Prisma.sql`b.due > 0`);
    if (filter === 'refund') conditions.push(Prisma.sql`b.refund_due > 0`);
    if (search) {
      // Escaped, so % and _ are searched for as ordinary characters.
      const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        Prisma.sql`(i.number ILIKE ${pattern} OR p.name ILIKE ${pattern}
          OR p.patient_code ILIKE ${pattern} OR p.phone LIKE ${pattern})`,
      );
    }
    const source = Prisma.sql`
      FROM invoices i
      JOIN patients p ON p.id = i.patient_id
      JOIN invoice_balances b ON b.invoice_id = i.id
      WHERE ${Prisma.join(conditions, ' AND ')}`;
    const [[count], rows] = await Promise.all([
      db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${source}`,
      db.$queryRaw<{ id: string }[]>`
        SELECT i.id ${source}
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    ]);
    const invoices = await db.invoice.findMany({
      where: { id: { in: rows.map(({ id }) => id) } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: summaryFields,
    });
    res.json({ total: count!.total, page, pageSize, items: await withBalances(invoices) });
  });

  router.get('/invoices/mine', requireRole('PATIENT'), async (req, res) => {
    const invoices = await db.invoice.findMany({
      where: { patientId: actorOf(req).patientId! },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: summaryFields,
    });
    res.json(await withBalances(invoices));
  });

  router.get('/invoices/:id', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    const invoice = await db.invoice.findUnique({
      where: { id },
      select: {
        ...summaryFields,
        branchId: true,
        patientId: true,
        discountPaisa: true,
        items: { select: { id: true, description: true, amountPaisa: true } },
        payments: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            type: true,
            amountPaisa: true,
            reason: true,
            createdAt: true,
            recorder: { select: { staffProfile: { select: { name: true } } } },
          },
        },
      },
    });
    const isCashier = ['RECEPTIONIST', 'FINANCE', 'ADMIN'].includes(actor.role);
    const allowed =
      invoice &&
      (actor.role === 'PATIENT'
        ? invoice.patientId === actor.patientId
        : isCashier && canUseInvoice(actor, invoice));
    if (!allowed) throw invoiceNotFound();

    const { payments, branchId: _branchId, patientId: _patientId, ...rest } = invoice;
    const [withBalance] = await withBalances([rest]);
    res.json({
      ...withBalance,
      staffDiscountLimitPaisa: Math.floor(withBalance!.grossPaisa * STAFF_DISCOUNT_LIMIT),
      payments: payments.map(({ recorder, ...payment }) => ({
        ...payment,
        recordedBy: recorder.staffProfile?.name ?? null,
      })),
    });
  });

  router.post('/invoices/:id/payments', cashier, async (req, res) => {
    const { amountPaisa } = z.object({ amountPaisa: amountSchema }).parse(req.body);
    const payment = await recordMoney(ctx, actorOf(req), {
      invoiceId: idParams.parse(req.params).id,
      type: 'PAYMENT',
      amountPaisa,
      idempotencyKey: idempotencyKeyOf(req),
    });
    res.status(201).json(payment);
  });

  router.post('/invoices/:id/refunds', finance, async (req, res) => {
    const { amountPaisa, reason } = z
      .object({ amountPaisa: amountSchema, reason: reasonSchema })
      .parse(req.body);
    const refund = await recordMoney(ctx, actorOf(req), {
      invoiceId: idParams.parse(req.params).id,
      type: 'REFUND',
      amountPaisa,
      reason,
      idempotencyKey: idempotencyKeyOf(req),
    });
    res.status(201).json(refund);
  });

  router.put('/invoices/:id/discount', cashier, async (req, res) => {
    const { discountPaisa, reason } = z
      .object({ discountPaisa: z.number().int().min(0), reason: reasonSchema })
      .parse(req.body);
    await setDiscount(ctx, actorOf(req), idParams.parse(req.params).id, discountPaisa, reason);
    res.status(204).end();
  });

  /** Money taken and returned on each Dhaka day, with what is still owed now. */
  router.get('/report', finance, async (req, res) => {
    const actor = actorOf(req);
    const { from, to } = reportQuery.parse(req.query);
    const { branchId } = z.object({ branchId: idSchema.optional() }).parse(req.query);
    if (branchId && !canUseInvoice(actor, { branchId })) {
      throw new AppError(403, 'FORBIDDEN', 'This is not your branch.');
    }
    const scope = branchId ? Prisma.sql`i.branch_id = ${branchId}::uuid` : branchFilter(actor);
    const start = dhakaTime(from);
    const end = new Date(dhakaTime(to).getTime() + DAY_MS);

    const [days, [open]] = await Promise.all([
      db.$queryRaw<
        { day: string; branch: string; collected: number; refunded: number; payments: number }[]
      >`
        SELECT to_char(p.created_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS day,
               b.name AS branch,
               coalesce(sum(p.amount_paisa) FILTER (WHERE p.type = 'PAYMENT'), 0)::float8 AS collected,
               coalesce(sum(p.amount_paisa) FILTER (WHERE p.type = 'REFUND'), 0)::float8 AS refunded,
               count(*) FILTER (WHERE p.type = 'PAYMENT')::int AS payments
        FROM payments p
        JOIN invoices i ON i.id = p.invoice_id
        JOIN branches b ON b.id = i.branch_id
        WHERE ${scope} AND p.created_at >= ${start} AND p.created_at < ${end}
        GROUP BY day, b.name
        ORDER BY day DESC, b.name`,
      db.$queryRaw<{ due: number; refund_due: number }[]>`
        SELECT coalesce(sum(bal.due), 0)::float8 AS due,
               coalesce(sum(bal.refund_due), 0)::float8 AS refund_due
        FROM invoices i
        JOIN invoice_balances bal ON bal.invoice_id = i.id
        WHERE ${scope}`,
    ]);
    res.json({
      today: dhakaDay(new Date()),
      outstandingPaisa: open!.due,
      refundsDuePaisa: open!.refund_due,
      days: days.map(({ collected, refunded, ...day }) => ({
        ...day,
        collectedPaisa: collected,
        refundedPaisa: refunded,
      })),
    });
  });

  return router;
}
