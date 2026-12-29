import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../../lib/dhaka-time.js';
import { idParams, idSchema } from '../../lib/validation.js';
import { actorOf, forbidden, requireRole } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { findAvailability } from '../booking/availability.js';
import { findRatings } from '../reviews/ratings.js';

const SEARCH_DAYS = 7;

const searchSchema = z.object({
  doctorId: idSchema.optional(),
  search: z.string().trim().max(100).optional(),
  specialty: z.string().trim().max(100).optional(),
  branchId: idSchema.optional(),
  date: z.iso.date().optional(),
});

const profileSchema = z.object({
  specialty: z.string().trim().min(2).max(100),
  about: z.string().trim().max(1000).nullable(),
  feePaisa: z.number().int().min(0).max(10_000_000),
});

interface Place {
  latitude: number;
  longitude: number;
}

/** Straight-line distance. Good enough to put nearby branches first. */
export function distanceKm(a: Place, b: Place): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

export function doctorRoutes({ db }: AppContext): Router {
  const router = Router();

  router.get('/specialties', async (_req, res) => {
    const rows = await db.doctor.findMany({
      where: { staff: { user: { status: 'ACTIVE' } } },
      distinct: ['specialty'],
      select: { specialty: true },
      orderBy: { specialty: 'asc' },
    });
    res.json(rows.map((row) => row.specialty));
  });

  /**
   * Public. Shows each doctor's sessions for the next 7 days. Those at the chosen branch and
   * date come first, then alternatives by day and by distance from that branch.
   */
  router.get('/', async (req, res) => {
    const { doctorId, search, specialty, branchId, date } = searchSchema.parse(req.query);
    const now = new Date();
    const from = date && date > dhakaDay(now) ? dhakaTime(date) : now;
    const contains = { contains: search, mode: 'insensitive' as const };

    const [doctors, chosenBranch] = await Promise.all([
      db.doctor.findMany({
        where: {
          id: doctorId,
          specialty,
          staff: { user: { status: 'ACTIVE' } },
          OR: search ? [{ specialty: contains }, { staff: { name: contains } }] : undefined,
        },
        take: 100,
        orderBy: { staff: { name: 'asc' } },
        include: {
          staff: { select: { name: true } },
          sessions: {
            where: {
              status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
              endsAt: { gt: from },
              startsAt: { lt: new Date(from.getTime() + SEARCH_DAYS * DAY_MS) },
            },
            include: { branch: true },
          },
        },
      }),
      branchId ? db.branch.findUnique({ where: { id: branchId } }) : null,
    ]);
    const [availability, ratings] = await Promise.all([
      findAvailability(
        db,
        doctors.flatMap((doctor) => doctor.sessions.map(({ id }) => id)),
      ),
      findRatings(
        db,
        doctors.map(({ id }) => id),
      ),
    ]);

    const results = doctors.map(({ staff, sessions, staffId: _staffId, ...doctor }) => ({
      ...doctor,
      name: staff.name,
      rating: ratings.get(doctor.id) ?? null,
      sessions: sessions
        .map(({ branch, ...session }) => ({
          id: session.id,
          room: session.room,
          startsAt: session.startsAt,
          endsAt: session.endsAt,
          delayMinutes: session.delayMinutes,
          branch: { id: branch.id, name: branch.name },
          distanceKm: chosenBranch && Number(distanceKm(chosenBranch, branch).toFixed(1)),
          matches:
            (!branchId || branch.id === branchId) && (!date || dhakaDay(session.startsAt) === date),
          ...availability.get(session.id)!,
        }))
        .sort(
          (a, b) =>
            Number(b.matches) - Number(a.matches) ||
            dhakaDay(a.startsAt).localeCompare(dhakaDay(b.startsAt)) ||
            (a.distanceKm ?? 0) - (b.distanceKm ?? 0) ||
            a.startsAt.getTime() - b.startsAt.getTime(),
        ),
    }));
    const rank = (doctor: (typeof results)[number]) =>
      doctor.sessions.some((session) => session.matches && session.placesLeft > 0)
        ? 0
        : doctor.sessions.length > 0
          ? 1
          : 2;
    const firstStart = (doctor: (typeof results)[number]) =>
      doctor.sessions[0]?.startsAt.getTime() ?? Infinity;
    // Within each group, the doctor who can be seen soonest comes first.
    res.json(results.sort((a, b) => rank(a) - rank(b) || (firstStart(a) < firstStart(b) ? -1 : 1)));
  });

  router.put('/:id', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res) => {
    const { id } = idParams.parse(req.params);
    const actor = actorOf(req);
    if (actor.doctorId !== id && !actor.assistedDoctorIds.includes(id)) throw forbidden();
    const data = profileSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      const { specialty, about, feePaisa } = await tx.doctor.findUniqueOrThrow({ where: { id } });
      await tx.doctor.update({ where: { id }, data });
      await recordAudit(tx, {
        actorId: actor.userId,
        branchId: actor.branch?.id,
        action: 'DOCTOR_PROFILE_UPDATED',
        entity: 'DOCTOR',
        entityId: id,
        before: { specialty, about, feePaisa },
        after: data,
      });
    });
    res.status(204).end();
  });

  return router;
}
