import type { Transaction } from '../../lib/prisma.js';

export interface Availability {
  placesLeft: number;
  /** The serial the next booking would get, or null when the session is full. */
  nextSerial: number | null;
}

/**
 * A free serial is one without an active appointment that the queue has not reached yet.
 * A cancelled serial can therefore be booked again, until a later patient has been called.
 */
export async function findAvailability(
  tx: Transaction,
  sessionIds: string[],
): Promise<Map<string, Availability>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await tx.$queryRaw<
    { id: string; places_left: number; next_serial: number | null }[]
  >`
    SELECT s.id, count(free.serial)::int AS places_left, min(free.serial)::int AS next_serial
    FROM sessions s
    LEFT JOIN LATERAL (
      SELECT serial
      FROM generate_series(
        1 + coalesce(
          (SELECT max(serial_no) FROM appointments
           WHERE session_id = s.id AND called_at IS NOT NULL),
          0),
        s.capacity
      ) AS serial
      WHERE NOT EXISTS (
        SELECT 1 FROM appointments
        WHERE session_id = s.id AND serial_no = serial AND status <> 'CANCELLED'
      )
    ) AS free ON true
    WHERE s.id = ANY(${sessionIds}::uuid[])
    GROUP BY s.id`;
  return new Map(
    rows.map((row) => [row.id, { placesLeft: row.places_left, nextSerial: row.next_serial }]),
  );
}
