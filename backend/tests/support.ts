import { randomInt, randomUUID } from 'node:crypto';
import { pino } from 'pino';
import request from 'supertest';
import { loadEnv } from '../src/config/env.js';
import type { Role, UserStatus } from '../src/generated/prisma/client.js';
import type { AppContext } from '../src/lib/context.js';
import { createApp } from '../src/app.js';
import { createAccessToken } from '../src/modules/auth/tokens.js';
import { nextPatientCode } from '../src/modules/patients/patients.service.js';
import { createTestDatabase, testDatabaseUrl } from './test-database.js';

export const db = createTestDatabase();
export const logger = pino({ level: 'silent' });
export const env = loadEnv({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl(),
  JWT_SECRET: 'only-used-by-the-automated-tests',
});
export const ctx: AppContext = { db, logger, env, rateLimits: false };
export const app = createApp(ctx);

export const uniqueEmail = () => `${randomUUID()}@example.test`;
export const uniquePhone = () => `017${randomInt(10_000_000, 99_999_999)}`;

export const createBranch = () =>
  db.branch.create({ data: { name: randomUUID(), latitude: 23.7, longitude: 90.4 } });

type StaffRole = Exclude<Role, 'PATIENT'>;
interface StaffOptions {
  branchId?: string;
  status?: UserStatus;
  isDeptHead?: boolean;
  assists?: string[];
}

/** Creates an account straight in the database and returns a client signed in as that person. */
export async function createStaff(role: StaffRole, options: StaffOptions = {}) {
  const user = await db.user.create({
    data: {
      email: uniqueEmail(),
      passwordHash: 'not-used',
      role,
      status: options.status ?? 'ACTIVE',
      staffProfile: {
        create: {
          name: `Test ${role}`,
          branchId: options.branchId,
          isDeptHead: options.isDeptHead,
          doctor:
            role === 'DOCTOR'
              ? {
                  create: {
                    bmdcNumber: randomUUID(),
                    specialty: 'Cardiology',
                    feePaisa: 120_000,
                  },
                }
              : undefined,
          assists: { create: options.assists?.map((doctorId) => ({ doctorId })) },
        },
      },
    },
    include: { staffProfile: { include: { doctor: true } } },
  });
  return {
    userId: user.id,
    email: user.email,
    staffId: user.staffProfile!.id,
    doctorId: user.staffProfile!.doctor?.id ?? '',
    api: await signedInApi(user.id),
  };
}

export async function createPatient({ login = true }: { login?: boolean } = {}) {
  const email = login ? uniqueEmail() : null;
  const patient = await db.patient.create({
    data: {
      patientCode: await nextPatientCode(db),
      name: 'Test Patient',
      phone: uniquePhone(),
      dateOfBirth: new Date('1990-01-01'),
      email,
      user: email
        ? { create: { email, passwordHash: 'not-used', role: 'PATIENT', status: 'ACTIVE' } }
        : undefined,
    },
  });
  return {
    patientId: patient.id,
    userId: patient.userId ?? '',
    email,
    phone: patient.phone,
    api: await signedInApi(patient.userId ?? randomUUID()),
  };
}

async function signedInApi(userId: string) {
  const token = await createAccessToken(userId, env.JWT_SECRET);
  const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string) =>
    request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`);
  return {
    get: send('get'),
    post: send('post'),
    put: send('put'),
    patch: send('patch'),
    delete: send('delete'),
  };
}
export type Api = Awaited<ReturnType<typeof signedInApi>>;
