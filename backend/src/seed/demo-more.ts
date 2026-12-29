import { randomUUID } from 'node:crypto';
import type { AppointmentStatus, Gender, Prisma, Role } from '../generated/prisma/client.js';
import type { AppContext } from '../lib/context.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../lib/dhaka-time.js';
import type { Transaction } from '../lib/prisma.js';
import { hashPassword } from '../modules/auth/passwords.js';
import { nextPatientCode } from '../modules/patients/patients.service.js';
import { DEMO_PASSWORD } from './demo.js';
import { historyNames, numbers } from './demo-history.js';

const moreStaff: [login: string, name: string, role: Role, branch: string, department: string][] = [
  ['reception.uttara', 'Sumaiya Haque', 'RECEPTIONIST', 'Uttara Hub', 'Reception'],
  ['lab.gulshan', 'Arif Chowdhury', 'LAB_TECHNICIAN', 'Gulshan Diagnostic', 'Laboratory'],
  ['pathologist.gulshan', 'Dr. Rezaul Kabir', 'PATHOLOGIST', 'Gulshan Diagnostic', 'Laboratory'],
  ['finance.gulshan', 'Mahbub Alam', 'FINANCE', 'Gulshan Diagnostic', 'Finance'],
  ['lab.uttara', 'Nipa Sarkar', 'LAB_TECHNICIAN', 'Uttara Hub', 'Laboratory'],
  ['pathologist.uttara', 'Dr. Shahana Parvin', 'PATHOLOGIST', 'Uttara Hub', 'Laboratory'],
  ['finance.uttara', 'Imtiaz Karim', 'FINANCE', 'Uttara Hub', 'Finance'],
];
const heads: Role[] = ['RECEPTIONIST', 'PATHOLOGIST', 'FINANCE'];

const abouts: Record<string, string> = {
  'BMDC-41209':
    'Cares for adults with chest pain, high blood pressure and heart rhythm problems. Explains each test before ordering it, and plans follow-up visits around your week.',
  'BMDC-38914':
    'Sees adults with fever, diabetes, thyroid and long-term conditions. A good first visit when you are not sure which specialist you need.',
  'BMDC-50211':
    'Looks after newborns, children and teenagers, including vaccination advice, growth checks and common infections. Parents are welcome to bring a list of questions.',
  'BMDC-44718':
    'Treats joint, back and sports injuries. Starts with exercise and medicine, and discusses surgery only when it is needed.',
  'BMDC-47302':
    'Treats acne, eczema, hair loss and skin allergies. Please bring the creams and medicines you already use.',
  'BMDC-39655':
    'Sees patients with headaches, epilepsy, stroke recovery and nerve pain. Please bring earlier scans and reports to the first visit.',
};

/** Fictional patients. Those with an email name get emails, but cannot sign in. */
const people: [
  name: string,
  gender: Gender,
  born: string,
  blood: string,
  emailName: string | null,
][] = [
  ['Afsana Mim', 'FEMALE', '1996-02-11', 'B+', 'afsana'],
  ['Zahid Hasan', 'MALE', '1981-07-23', 'O+', 'zahid'],
  ['Rokeya Khatun', 'FEMALE', '1957-12-02', 'A+', null],
  ['Shafiqul Islam', 'MALE', '1969-04-17', 'AB+', 'shafiqul'],
  ['Tahmina Akhter', 'FEMALE', '1988-09-30', 'O-', 'tahmina'],
  ['Imran Kabir', 'MALE', '1993-01-08', 'B+', 'imran.kabir'],
  ['Nasrin Sultana', 'FEMALE', '1976-06-21', 'A-', null],
  ['Arman Hossain', 'MALE', '2001-10-14', 'O+', 'arman'],
  ['Sabina Yeasmin', 'FEMALE', '1984-03-27', 'B-', 'sabina'],
  ['Delwar Hossain', 'MALE', '1962-08-05', 'A+', null],
  ['Maliha Tabassum', 'FEMALE', '2016-05-19', 'O+', 'maliha.family'],
  ['Rakib Hasan', 'MALE', '1990-11-11', 'AB-', 'rakib'],
  ['Hosne Ara', 'FEMALE', '1954-02-25', 'B+', null],
  ['Tanvir Rahman', 'MALE', '1987-12-19', 'O+', 'tanvir.rahman'],
  ['Lamia Islam', 'FEMALE', '1999-04-03', 'A+', 'lamia'],
  ['Mizanur Rahman', 'MALE', '1972-09-09', 'B+', 'mizanur'],
  ['Sharmin Nahar', 'FEMALE', '1991-07-07', 'O+', 'sharmin'],
  ['Yusuf Ali', 'MALE', '1949-01-15', 'A+', null],
  ['Raisa Anjum', 'FEMALE', '2019-03-22', 'B+', 'raisa.family'],
  ['Kazi Nazmul', 'MALE', '1979-05-28', 'O-', 'nazmul'],
  ['Bilkis Banu', 'FEMALE', '1966-10-31', 'AB+', null],
  ['Fahim Shahriar', 'MALE', '1997-08-18', 'B+', 'fahim'],
  ['Mousumi Paul', 'FEMALE', '1986-01-26', 'A+', 'mousumi'],
  ['Saiful Alam', 'MALE', '1975-11-04', 'O+', 'saiful'],
];
export const extraPatientNames = people.map(([name]) => name);

const areas = ['Dhanmondi', 'Mohammadpur', 'Gulshan', 'Banani', 'Uttara', 'Mirpur', 'Badda'];

async function addPeople(tx: Transaction): Promise<void> {
  const missing = [];
  for (const row of moreStaff) {
    const email = `${row[0]}@medaxis.example`;
    if (!(await tx.user.findUnique({ where: { email } }))) missing.push({ email, row });
  }
  if (missing.length > 0) {
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const doctors = await tx.doctor.findMany({
      where: { bmdcNumber: { in: Object.keys(abouts) } },
      select: { id: true },
    });
    for (const { email, row } of missing) {
      const [, name, role, branch, department] = row;
      await tx.user.create({
        data: {
          email,
          passwordHash,
          emailConfirmedAt: new Date(),
          role,
          status: 'ACTIVE',
          staffProfile: {
            create: {
              name,
              isDeptHead: heads.includes(role),
              branch: { connect: { name: branch } },
              department: { connect: { name: department } },
              assists:
                role === 'RECEPTIONIST'
                  ? { create: doctors.map(({ id }) => ({ doctorId: id })) }
                  : undefined,
            },
          },
        },
      });
    }
  }

  // Only the short text from the first version is replaced, never a doctor's own words.
  for (const [bmdcNumber, about] of Object.entries(abouts)) {
    await tx.doctor.updateMany({
      where: { bmdcNumber, about: { startsWith: 'Consultant in ' } },
      data: { about },
    });
  }

  const known = new Set(
    (
      await tx.patient.findMany({
        where: { name: { in: extraPatientNames } },
        select: { name: true },
      })
    ).map(({ name }) => name),
  );
  for (const [index, [name, gender, born, bloodGroup, emailName]] of people.entries()) {
    if (known.has(name)) continue;
    await tx.patient.create({
      data: {
        patientCode: await nextPatientCode(tx),
        name,
        gender,
        bloodGroup,
        phone: `017${String(20_000_000 + index * 311_713).slice(0, 8)}`,
        dateOfBirth: new Date(born),
        email: emailName && `${emailName}@medaxis.example`,
        address: `House ${12 + index}, ${areas[index % areas.length]}, Dhaka`,
        createdAt: new Date(Date.now() - (3 + index * 1.7) * DAY_MS),
      },
    });
  }
}

const demoDoctor = { bmdcNumber: { in: Object.keys(abouts) } };
const OLDEST_DAY = 42;
/** The first two weeks back come from seedHistory. */
const NEWEST_DAY = 15;

const comments = [
  'The estimated time was almost exact.',
  'Clear advice and no hurry.',
  'I got the report on my phone the same evening.',
  null,
  'Waited longer than expected, but the doctor was very good.',
  'The reception staff helped my father a lot.',
  null,
  'Booking took less than a minute.',
];

/** Four more weeks of visits and six weeks of finished lab tests, for charts and ratings. */
async function addOlderHistory(tx: Transaction): Promise<void> {
  const today = dhakaTime(dhakaDay(new Date()));
  const before = (daysAgo: number) => new Date(today.getTime() - daysAgo * DAY_MS);
  const alreadyThere = await tx.session.count({
    where: { doctor: demoDoctor, startsAt: { lt: before(NEWEST_DAY) } },
  });
  if (alreadyThere > 0) return;

  const [templates, walkIns, regulars, cashier] = await Promise.all([
    tx.session.findMany({
      where: {
        doctor: demoDoctor,
        startsAt: { gte: today, lt: new Date(today.getTime() + DAY_MS) },
      },
      include: { doctor: { include: { staff: true } } },
      orderBy: { startsAt: 'asc' },
    }),
    tx.patient.findMany({
      where: { userId: null, name: { in: [...extraPatientNames, ...historyNames] } },
      orderBy: { patientCode: 'asc' },
    }),
    tx.patient.findMany({
      where: { email: { in: ['patient@medaxis.example', 'patient2@medaxis.example'] } },
      orderBy: { email: 'asc' },
    }),
    tx.user.findUniqueOrThrow({ where: { email: 'reception@medaxis.example' } }),
  ]);
  const next = numbers(20_261_115);
  const sessions = [];
  const appointments = [];
  const reviews = [];
  const invoices: (Omit<Prisma.InvoiceCreateManyInput, 'number'> & { id: string })[] = [];
  const invoiceItems: Prisma.InvoiceItemCreateManyInput[] = [];
  const payments: Prisma.PaymentCreateManyInput[] = [];

  const bill = (
    patientId: string,
    branchId: string,
    at: Date,
    item: { description: string; amountPaisa: number; appointmentId?: string; labItemId?: string },
  ) => {
    const id = randomUUID();
    invoices.push({ id, patientId, branchId, createdAt: at });
    invoiceItems.push({ invoiceId: id, ...item });
    payments.push({
      invoiceId: id,
      type: 'PAYMENT' as const,
      amountPaisa: item.amountPaisa,
      idempotencyKey: randomUUID(),
      recordedBy: cashier.id,
      createdAt: at,
    });
  };

  for (let daysAgo = OLDEST_DAY; daysAgo > NEWEST_DAY; daysAgo--) {
    for (const [position, template] of templates.entries()) {
      const startsAt = new Date(template.startsAt.getTime() - daysAgo * DAY_MS);
      const cancelled = next(24) === 0;
      const sessionId = randomUUID();
      sessions.push({
        id: sessionId,
        doctorId: template.doctorId,
        branchId: template.branchId,
        room: template.room,
        startsAt,
        endsAt: new Date(template.endsAt.getTime() - daysAgo * DAY_MS),
        slotMinutes: template.slotMinutes,
        capacity: template.capacity,
        status: cancelled ? ('CANCELLED' as const) : ('COMPLETED' as const),
      });
      if (cancelled) continue;

      const patientIds: string[] = [];
      // The two patients who can sign in visit now and then, like anyone else.
      if (position === daysAgo % 5 && daysAgo % 6 === 2 && regulars[0]) {
        patientIds.push(regulars[0].id);
      }
      if (position === 1 && daysAgo % 9 === 4 && regulars[1]) patientIds.push(regulars[1].id);
      const first = next(walkIns.length);
      const visits = 3 + next(6);
      for (let index = 0; index < visits; index++) {
        patientIds.push(walkIns[(first + index) % walkIns.length]!.id);
      }
      for (const [index, patientId] of patientIds.entries()) {
        const id = randomUUID();
        const absent = index > 0 && next(11) === 0;
        const status: AppointmentStatus = absent ? 'NO_SHOW' : 'COMPLETED';
        const calledAt = new Date(
          startsAt.getTime() + (index * template.slotMinutes + 3 + next(10)) * 60_000,
        );
        const finishedAt = new Date(calledAt.getTime() + (7 + next(8)) * 60_000);
        appointments.push({
          id,
          sessionId,
          patientId,
          serialNo: index + 1,
          queuePosition: index + 1,
          status,
          idempotencyKey: randomUUID(),
          checkedInAt: absent ? null : new Date(calledAt.getTime() - (6 + next(25)) * 60_000),
          calledAt: absent ? null : calledAt,
          finishedAt: absent ? null : finishedAt,
          createdAt: new Date(startsAt.getTime() - DAY_MS),
        });
        if (absent) continue;
        bill(patientId, template.branchId, finishedAt, {
          description: `Consultation, ${template.doctor.staff.name}`,
          amountPaisa: template.doctor.feePaisa,
          appointmentId: id,
        });
        if (next(3) === 0) {
          reviews.push({
            appointmentId: id,
            rating: next(4) === 0 ? 3 : 4 + next(2),
            comment: comments[next(comments.length)],
            createdAt: finishedAt,
          });
        }
      }
    }
  }

  const [branches, tests, labStaff] = await Promise.all([
    tx.branch.findMany({ orderBy: { name: 'asc' } }),
    tx.labTest.findMany({ where: { name: { in: Object.keys(resultRanges) } } }),
    tx.user.findMany({
      where: { role: { in: ['LAB_TECHNICIAN', 'PATHOLOGIST'] }, status: 'ACTIVE' },
      include: { staffProfile: true },
    }),
  ]);
  const orders = [];
  const items = [];
  const samples = [];
  const results = [];
  const events = [];
  for (let daysAgo = OLDEST_DAY; daysAgo >= 1; daysAgo--) {
    for (const branch of branches) {
      const memberOf = (role: Role) =>
        labStaff.find((user) => user.role === role && user.staffProfile?.branchId === branch.id);
      const technician = memberOf('LAB_TECHNICIAN');
      const pathologist = memberOf('PATHOLOGIST');
      if (!technician || !pathologist) continue;
      for (let count = 1 + next(3); count > 0; count--) {
        const isRegular = count === 1 && daysAgo % 10 === 5 && branch.name === 'Dhanmondi Main';
        const patientId =
          isRegular && regulars[0] ? regulars[0].id : walkIns[next(walkIns.length)]!.id;
        const test = tests[next(tests.length)]!;
        const orderedAt = new Date(before(daysAgo).getTime() + (9 * 60 + next(300)) * 60_000);
        const after = (minutes: number) => new Date(orderedAt.getTime() + minutes * 60_000);
        const orderId = randomUUID();
        const itemId = randomUUID();
        const approvedAt = after(150 + next(240));
        const handedOverAt = new Date(approvedAt.getTime() + (20 + next(90)) * 60_000);
        orders.push({
          id: orderId,
          patientId,
          branchId: branch.id,
          createdBy: cashier.id,
          idempotencyKey: randomUUID(),
          createdAt: orderedAt,
        });
        items.push({
          id: itemId,
          orderId,
          testId: test.id,
          stage: 'DELIVERED' as const,
          version: 6,
          handedOverAt,
          handedOverBy: cashier.id,
          updatedAt: handedOverAt,
        });
        samples.push({
          itemId,
          barcode: `LAB-H${String(samples.length + 1).padStart(5, '0')}`,
          createdAt: after(12),
        });
        const values = Object.fromEntries(
          Object.entries(resultRanges[test.name]!).map(([key, [low, high, digits]]) => [
            key,
            Number((low + ((high - low) * next(100)) / 100).toFixed(digits)),
          ]),
        );
        results.push({
          itemId,
          version: 1,
          values,
          fields: test.fields as object,
          enteredBy: technician.id,
          approvedBy: pathologist.id,
          approvedAt,
          createdAt: after(110),
        });
        events.push(
          { itemId, toStage: 'ORDERED' as const, actorId: cashier.id, createdAt: orderedAt },
          {
            itemId,
            fromStage: 'ORDERED' as const,
            toStage: 'SAMPLE_COLLECTED' as const,
            actorId: technician.id,
            createdAt: after(12),
          },
          {
            itemId,
            fromStage: 'SAMPLE_COLLECTED' as const,
            toStage: 'PROCESSING' as const,
            actorId: technician.id,
            createdAt: after(35),
          },
          {
            itemId,
            fromStage: 'PROCESSING' as const,
            toStage: 'RESULT_ENTERED' as const,
            actorId: technician.id,
            createdAt: after(110),
          },
          {
            itemId,
            fromStage: 'RESULT_ENTERED' as const,
            toStage: 'APPROVED' as const,
            actorId: pathologist.id,
            createdAt: approvedAt,
          },
          {
            itemId,
            fromStage: 'APPROVED' as const,
            toStage: 'DELIVERED' as const,
            actorId: cashier.id,
            createdAt: handedOverAt,
          },
        );
        bill(patientId, branch.id, orderedAt, {
          description: test.name,
          amountPaisa: test.pricePaisa,
          labItemId: itemId,
        });
      }
    }
  }

  await tx.session.createMany({ data: sessions });
  await tx.appointment.createMany({ data: appointments });
  await tx.review.createMany({ data: reviews });
  await tx.labOrder.createMany({ data: orders });
  await tx.labOrderItem.createMany({ data: items });
  await tx.sample.createMany({ data: samples });
  await tx.labResult.createMany({ data: results });
  await tx.labEvent.createMany({ data: events });
  const numbersTaken = await tx.$queryRaw<{ number: bigint }[]>`
    SELECT nextval('invoice_number_seq') AS number FROM generate_series(1, ${invoices.length}::int)`;
  await tx.invoice.createMany({
    data: invoices.map((invoice, index) => ({
      ...invoice,
      number: `INV-${numbersTaken[index]!.number}`,
    })),
  });
  await tx.invoiceItem.createMany({ data: invoiceItems });
  await tx.payment.createMany({ data: payments });
}

/** Believable results for each demo test: lowest, highest and decimals. */
export const resultRanges: Record<string, Record<string, [number, number, number]>> = {
  'Complete Blood Count (CBC)': {
    hemoglobin: [10.5, 16, 1],
    wbc: [4.2, 12, 1],
    platelets: [160, 420, 0],
  },
  'Lipid Profile': {
    cholesterol: [150, 245, 0],
    ldl: [80, 165, 0],
    hdl: [34, 62, 0],
    triglycerides: [90, 210, 0],
  },
  HbA1c: { hba1c: [4.8, 8.1, 1] },
  'Fasting Blood Sugar': { glucose: [4.1, 8.4, 1] },
  'Serum Creatinine': { creatinine: [0.6, 1.5, 1] },
};

/** Safe to run at every start: each part is added only when it is missing. */
export async function seedMore({ db, logger }: AppContext): Promise<void> {
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261228)`;
      await addPeople(tx);
      await addOlderHistory(tx);
    },
    { timeout: 180_000, maxWait: 20_000 },
  );
  logger.info('Demo people and history are complete');
}
