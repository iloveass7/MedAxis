import type { Database } from '../../lib/prisma.js';
import { formatDhaka } from '../../lib/dhaka-time.js';

interface Entry {
  entity: string;
  entityId: string;
}

const key = ({ entity, entityId }: Entry) => `${entity}:${entityId}`;
const serial = (serialNo: number) => `Serial #${String(serialNo).padStart(2, '0')}`;

/**
 * Turns record IDs into something a person recognises, such as "INV-9006". Patients appear
 * by code only, because laboratory staff read these too.
 */
export async function describeRecords(
  db: Database,
  entries: Entry[],
): Promise<(entry: Entry) => string | null> {
  const ids = (entity: string) => ({
    id: { in: entries.filter((entry) => entry.entity === entity).map(({ entityId }) => entityId) },
  });
  const doctorName = { doctor: { select: { staff: { select: { name: true } } } } } as const;

  const [appointments, sessions, invoices, tests, orders, patients, doctors, notices, staff] =
    await Promise.all([
      db.appointment.findMany({
        where: ids('APPOINTMENT'),
        select: { id: true, serialNo: true, session: { select: doctorName } },
      }),
      db.session.findMany({
        where: ids('SESSION'),
        select: { id: true, startsAt: true, ...doctorName },
      }),
      db.invoice.findMany({ where: ids('INVOICE'), select: { id: true, number: true } }),
      db.labOrderItem.findMany({
        where: ids('LAB_TEST'),
        select: {
          id: true,
          test: { select: { name: true } },
          order: { select: { patient: { select: { patientCode: true } } } },
        },
      }),
      db.labOrder.findMany({
        where: ids('LAB_ORDER'),
        select: { id: true, patient: { select: { patientCode: true } } },
      }),
      db.patient.findMany({ where: ids('PATIENT'), select: { id: true, patientCode: true } }),
      db.doctor.findMany({
        where: ids('DOCTOR'),
        select: { id: true, staff: { select: { name: true } } },
      }),
      db.notification.findMany({
        where: ids('NOTIFICATION'),
        select: { id: true, patient: { select: { patientCode: true } } },
      }),
      db.user.findMany({
        where: ids('USER'),
        select: {
          id: true,
          staffProfile: { select: { name: true } },
          patient: { select: { patientCode: true } },
        },
      }),
    ]);

  const labels = new Map<string, string | null | undefined>([
    ...appointments.map(
      (row) =>
        [
          `APPOINTMENT:${row.id}`,
          `${serial(row.serialNo)}, ${row.session.doctor.staff.name}`,
        ] as const,
    ),
    ...sessions.map(
      (row) =>
        [`SESSION:${row.id}`, `${row.doctor.staff.name}, ${formatDhaka(row.startsAt)}`] as const,
    ),
    ...invoices.map((row) => [`INVOICE:${row.id}`, row.number] as const),
    ...tests.map(
      (row) =>
        [`LAB_TEST:${row.id}`, `${row.test.name}, ${row.order.patient.patientCode}`] as const,
    ),
    ...orders.map((row) => [`LAB_ORDER:${row.id}`, row.patient.patientCode] as const),
    ...patients.map((row) => [`PATIENT:${row.id}`, row.patientCode] as const),
    ...doctors.map((row) => [`DOCTOR:${row.id}`, row.staff.name] as const),
    ...notices.map((row) => [`NOTIFICATION:${row.id}`, row.patient?.patientCode] as const),
    ...staff.map(
      (row) => [`USER:${row.id}`, row.staffProfile?.name ?? row.patient?.patientCode] as const,
    ),
  ]);
  return (entry) => labels.get(key(entry)) ?? null;
}
