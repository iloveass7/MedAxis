import { Prisma } from '../../generated/prisma/client.js';
import type { Database } from '../../lib/prisma.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../../lib/dhaka-time.js';

export interface DashboardFilter {
  /** First and last Dhaka day, both included. */
  from: string;
  to: string;
  branchId?: string;
}

interface DayRow {
  day: string;
  completed: number;
  no_shows: number;
  collected: number;
}
interface BranchRow {
  id: string;
  name: string;
  completed: number;
  no_shows: number;
  wait_minutes: number | null;
  collected: number;
  reports: number;
}
interface DoctorRow {
  id: string;
  name: string;
  specialty: string;
  completed: number;
  sessions: number;
  cancelled: number;
  delays: number;
  rating: number | null;
  reviews: number;
}

/**
 * Every figure is counted from the records when asked, so the dashboard always agrees with
 * the pages staff use. At much higher volume these would move to a summary table.
 */
export async function readDashboard(db: Database, { from, to, branchId }: DashboardFilter) {
  const start = dhakaTime(from);
  const end = new Date(dhakaTime(to).getTime() + DAY_MS);
  const today = dhakaTime(dhakaDay(new Date()));
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const inBranch = (column: Prisma.Sql) =>
    branchId ? Prisma.sql`AND ${column} = ${branchId}::uuid` : Prisma.empty;

  const [days, branches, doctors, [lab], [patients], [now]] = await Promise.all([
    db.$queryRaw<DayRow[]>`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
             coalesce(v.completed, 0)::int AS completed,
             coalesce(v.no_shows, 0)::int AS no_shows,
             coalesce(m.collected, 0)::float8 AS collected
      FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS d(day)
      LEFT JOIN (
        SELECT (s.starts_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
               count(*) FILTER (WHERE a.status = 'COMPLETED') AS completed,
               count(*) FILTER (WHERE a.status = 'NO_SHOW') AS no_shows
        FROM appointments a JOIN sessions s ON s.id = a.session_id
        WHERE s.starts_at >= ${start} AND s.starts_at < ${end} ${inBranch(Prisma.sql`s.branch_id`)}
        GROUP BY 1
      ) v ON v.day = d.day::date
      LEFT JOIN (
        SELECT (p.created_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
               sum(CASE p.type WHEN 'PAYMENT' THEN p.amount_paisa ELSE -p.amount_paisa END) AS collected
        FROM payments p JOIN invoices i ON i.id = p.invoice_id
        WHERE p.created_at >= ${start} AND p.created_at < ${end} ${inBranch(Prisma.sql`i.branch_id`)}
        GROUP BY 1
      ) m ON m.day = d.day::date
      ORDER BY d.day`,
    db.$queryRaw<BranchRow[]>`
      SELECT b.id, b.name,
             coalesce(v.completed, 0)::int AS completed,
             coalesce(v.no_shows, 0)::int AS no_shows,
             round(v.wait_minutes)::int AS wait_minutes,
             coalesce(m.collected, 0)::float8 AS collected,
             coalesce(l.reports, 0)::int AS reports
      FROM branches b
      LEFT JOIN (
        SELECT s.branch_id,
               count(*) FILTER (WHERE a.status = 'COMPLETED') AS completed,
               count(*) FILTER (WHERE a.status = 'NO_SHOW') AS no_shows,
               -- Someone who arrives before the session starts is not waiting for the doctor yet.
               avg(extract(epoch FROM a.called_at - greatest(a.checked_in_at, s.starts_at)) / 60)
                 FILTER (WHERE a.status = 'COMPLETED'
                           AND a.called_at >= greatest(a.checked_in_at, s.starts_at)) AS wait_minutes
        FROM appointments a JOIN sessions s ON s.id = a.session_id
        WHERE s.starts_at >= ${start} AND s.starts_at < ${end}
        GROUP BY 1
      ) v ON v.branch_id = b.id
      LEFT JOIN (
        SELECT i.branch_id,
               sum(CASE p.type WHEN 'PAYMENT' THEN p.amount_paisa ELSE -p.amount_paisa END) AS collected
        FROM payments p JOIN invoices i ON i.id = p.invoice_id
        WHERE p.created_at >= ${start} AND p.created_at < ${end}
        GROUP BY 1
      ) m ON m.branch_id = b.id
      LEFT JOIN (
        SELECT o.branch_id, count(DISTINCT r.item_id) AS reports
        FROM lab_results r
        JOIN lab_order_items it ON it.id = r.item_id
        JOIN lab_orders o ON o.id = it.order_id
        WHERE r.approved_at >= ${start} AND r.approved_at < ${end}
        GROUP BY 1
      ) l ON l.branch_id = b.id
      WHERE true ${inBranch(Prisma.sql`b.id`)}
      ORDER BY b.name`,
    db.$queryRaw<DoctorRow[]>`
      SELECT d.id, p.name, d.specialty,
             coalesce(v.completed, 0)::int AS completed,
             coalesce(se.sessions, 0)::int AS sessions,
             coalesce(se.cancelled, 0)::int AS cancelled,
             coalesce(se.delays, 0)::int AS delays,
             r.rating::float8 AS rating,
             coalesce(r.reviews, 0)::int AS reviews
      FROM doctors d
      JOIN staff_profiles p ON p.id = d.staff_id
      JOIN users u ON u.id = p.user_id AND u.status = 'ACTIVE'
      LEFT JOIN (
        SELECT s.doctor_id,
               count(*) AS sessions,
               count(*) FILTER (WHERE s.status = 'CANCELLED') AS cancelled,
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM audit_logs al
                 WHERE al.entity = 'SESSION' AND al.entity_id = s.id AND al.action = 'SESSION_DELAYED'
               )) AS delays
        FROM sessions s
        WHERE s.starts_at >= ${start} AND s.starts_at < ${end} ${inBranch(Prisma.sql`s.branch_id`)}
        GROUP BY 1
      ) se ON se.doctor_id = d.id
      LEFT JOIN (
        SELECT s.doctor_id, count(*) AS completed
        FROM appointments a JOIN sessions s ON s.id = a.session_id
        WHERE a.status = 'COMPLETED'
          AND s.starts_at >= ${start} AND s.starts_at < ${end} ${inBranch(Prisma.sql`s.branch_id`)}
        GROUP BY 1
      ) v ON v.doctor_id = d.id
      LEFT JOIN (
        SELECT s.doctor_id, round(avg(rv.rating), 1) AS rating, count(*) AS reviews
        FROM reviews rv
        JOIN appointments a ON a.id = rv.appointment_id
        JOIN sessions s ON s.id = a.session_id
        WHERE s.starts_at >= ${start} AND s.starts_at < ${end} ${inBranch(Prisma.sql`s.branch_id`)}
        GROUP BY 1
      ) r ON r.doctor_id = d.id
      WHERE se.sessions > 0
      ORDER BY completed DESC, p.name`,
    db.$queryRaw<{ ordered: number; approved: number; pending: number; hours: number | null }[]>`
      SELECT
        (SELECT count(*)::int FROM lab_order_items it JOIN lab_orders o ON o.id = it.order_id
         WHERE o.created_at >= ${start} AND o.created_at < ${end} ${inBranch(Prisma.sql`o.branch_id`)}) AS ordered,
        (SELECT count(*)::int FROM lab_order_items it JOIN lab_orders o ON o.id = it.order_id
         WHERE it.stage NOT IN ('APPROVED', 'DELIVERED') ${inBranch(Prisma.sql`o.branch_id`)}) AS pending,
        count(*)::int AS approved,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY first.hours))::numeric, 1)::float8 AS hours
      FROM (
        SELECT extract(epoch FROM min(r.approved_at) - o.created_at) / 3600 AS hours
        FROM lab_results r
        JOIN lab_order_items it ON it.id = r.item_id
        JOIN lab_orders o ON o.id = it.order_id
        WHERE r.approved_at IS NOT NULL ${inBranch(Prisma.sql`o.branch_id`)}
        GROUP BY it.id, o.created_at
        HAVING min(r.approved_at) >= ${start} AND min(r.approved_at) < ${end}
      ) AS first`,
    db.$queryRaw<{ seen: number; returning: number; registered: number }[]>`
      SELECT
        count(*)::int AS seen,
        count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM appointments a2 JOIN sessions s2 ON s2.id = a2.session_id
          WHERE a2.patient_id = v.patient_id AND a2.status = 'COMPLETED' AND s2.starts_at < v.first_visit
        ))::int AS returning,
        (SELECT count(*)::int FROM patients WHERE created_at >= ${start} AND created_at < ${end}) AS registered
      FROM (
        SELECT a.patient_id, min(s.starts_at) AS first_visit
        FROM appointments a JOIN sessions s ON s.id = a.session_id
        WHERE a.status = 'COMPLETED'
          AND s.starts_at >= ${start} AND s.starts_at < ${end} ${inBranch(Prisma.sql`s.branch_id`)}
        GROUP BY 1
      ) AS v`,
    db.$queryRaw<{ waiting: number; expected: number; seen: number; sessions: number }[]>`
      SELECT
        count(a.id) FILTER (WHERE a.status = 'CHECKED_IN')::int AS waiting,
        count(a.id) FILTER (WHERE a.status = 'BOOKED')::int AS expected,
        count(a.id) FILTER (WHERE a.status = 'COMPLETED')::int AS seen,
        count(DISTINCT s.id) FILTER (WHERE s.status = 'IN_PROGRESS')::int AS sessions
      FROM sessions s LEFT JOIN appointments a ON a.session_id = s.id
      WHERE s.starts_at >= ${today} AND s.starts_at < ${tomorrow} ${inBranch(Prisma.sql`s.branch_id`)}`,
  ]);

  return {
    now: now!,
    patients: patients!,
    lab: {
      ordered: lab!.ordered,
      approved: lab!.approved,
      pending: lab!.pending,
      medianHours: lab!.hours,
    },
    days: days.map(({ day, completed, no_shows, collected }) => ({
      day,
      completed,
      noShows: no_shows,
      collectedPaisa: collected,
    })),
    branches: branches.map(({ no_shows, wait_minutes, collected, ...branch }) => ({
      ...branch,
      noShows: no_shows,
      averageWaitMinutes: wait_minutes,
      collectedPaisa: collected,
    })),
    doctors,
  };
}
