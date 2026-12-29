import { Router, type Request } from 'express';
import { z } from 'zod';
import { LabStage, type Prisma } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { idempotencyKeyOf, idParams, idSchema, reasonSchema } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import { flagOf, isReleased, readFields, readValues } from './lab.rules.js';
import { isPatientOfDoctor } from './report-access.js';
import {
  approveResult,
  collectSample,
  correctReport,
  createLabOrder,
  enterResult,
  handOverReport,
  openReport,
  rejectSample,
  returnResult,
  startProcessing,
} from './lab.service.js';

const versionSchema = z.object({ version: z.number().int().min(1) });
const versionAndReason = versionSchema.extend({ reason: reasonSchema });
const inBranch = (req: Request) => actorOf(req).branch?.id ?? '';

export function labRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();
  const desk = requireRole('RECEPTIONIST');
  const technician = requireRole('LAB_TECHNICIAN');
  const approver = requireRole('PATHOLOGIST');
  const labStaff = requireRole('LAB_TECHNICIAN', 'PATHOLOGIST');

  router.get('/tests', desk, async (_req, res) => {
    const tests = await db.labTest.findMany({
      where: { isActive: true },
      select: { id: true, name: true, pricePaisa: true },
      orderBy: { name: 'asc' },
    });
    res.json(tests);
  });

  router.post('/orders', desk, async (req, res) => {
    const { patientId, testIds } = z
      .object({ patientId: idSchema, testIds: z.array(idSchema).min(1).max(20) })
      .parse(req.body);
    const order = await createLabOrder(ctx, actorOf(req), {
      patientId,
      testIds: [...new Set(testIds)],
      idempotencyKey: idempotencyKeyOf(req),
    });
    res.status(201).json(order);
  });

  /** The branch's recent orders, so the desk can answer questions and hand over reports. */
  router.get('/orders', desk, async (req, res) => {
    const { search } = z.object({ search: z.string().trim().max(100).optional() }).parse(req.query);
    const contains = { contains: search, mode: 'insensitive' as const };
    const orders = await db.labOrder.findMany({
      where: {
        branchId: inBranch(req),
        patient: search
          ? { OR: [{ name: contains }, { patientCode: contains }, { phone: contains }] }
          : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        createdAt: true,
        patient: { select: { name: true, patientCode: true, phone: true } },
        items: {
          select: {
            id: true,
            stage: true,
            version: true,
            handedOverAt: true,
            test: { select: { name: true } },
          },
        },
      },
    });
    res.json(orders);
  });

  // Technicians and approvers see a patient code, age and gender: what a result needs.
  const workFields = {
    id: true,
    stage: true,
    version: true,
    updatedAt: true,
    test: { select: { name: true, fields: true } },
    order: {
      select: {
        createdAt: true,
        patient: { select: { patientCode: true, dateOfBirth: true, gender: true } },
      },
    },
    samples: {
      where: { status: 'COLLECTED' },
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: { barcode: true },
    },
  } satisfies Prisma.LabOrderItemSelect;

  router.get('/items', labStaff, async (req, res) => {
    const { stage } = z.object({ stage: z.enum(LabStage).optional() }).parse(req.query);
    const order = { branchId: inBranch(req) };
    const [groups, items] = await Promise.all([
      db.labOrderItem.groupBy({ by: ['stage'], where: { order }, _count: true }),
      db.labOrderItem.findMany({
        // Finished tests are shown only when asked for, so they never push out open work.
        where: { order, stage: stage ?? { not: 'DELIVERED' } },
        // Oldest first, so nothing is forgotten at the bottom.
        orderBy: { order: { createdAt: stage && isReleased(stage) ? 'desc' : 'asc' } },
        take: 100,
        select: workFields,
      }),
    ]);
    const counts = Object.fromEntries(Object.values(LabStage).map((name) => [name, 0]));
    for (const group of groups) counts[group.stage] = group._count;
    res.json({
      counts,
      items: items.map(({ test, order: { patient, createdAt }, samples, ...item }) => ({
        ...item,
        test: test.name,
        orderedAt: createdAt,
        patient,
        barcode: samples[0]?.barcode ?? null,
      })),
    });
  });

  router.get('/items/:id', labStaff, async (req, res) => {
    const { id } = idParams.parse(req.params);
    const item = await db.labOrderItem.findFirst({
      where: { id, order: { branchId: inBranch(req) } },
      select: {
        ...workFields,
        results: {
          orderBy: { version: 'desc' },
          include: {
            enterer: { select: { staffProfile: { select: { name: true } } } },
            approver: { select: { staffProfile: { select: { name: true } } } },
          },
        },
        events: {
          orderBy: { createdAt: 'desc' },
          include: { actor: { select: { role: true, staffProfile: { select: { name: true } } } } },
        },
      },
    });
    if (!item) throw new AppError(404, 'NOT_FOUND', 'This test does not exist.');
    const fields = readFields(item.test.fields);
    res.json({
      id: item.id,
      stage: item.stage,
      version: item.version,
      test: item.test.name,
      fields,
      patient: item.order.patient,
      orderedAt: item.order.createdAt,
      barcode: item.samples[0]?.barcode ?? null,
      results: item.results.map((result) => {
        const values = readValues(result.values);
        return {
          version: result.version,
          enteredBy: result.enterer.staffProfile?.name ?? null,
          approvedBy: result.approver?.staffProfile?.name ?? null,
          correctionReason: result.correctionReason,
          createdAt: result.createdAt,
          rows: readFields(result.fields).map((field) => ({
            ...field,
            value: values[field.key] ?? null,
            flag: values[field.key] === undefined ? null : flagOf(field, values[field.key]!),
          })),
        };
      }),
      events: item.events.map(({ actor, fromStage, toStage, reason, createdAt }) => ({
        fromStage,
        toStage,
        reason,
        createdAt,
        // A patient who opens a report is not named to the laboratory.
        actor: actor.staffProfile?.name ?? 'Patient',
      })),
    });
  });

  const simpleActions = [
    ['collect', technician, collectSample],
    ['start', technician, startProcessing],
    ['approve', approver, approveResult],
    ['hand-over', desk, handOverReport],
  ] as const;
  for (const [path, role, action] of simpleActions) {
    router.post(`/items/:id/${path}`, role, async (req, res) => {
      const { version } = versionSchema.parse(req.body);
      await action(ctx, actorOf(req), idParams.parse(req.params).id, version);
      res.status(204).end();
    });
  }

  const reasonActions = [
    ['reject-sample', technician, rejectSample],
    ['return', approver, returnResult],
    ['correct', approver, correctReport],
  ] as const;
  for (const [path, role, action] of reasonActions) {
    router.post(`/items/:id/${path}`, role, async (req, res) => {
      const { version, reason } = versionAndReason.parse(req.body);
      await action(ctx, actorOf(req), idParams.parse(req.params).id, version, reason);
      res.status(204).end();
    });
  }

  router.post('/items/:id/result', technician, async (req, res) => {
    const { version, values } = versionSchema
      .extend({ values: z.record(z.string(), z.number()) })
      .parse(req.body);
    await enterResult(ctx, actorOf(req), idParams.parse(req.params).id, version, values);
    res.status(204).end();
  });

  router.get('/reports', requireRole('PATIENT'), async (req, res) => {
    const items = await db.labOrderItem.findMany({
      where: { order: { patientId: actorOf(req).patientId! } },
      orderBy: { order: { createdAt: 'desc' } },
      take: 200,
      select: {
        id: true,
        stage: true,
        reportOpenedAt: true,
        test: { select: { name: true } },
        order: { select: { createdAt: true, branch: { select: { name: true } } } },
      },
    });
    res.json(
      items.map(({ id, stage, reportOpenedAt, test, order }) => ({
        id,
        stage,
        isNew: isReleased(stage) && !reportOpenedAt,
        isReady: isReleased(stage),
        test: test.name,
        branch: order.branch.name,
        orderedAt: order.createdAt,
      })),
    );
  });

  /** Released reports from every branch, for a doctor who is treating the patient. */
  router.get('/patients/:id/reports', requireRole('DOCTOR'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    if (!(await isPatientOfDoctor(db, actorOf(req).doctorId, id))) {
      throw new AppError(404, 'NOT_FOUND', 'This is not a current patient of yours.');
    }
    const items = await db.labOrderItem.findMany({
      where: { order: { patientId: id }, stage: { in: ['APPROVED', 'DELIVERED'] } },
      orderBy: { order: { createdAt: 'desc' } },
      take: 100,
      select: {
        id: true,
        test: { select: { name: true } },
        order: { select: { createdAt: true, branch: { select: { name: true } } } },
      },
    });
    res.json(
      items.map(({ id, test, order }) => ({
        id,
        test: test.name,
        branch: order.branch.name,
        orderedAt: order.createdAt,
      })),
    );
  });

  // A POST, because opening a report changes data: it is recorded and may deliver the report.
  router.post(
    '/reports/:id/open',
    requireRole('PATIENT', 'RECEPTIONIST', 'DOCTOR'),
    async (req, res) => {
      res
        .set('Cache-Control', 'no-store')
        .json(await openReport(ctx, actorOf(req), idParams.parse(req.params).id));
    },
  );

  return router;
}
