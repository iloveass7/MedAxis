import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { idempotencyKeyOf, idParams, idSchema, reasonSchema } from '../../lib/validation.js';
import { actorOf, requireRole } from '../../middleware/authenticate.js';
import {
  appointmentNotFound,
  bookAppointment,
  cancelAppointment,
} from '../booking/booking.service.js';
import {
  canManageSession,
  canViewSession,
  sessionNotFound,
  worksAtDesk,
} from '../sessions/sessions.access.js';
import { averageMinutes, inQueueOrder, placeInQueue } from './queue.rules.js';
import { callNext, finishSession, moveAppointment } from './queue.service.js';

const sessionSummary = {
  branch: { select: { id: true, name: true } },
  doctor: { select: { specialty: true, feePaisa: true, staff: { select: { name: true } } } },
} as const;

/** Queue and booking actions on one session. Mounted under /sessions. */
export function sessionQueueRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();

  router.post('/:id/appointments', requireRole('PATIENT', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    const idempotencyKey = idempotencyKeyOf(req);
    const patientId =
      actor.role === 'PATIENT'
        ? actor.patientId!
        : z.object({ patientId: idSchema }).parse(req.body).patientId;
    const appointment = await bookAppointment(ctx, actor, {
      sessionId: id,
      patientId,
      idempotencyKey,
    });
    res.status(201).json(appointment);
  });

  // For the waiting-room screen: serial numbers only, never names.
  router.get('/:id/display', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const session = await db.session.findUnique({
      where: { id },
      include: { ...sessionSummary, appointments: true },
    });
    if (!session) throw sessionNotFound();
    res.json({
      doctor: session.doctor.staff.name,
      branch: session.branch.name,
      room: session.room,
      status: session.status,
      delayMinutes: session.delayMinutes,
      nowServing:
        session.appointments.find(({ status }) => status === 'IN_CONSULTATION')?.serialNo ?? null,
      waiting: inQueueOrder(
        session.appointments.filter(({ status }) => status === 'CHECKED_IN'),
      ).map(({ serialNo }) => serialNo),
    });
  });

  router.get('/:id/queue', async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    const session = await db.session.findUnique({
      where: { id },
      include: {
        ...sessionSummary,
        appointments: {
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                patientCode: true,
                phone: true,
                dateOfBirth: true,
                gender: true,
                bloodGroup: true,
                allergies: true,
                chronicConditions: true,
                medications: true,
              },
            },
          },
        },
      },
    });
    if (!session || !canViewSession(actor, session)) throw sessionNotFound();

    const isDoctor = actor.role === 'DOCTOR';
    const { appointments, doctor, ...rest } = session;
    res.json({
      ...rest,
      doctor: doctor.staff.name,
      specialty: doctor.specialty,
      canManage: canManageSession(actor, session),
      worksAtDesk: worksAtDesk(actor, session),
      averageMinutes: Math.round(averageMinutes(session, appointments)),
      appointments: inQueueOrder(appointments).map(({ patient, ...appointment }) => {
        const { allergies, chronicConditions, medications, bloodGroup, ...basic } = patient;
        return {
          id: appointment.id,
          serialNo: appointment.serialNo,
          status: appointment.status,
          calledAt: appointment.calledAt,
          // Medical notes are for the doctor, not the desk.
          patient: isDoctor
            ? { ...basic, notes: { allergies, chronicConditions, medications, bloodGroup } }
            : basic,
        };
      }),
    });
  });

  router.post('/:id/call-next', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { currentAppointmentId } = z
      .object({ currentAppointmentId: idSchema.nullable() })
      .parse(req.body);
    const next = await callNext(ctx, actorOf(req), id, currentAppointmentId);
    res.json({ calledSerial: next?.serialNo ?? null });
  });

  router.post('/:id/finish', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    await finishSession(ctx, actorOf(req), idParams.parse(req.params).id);
    res.status(204).end();
  });

  return router;
}

export function appointmentRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();

  router.get('/mine', requireRole('PATIENT'), async (req, res) => {
    const appointments = await db.appointment.findMany({
      where: { patientId: actorOf(req).patientId! },
      orderBy: { session: { startsAt: 'desc' } },
      take: 50,
      include: { session: { include: sessionSummary }, review: { select: { rating: true } } },
    });
    res.json(
      appointments.map(({ id, serialNo, status, session, review }) => ({
        id,
        serialNo,
        status,
        rating: review?.rating ?? null,
        session: {
          id: session.id,
          startsAt: session.startsAt,
          endsAt: session.endsAt,
          room: session.room,
          status: session.status,
          delayMinutes: session.delayMinutes,
          branch: session.branch.name,
          doctor: session.doctor.staff.name,
          specialty: session.doctor.specialty,
        },
      })),
    );
  });

  /** The patient's own place in the queue. Other patients appear only as a count. */
  router.get('/:id/live', requireRole('PATIENT'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const appointment = await db.appointment.findUnique({
      where: { id },
      include: { session: { include: { ...sessionSummary, appointments: true } } },
    });
    if (!appointment || appointment.patientId !== actorOf(req).patientId) {
      throw appointmentNotFound();
    }
    const { session } = appointment;
    const place = placeInQueue(session, session.appointments, id);
    res.json({
      id,
      serialNo: appointment.serialNo,
      status: appointment.status,
      sessionId: session.id,
      sessionStatus: session.status,
      startsAt: session.startsAt,
      doctor: session.doctor.staff.name,
      specialty: session.doctor.specialty,
      branch: session.branch.name,
      room: session.room,
      delayMinutes: session.delayMinutes,
      averageMinutes: Math.round(averageMinutes(session, session.appointments)),
      nowServing:
        session.appointments.find(({ status }) => status === 'IN_CONSULTATION')?.serialNo ?? null,
      peopleAhead: place?.peopleAhead ?? null,
      estimatedMinutes: place?.estimatedMinutes ?? null,
    });
  });

  router.post('/:id/cancel', requireRole('PATIENT', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { reason } = z.object({ reason: reasonSchema.optional() }).parse(req.body);
    await cancelAppointment(ctx, actorOf(req), id, reason);
    res.status(204).end();
  });

  const paths = {
    'check-in': 'CHECK_IN',
    skip: 'SKIP',
    rejoin: 'REJOIN',
    'no-show': 'NO_SHOW',
  } as const;
  for (const [path, action] of Object.entries(paths)) {
    router.post(`/:id/${path}`, requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
      await moveAppointment(ctx, actorOf(req), idParams.parse(req.params).id, action);
      res.status(204).end();
    });
  }

  return router;
}
