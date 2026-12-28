import type { Prisma } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS } from '../../lib/dhaka-time.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, type Transaction } from '../../lib/prisma.js';
import { branchRoom, userRoom } from '../../lib/realtime.js';
import type { Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { isPatientOfDoctor } from './report-access.js';
import { createInvoice } from '../billing/billing.service.js';
import { messages } from '../notifications/notifications.messages.js';
import { queueNotifications } from '../notifications/notifications.service.js';
import {
  checkValues,
  flagOf,
  isReleased,
  nextStage,
  readFields,
  readValues,
  type LabAction,
  type LabValues,
} from './lab.rules.js';

const itemNotFound = () => new AppError(404, 'NOT_FOUND', 'This test does not exist.');

const itemDetails = {
  test: true,
  order: { include: { patient: true, branch: { select: { name: true } } } },
  results: { orderBy: { version: 'desc' } },
} satisfies Prisma.LabOrderItemInclude;

async function lockItem(tx: Transaction, itemId: string) {
  await tx.$queryRaw`SELECT id FROM lab_order_items WHERE id = ${itemId}::uuid FOR UPDATE`;
  const item = await tx.labOrderItem.findUnique({ where: { id: itemId }, include: itemDetails });
  if (!item) throw itemNotFound();
  return item;
}
type LockedItem = Awaited<ReturnType<typeof lockItem>>;

interface OrderRequest {
  patientId: string;
  testIds: string[];
  idempotencyKey: string;
}

export async function createLabOrder(
  ctx: AppContext,
  actor: Actor,
  { patientId, testIds, idempotencyKey }: OrderRequest,
) {
  const branchId = actor.branch!.id;
  const include = { items: { include: { test: { select: { name: true } } } } };
  const findEarlier = async () => {
    const earlier = await ctx.db.labOrder.findUnique({ where: { idempotencyKey }, include });
    if (earlier && (earlier.patientId !== patientId || earlier.branchId !== branchId)) {
      throw new AppError(409, 'KEY_REUSED', 'This request was already used for another order.');
    }
    return earlier;
  };
  const earlier = await findEarlier();
  if (earlier) return earlier;

  try {
    const order = await ctx.db.$transaction(async (tx) => {
      if (!(await tx.patient.findUnique({ where: { id: patientId } }))) {
        throw new AppError(404, 'NOT_FOUND', 'This patient does not exist.');
      }
      const tests = await tx.labTest.findMany({ where: { id: { in: testIds }, isActive: true } });
      if (tests.length !== testIds.length) {
        throw new AppError(400, 'UNKNOWN_TEST', 'One of these tests is not available.');
      }
      const created = await tx.labOrder.create({
        data: {
          patientId,
          branchId,
          createdBy: actor.userId,
          idempotencyKey,
          items: { create: tests.map(({ id }) => ({ testId: id })) },
        },
        include,
      });
      const testOf = new Map(tests.map((test) => [test.id, test]));
      await createInvoice(tx, {
        patientId,
        branchId,
        items: created.items.map((item) => {
          const { name, pricePaisa } = testOf.get(item.testId)!;
          return { description: name, amountPaisa: pricePaisa, labItemId: item.id };
        }),
      });
      await tx.labEvent.createMany({
        data: created.items.map(({ id }) => ({
          itemId: id,
          toStage: 'ORDERED' as const,
          actorId: actor.userId,
        })),
      });
      await recordAudit(tx, {
        actorId: actor.userId,
        branchId,
        action: 'LAB_ORDER_CREATED',
        entity: 'LAB_ORDER',
        entityId: created.id,
        // How many, not which: the audit log is not a second copy of medical records.
        after: { tests: tests.length },
      });
      return created;
    });
    ctx.realtime.changed(branchRoom(branchId));
    return order;
  } catch (error) {
    // The same request arrived twice at the same moment, and the other one won.
    const winner = isUniqueViolation(error) ? await findEarlier() : null;
    if (winner) return winner;
    throw error;
  }
}

interface StageChange {
  action: LabAction;
  /** The version the person was looking at. */
  version: number;
  reason?: string;
}

/**
 * Moves a test one stage. The version check stops someone from saving over a change they
 * have not seen. `work` runs in the same transaction, after the checks.
 */
async function changeStage(
  ctx: AppContext,
  actor: Actor,
  itemId: string,
  { action, version, reason }: StageChange,
  work: (
    tx: Transaction,
    item: LockedItem,
  ) => Promise<Prisma.LabOrderItemUncheckedUpdateInput | void>,
): Promise<void> {
  const item = await ctx.db.$transaction(async (tx) => {
    const item = await lockItem(tx, itemId);
    if (item.order.branchId !== actor.branch?.id) throw itemNotFound();
    if (item.version !== version) {
      throw new AppError(
        409,
        'STALE_VERSION',
        'Someone else changed this test. Please reload and check it again.',
      );
    }
    const stage = nextStage(item.stage, action);
    const extra = await work(tx, item);
    await tx.labOrderItem.update({
      where: { id: itemId },
      data: { ...extra, stage, version: { increment: 1 } },
    });
    await tx.labEvent.create({
      data: { itemId, fromStage: item.stage, toStage: stage, actorId: actor.userId, reason },
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: item.order.branchId,
      action: `LAB_${action}`,
      entity: 'LAB_TEST',
      entityId: itemId,
      before: { stage: item.stage },
      after: { stage },
      reason,
    });
    return item;
  });
  ctx.outbox.wake();
  const { userId } = item.order.patient;
  ctx.realtime.changed(branchRoom(item.order.branchId), ...(userId ? [userRoom(userId)] : []));
}

export const collectSample = (ctx: AppContext, actor: Actor, itemId: string, version: number) =>
  changeStage(ctx, actor, itemId, { action: 'COLLECT', version }, async (tx) => {
    const [row] = await tx.$queryRaw<{ code: bigint }[]>`SELECT nextval('lab_barcode_seq') AS code`;
    await tx.sample.create({ data: { itemId, barcode: `SMP-${row!.code}` } });
  });

export const startProcessing = (ctx: AppContext, actor: Actor, itemId: string, version: number) =>
  changeStage(ctx, actor, itemId, { action: 'START', version }, async () => {});

export const rejectSample = (
  ctx: AppContext,
  actor: Actor,
  itemId: string,
  version: number,
  reason: string,
) =>
  changeStage(ctx, actor, itemId, { action: 'REJECT_SAMPLE', version, reason }, async (tx) => {
    await tx.sample.updateMany({
      where: { itemId, status: 'COLLECTED' },
      data: { status: 'REJECTED', rejectionReason: reason },
    });
  });

export const enterResult = (
  ctx: AppContext,
  actor: Actor,
  itemId: string,
  version: number,
  values: LabValues,
) =>
  changeStage(ctx, actor, itemId, { action: 'ENTER_RESULT', version }, async (tx, item) => {
    // A result after an approved one is a correction, so it carries the approver's reason.
    const correction = item.results.some(({ approvedBy }) => approvedBy)
      ? await tx.labEvent.findFirst({
          where: { itemId, fromStage: { in: ['APPROVED', 'DELIVERED'] }, toStage: 'PROCESSING' },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    const fields = readFields(item.test.fields);
    await tx.labResult.create({
      data: {
        itemId,
        version: (item.results[0]?.version ?? 0) + 1,
        values: checkValues(fields, values),
        fields,
        enteredBy: actor.userId,
        correctionReason: correction?.reason,
      },
    });
  });

export const returnResult = (
  ctx: AppContext,
  actor: Actor,
  itemId: string,
  version: number,
  reason: string,
) => changeStage(ctx, actor, itemId, { action: 'RETURN', version, reason }, async () => {});

export const correctReport = (
  ctx: AppContext,
  actor: Actor,
  itemId: string,
  version: number,
  reason: string,
) =>
  changeStage(ctx, actor, itemId, { action: 'CORRECT', version, reason }, async () => ({
    // The corrected report has to be delivered again.
    reportOpenedAt: null,
    handedOverAt: null,
    handedOverBy: null,
  }));

const reportsLink = (ctx: AppContext) => `${ctx.env.WEB_ORIGIN}/reports`;

export const approveResult = (ctx: AppContext, actor: Actor, itemId: string, version: number) =>
  changeStage(ctx, actor, itemId, { action: 'APPROVE', version }, async (tx, item) => {
    const result = item.results[0]!;
    if (result.enteredBy === actor.userId) {
      throw new AppError(403, 'OWN_RESULT', 'You cannot approve a result you entered yourself.');
    }
    await tx.labResult.update({
      where: { id: result.id },
      data: { approvedBy: actor.userId, approvedAt: new Date() },
    });
    const { patient, branch, branchId } = item.order;
    await queueNotifications(tx, [
      {
        ...messages.reportReady(patient.name, branch.name, reportsLink(ctx)),
        patient,
        type: 'REPORT_READY',
        branchId,
        dedupeKey: `report:${result.id}`,
      },
    ]);
  });

export const handOverReport = (ctx: AppContext, actor: Actor, itemId: string, version: number) =>
  changeStage(ctx, actor, itemId, { action: 'DELIVER', version }, async () => ({
    handedOverAt: new Date(),
    handedOverBy: actor.userId,
  }));

/** Reads a released report. Each view is recorded, and the patient's first one delivers it. */
export async function openReport(ctx: AppContext, actor: Actor, itemId: string) {
  const isPatient = actor.role === 'PATIENT';
  const { item, delivered } = await ctx.db.$transaction(async (tx) => {
    const item = await lockItem(tx, itemId);
    const { patientId, branchId } = item.order;
    const allowed = isPatient
      ? patientId === actor.patientId
      : actor.role === 'DOCTOR'
        ? await isPatientOfDoctor(tx, actor.doctorId, patientId)
        : branchId === actor.branch?.id;
    if (!allowed) throw itemNotFound();
    if (!isReleased(item.stage)) {
      throw new AppError(409, 'NOT_READY', 'This report is not ready yet.');
    }

    const delivered = isPatient && item.stage === 'APPROVED';
    if (delivered) {
      await tx.labOrderItem.update({
        where: { id: itemId },
        data: { stage: 'DELIVERED', version: { increment: 1 }, reportOpenedAt: new Date() },
      });
      await tx.labEvent.create({
        data: { itemId, fromStage: 'APPROVED', toStage: 'DELIVERED', actorId: actor.userId },
      });
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      branchId: item.order.branchId,
      action: 'REPORT_VIEWED',
      entity: 'LAB_TEST',
      entityId: itemId,
    });
    return { item, delivered };
  });
  if (delivered) ctx.realtime.changed(branchRoom(item.order.branchId));

  const result = item.results.find(({ approvedBy }) => approvedBy)!;
  const approver = await ctx.db.staffProfile.findUnique({
    where: { userId: result.approvedBy! },
    select: { name: true },
  });
  const values = readValues(result.values);
  const { patient, branch, createdAt } = item.order;
  return {
    id: item.id,
    test: item.test.name,
    branch: branch.name,
    orderedAt: createdAt,
    patient: {
      name: patient.name,
      patientCode: patient.patientCode,
      dateOfBirth: patient.dateOfBirth,
      gender: patient.gender,
    },
    version: result.version,
    approvedAt: result.approvedAt,
    approvedBy: approver?.name ?? null,
    correctionReason: result.correctionReason,
    rows: readFields(result.fields).map((field) => ({
      ...field,
      value: values[field.key] ?? null,
      flag: values[field.key] === undefined ? null : flagOf(field, values[field.key]!),
    })),
  };
}

const REMIND_AFTER_MS = 7 * DAY_MS;

/** Reminds once, a week after approval, if nobody has opened or collected the report. */
export async function queueReportReminders(ctx: AppContext): Promise<void> {
  const items = await ctx.db.labOrderItem.findMany({
    where: {
      stage: 'APPROVED',
      results: { some: { approvedAt: { not: null } } },
      // An approved item last changed when it was approved.
      updatedAt: { lt: new Date(Date.now() - REMIND_AFTER_MS) },
    },
    include: itemDetails,
    take: 200,
  });
  await queueNotifications(
    ctx.db,
    items.map(({ order: { patient, branch, branchId }, results }) => ({
      ...messages.reportReminder(patient.name, branch.name, reportsLink(ctx)),
      patient,
      type: 'REPORT_REMINDER' as const,
      branchId,
      dedupeKey: `report-reminder:${results[0]!.id}`,
    })),
  );
}
