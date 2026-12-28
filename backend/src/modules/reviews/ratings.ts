import type { Transaction } from '../../lib/prisma.js';

export interface Rating {
  average: number;
  count: number;
}

export async function findRatings(
  tx: Transaction,
  doctorIds: string[],
): Promise<Map<string, Rating>> {
  if (doctorIds.length === 0) return new Map();
  const rows = await tx.$queryRaw<{ doctor_id: string; average: number; count: number }[]>`
    SELECT s.doctor_id, round(avg(r.rating), 1)::float8 AS average, count(*)::int AS count
    FROM reviews r
    JOIN appointments a ON a.id = r.appointment_id
    JOIN sessions s ON s.id = a.session_id
    WHERE s.doctor_id = ANY(${doctorIds}::uuid[])
    GROUP BY s.doctor_id`;
  return new Map(rows.map(({ doctor_id, ...rating }) => [doctor_id, rating]));
}
