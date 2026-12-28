import type { Role, UserStatus } from '../generated/prisma/client.js';
import type { AppContext } from '../lib/context.js';
import type { Transaction } from '../lib/prisma.js';
import { DAY_MS, dhakaDay, dhakaTime } from '../lib/dhaka-time.js';
import { hashPassword } from '../modules/auth/passwords.js';
import { nextPatientCode } from '../modules/patients/patients.service.js';

/** Published in the README on purpose. Every person here is fictional. */
export const DEMO_PASSWORD = 'MedAxis-demo-2026';

const branches = [
  {
    name: 'Dhanmondi Main',
    address: 'Road 7/A, Dhanmondi, Dhaka',
    latitude: 23.7461,
    longitude: 90.3742,
  },
  {
    name: 'Gulshan Diagnostic',
    address: 'Gulshan Avenue, Dhaka',
    latitude: 23.7925,
    longitude: 90.4078,
  },
  { name: 'Uttara Hub', address: 'Sector 7, Uttara, Dhaka', latitude: 23.8759, longitude: 90.3795 },
];

const doctors = [
  ['nusrat', 'Dr. Nusrat Jahan', 'Cardiology', 'BMDC-41209', 1200],
  ['tanvir', 'Dr. Tanvir Ahmed', 'Internal Medicine', 'BMDC-38914', 1000],
  ['samira', 'Dr. Samira Karim', 'Pediatrics', 'BMDC-50211', 900],
  ['mahmudul', 'Dr. Mahmudul Hasan', 'Orthopedics', 'BMDC-44718', 1100],
  ['farzana', 'Dr. Farzana Yasmin', 'Dermatology', 'BMDC-47302', 950],
  ['ashraful', 'Dr. Ashraful Islam', 'Neurology', 'BMDC-39655', 1300],
] as const;

const staff: [
  email: string,
  name: string,
  role: Role,
  branch: number,
  department: string,
  head: boolean,
  status: UserStatus,
][] = [
  ['reception', 'Tanjila Akter', 'RECEPTIONIST', 0, 'Reception', true, 'ACTIVE'],
  ['reception.gulshan', 'Kamrul Hasan', 'RECEPTIONIST', 1, 'Reception', true, 'ACTIVE'],
  ['lab', 'Sajib Hossain', 'LAB_TECHNICIAN', 0, 'Laboratory', false, 'ACTIVE'],
  ['pathologist', 'Dr. Tasnim Ara', 'PATHOLOGIST', 0, 'Laboratory', true, 'ACTIVE'],
  ['finance', 'Nafisa Chowdhury', 'FINANCE', 0, 'Finance', true, 'ACTIVE'],
  ['mehedi', 'Mehedi Hasan', 'LAB_TECHNICIAN', 2, 'Laboratory', false, 'PENDING'],
];

/** Patients with an email name can sign in. The others are walk-ins. */
const patients: [login: string | null, name: string, phone: string, born: string][] = [
  ['patient', 'Farhana Rahman', '01711884422', '1992-08-14'],
  ['patient2', 'Rafiqul Islam', '01819223344', '1985-03-02'],
  ['patient3', 'Nadia Chowdhury', '01912667788', '1998-11-23'],
  [null, 'Salma Begum', '01715882910', '1960-05-19'],
  [null, 'Tariqul Alam', '01611450987', '1974-01-30'],
  [null, 'Ayaan Rahman', '01711884422', '2019-06-08'],
];

const demoEmail = (name: string) => `${name}@medaxis.example`;

async function seedPeople(tx: Transaction, passwordHash: string): Promise<void> {
  const emailConfirmedAt = new Date();
  const branchIds: string[] = [];
  for (const data of branches) branchIds.push((await tx.branch.create({ data })).id);

  const departmentIds = new Map<string, string>();
  for (const name of ['Reception', 'Laboratory', 'Finance']) {
    const department = await tx.department.upsert({
      where: { name },
      create: { name },
      update: {},
    });
    departmentIds.set(name, department.id);
  }

  await tx.user.create({
    data: {
      email: demoEmail('admin'),
      passwordHash,
      emailConfirmedAt,
      role: 'ADMIN',
      status: 'ACTIVE',
      staffProfile: { create: { name: 'Tariq Mahmud' } },
    },
  });

  const doctorUser = (login: string, name: string, status: UserStatus) => ({
    email: demoEmail(login),
    passwordHash,
    emailConfirmedAt,
    role: 'DOCTOR' as const,
    status,
    name,
  });
  const doctorIds: string[] = [];
  for (const [login, fullName, specialty, bmdcNumber, feeTaka] of doctors) {
    const { name, ...user } = doctorUser(login, fullName, 'ACTIVE');
    const created = await tx.user.create({
      data: {
        ...user,
        staffProfile: {
          create: {
            name,
            doctor: {
              create: {
                specialty,
                bmdcNumber,
                feePaisa: feeTaka * 100,
                about: `Consultant in ${specialty.toLowerCase()} at MedAxis.`,
              },
            },
          },
        },
      },
      include: { staffProfile: { include: { doctor: true } } },
    });
    doctorIds.push(created.staffProfile!.doctor!.id);
  }
  const { name: pendingName, ...pendingUser } = doctorUser('imran', 'Dr. Imran Hossain', 'PENDING');
  await tx.user.create({
    data: {
      ...pendingUser,
      staffProfile: {
        create: {
          name: pendingName,
          doctor: { create: { specialty: 'Neurology', bmdcNumber: 'BMDC-55102', feePaisa: 0 } },
        },
      },
    },
  });

  for (const [login, name, role, branch, department, isDeptHead, status] of staff) {
    await tx.user.create({
      data: {
        email: demoEmail(login),
        passwordHash,
        emailConfirmedAt,
        role,
        status,
        staffProfile: {
          create: {
            name,
            isDeptHead,
            branchId: branchIds[branch],
            departmentId: departmentIds.get(department),
            assists:
              role === 'RECEPTIONIST'
                ? { create: doctorIds.map((doctorId) => ({ doctorId })) }
                : undefined,
          },
        },
      },
    });
  }

  for (const [login, name, phone, born] of patients) {
    const email = login && demoEmail(login);
    await tx.patient.create({
      data: {
        patientCode: await nextPatientCode(tx),
        name,
        phone,
        dateOfBirth: new Date(born),
        email,
        user: email
          ? { create: { email, passwordHash, emailConfirmedAt, role: 'PATIENT', status: 'ACTIVE' } }
          : undefined,
      },
    });
  }
}

const field = (
  key: string,
  label: string,
  unit: string,
  min: number | null,
  max: number | null,
) => ({
  key,
  label,
  unit,
  min,
  max,
});

const labTests = [
  {
    name: 'Complete Blood Count (CBC)',
    pricePaisa: 60_000,
    fields: [
      field('hemoglobin', 'Hemoglobin', 'g/dL', 12, 16.5),
      field('wbc', 'White blood cells', '×10⁹/L', 4, 11),
      field('platelets', 'Platelets', '×10⁹/L', 150, 450),
    ],
  },
  {
    name: 'Lipid Profile',
    pricePaisa: 140_000,
    fields: [
      field('cholesterol', 'Total cholesterol', 'mg/dL', null, 200),
      field('ldl', 'LDL cholesterol', 'mg/dL', null, 130),
      field('hdl', 'HDL cholesterol', 'mg/dL', 40, null),
      field('triglycerides', 'Triglycerides', 'mg/dL', null, 150),
    ],
  },
  { name: 'HbA1c', pricePaisa: 90_000, fields: [field('hba1c', 'HbA1c', '%', 4, 5.6)] },
  {
    name: 'Fasting Blood Sugar',
    pricePaisa: 20_000,
    fields: [field('glucose', 'Glucose', 'mmol/L', 3.9, 5.5)],
  },
  {
    name: 'Serum Creatinine',
    pricePaisa: 45_000,
    fields: [field('creatinine', 'Creatinine', 'mg/dL', 0.6, 1.3)],
  },
];

/** Doctor (by BMDC number), branch, room, start hour, end hour, minutes each, places. */
const timetable: [string, string, string, number, number, number, number][] = [
  // Open all day, so the live queue can be tried at any time.
  ['BMDC-41209', 'Dhanmondi Main', '304', 8, 23, 15, 50],
  ['BMDC-50211', 'Dhanmondi Main', '108', 16, 20, 12, 20],
  ['BMDC-44718', 'Dhanmondi Main', '211', 10, 14, 15, 16],
  ['BMDC-38914', 'Gulshan Diagnostic', '202', 9, 13, 15, 16],
  ['BMDC-47302', 'Gulshan Diagnostic', '104', 17, 21, 15, 16],
  ['BMDC-39655', 'Uttara Hub', '302', 11, 15, 20, 12],
];

/** Fills any day from today to a week ahead on which a demo doctor has no session yet. */
async function seedSessions(tx: Transaction): Promise<void> {
  const now = new Date();
  for (const [
    bmdcNumber,
    branchName,
    room,
    startHour,
    endHour,
    slotMinutes,
    capacity,
  ] of timetable) {
    const [doctor, branch] = await Promise.all([
      tx.doctor.findUnique({ where: { bmdcNumber } }),
      tx.branch.findUnique({ where: { name: branchName } }),
    ]);
    if (!doctor || !branch) continue;
    const planned = await tx.session.findMany({
      where: { doctorId: doctor.id, startsAt: { gte: dhakaTime(dhakaDay(now)) } },
      select: { startsAt: true },
    });
    const busyDays = new Set(planned.map(({ startsAt }) => dhakaDay(startsAt)));
    for (let offset = 0; offset <= 7; offset++) {
      const day = dhakaDay(new Date(now.getTime() + offset * DAY_MS));
      if (busyDays.has(day)) continue;
      await tx.session.create({
        data: {
          doctorId: doctor.id,
          branchId: branch.id,
          room,
          startsAt: dhakaTime(day, startHour),
          endsAt: dhakaTime(day, endHour),
          slotMinutes,
          capacity,
        },
      });
    }
  }
}

/** Safe to run often: people are created once, and only missing sessions are added. */
export async function seedDemo({ db, logger }: AppContext): Promise<void> {
  await db.$transaction(
    async (tx) => {
      // Two servers may start together during a deploy.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261228)`;
      if (!(await tx.user.findUnique({ where: { email: demoEmail('admin') } }))) {
        await seedPeople(tx, await hashPassword(DEMO_PASSWORD));
        logger.info('Demo people created');
      }
      await tx.labTest.createMany({ data: labTests, skipDuplicates: true });
      await seedSessions(tx);
    },
    { timeout: 60_000 },
  );
}
