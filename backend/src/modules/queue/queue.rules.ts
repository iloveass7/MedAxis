import type { Appointment, Session } from '../../generated/prisma/client.js';

type QueueEntry = Pick<
  Appointment,
  'id' | 'serialNo' | 'queuePosition' | 'status' | 'calledAt' | 'finishedAt'
>;
type QueueSession = Pick<Session, 'startsAt' | 'slotMinutes' | 'delayMinutes'>;

const MINUTE_MS = 60_000;
/** One very short or long visit should not swing everyone's estimate. */
const VISITS_NEEDED = 3;

export function inQueueOrder<T extends QueueEntry>(entries: T[]): T[] {
  return entries.toSorted(
    (a, b) => a.queuePosition.comparedTo(b.queuePosition) || a.serialNo - b.serialNo,
  );
}

/** Today's average consultation, or the planned slot length until enough people have been seen. */
export function averageMinutes(session: QueueSession, entries: QueueEntry[]): number {
  const minutes = entries.flatMap(({ status, calledAt, finishedAt }) =>
    status === 'COMPLETED' && calledAt && finishedAt
      ? [(finishedAt.getTime() - calledAt.getTime()) / MINUTE_MS]
      : [],
  );
  if (minutes.length < VISITS_NEEDED) return session.slotMinutes;
  return Math.max(1, minutes.reduce((sum, value) => sum + value, 0) / minutes.length);
}

/**
 * People ahead includes booked patients who have not arrived, because they still may.
 * Before the session starts, the time until the start is added.
 */
export function placeInQueue(
  session: QueueSession,
  entries: QueueEntry[],
  appointmentId: string,
  now = new Date(),
): { peopleAhead: number; estimatedMinutes: number } | null {
  const waiting = inQueueOrder(
    entries.filter(({ status }) => status === 'BOOKED' || status === 'CHECKED_IN'),
  );
  const peopleAhead = waiting.findIndex(({ id }) => id === appointmentId);
  if (peopleAhead === -1) return null;

  const untilStart = Math.max(0, (session.startsAt.getTime() - now.getTime()) / MINUTE_MS);
  const wait = untilStart + session.delayMinutes + peopleAhead * averageMinutes(session, entries);
  return { peopleAhead, estimatedMinutes: Math.round(wait) };
}

/** A skipped patient who returns waits for the next two patients, then is called. */
export function rejoinPosition(entries: QueueEntry[]): number | null {
  const waiting = inQueueOrder(entries.filter(({ status }) => status === 'CHECKED_IN'));
  const before = waiting[Math.min(1, waiting.length - 1)];
  if (!before) return null;
  const after = waiting[2];
  const start = before.queuePosition.toNumber();
  return after ? (start + after.queuePosition.toNumber()) / 2 : start + 0.5;
}
