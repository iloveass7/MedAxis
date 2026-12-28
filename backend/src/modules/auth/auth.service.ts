import type { Role } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, type Transaction } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import { nextPatientCode } from '../patients/patients.service.js';
import type { PatientSignUp, StaffSignUp } from './auth.schemas.js';
import { queueConfirmation } from './account-links.service.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { createRefreshToken, hashToken } from './tokens.js';

const MAX_CERTIFICATE_BYTES = 2 * 1024 * 1024;

/** Two tabs may refresh at the same moment. The slower one is not treated as theft. */
const REUSE_GRACE_MS = 10_000;

const departmentOf: Partial<Record<Role, string>> = {
  RECEPTIONIST: 'Reception',
  LAB_TECHNICIAN: 'Laboratory',
  PATHOLOGIST: 'Laboratory',
  FINANCE: 'Finance',
};

// Checked when the email is unknown, so the reply takes as long as for a wrong password.
const dummyHash = hashPassword('no account uses this password');

const wrongLogin = () => new AppError(401, 'WRONG_LOGIN', 'The email or password is not correct.');
const sessionEnded = () => new AppError(401, 'SESSION_ENDED', 'Please sign in again.');

/** Trusts the file's first bytes, not the name or type the browser sends. */
function readCertificate(contentBase64: string): {
  file: Uint8Array<ArrayBuffer>;
  mimeType: string;
} {
  const file = new Uint8Array(Buffer.from(contentBase64, 'base64'));
  if (file.length > MAX_CERTIFICATE_BYTES) {
    throw new AppError(413, 'FILE_TOO_LARGE', 'The certificate must be 2 MB or smaller.');
  }
  const start = Buffer.from(file.subarray(0, 8)).toString('hex');
  if (start.startsWith('25504446')) return { file, mimeType: 'application/pdf' };
  if (start === '89504e470d0a1a0a') return { file, mimeType: 'image/png' };
  if (start.startsWith('ffd8ff')) return { file, mimeType: 'image/jpeg' };
  throw new AppError(400, 'FILE_TYPE', 'The certificate must be a PDF, PNG or JPEG file.');
}

async function rejectDuplicate<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(
        409,
        'ALREADY_REGISTERED',
        'An account with this email or BMDC number already exists.',
      );
    }
    throw error;
  }
}

export async function signUpPatient(ctx: AppContext, input: PatientSignUp) {
  const passwordHash = await hashPassword(input.password);
  const session = await rejectDuplicate(
    ctx.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          patient: {
            create: {
              patientCode: await nextPatientCode(tx),
              name: input.name,
              phone: input.phone,
              dateOfBirth: input.dateOfBirth,
              email: input.email,
            },
          },
        },
      });
      await recordAudit(tx, {
        actorId: user.id,
        action: 'PATIENT_REGISTERED',
        entity: 'USER',
        entityId: user.id,
      });
      await queueConfirmation(ctx, tx, user);
      return { userId: user.id, refreshToken: await createRefreshToken(tx, user.id) };
    }),
  );
  ctx.outbox.wake();
  return session;
}

export async function signUpStaff(ctx: AppContext, input: StaffSignUp): Promise<void> {
  const { db } = ctx;
  const certificate = 'certificate' in input ? input.certificate : null;
  const certificateFile = certificate && readCertificate(certificate.contentBase64);
  const branchId = 'branchId' in input ? input.branchId : null;
  if (branchId && !(await db.branch.findUnique({ where: { id: branchId } }))) {
    throw new AppError(400, 'UNKNOWN_BRANCH', 'Choose one of the listed branches.');
  }

  const passwordHash = await hashPassword(input.password);
  const departmentName = departmentOf[input.role];

  await rejectDuplicate(
    db.$transaction(async (tx) => {
      const department =
        departmentName &&
        (await tx.department.upsert({
          where: { name: departmentName },
          create: { name: departmentName },
          update: {},
        }));
      const user = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          role: input.role,
          status: 'PENDING',
          staffProfile: {
            create: {
              name: input.name,
              phone: input.phone,
              branchId,
              departmentId: department ? department.id : null,
              doctor:
                input.role === 'DOCTOR'
                  ? {
                      create: {
                        bmdcNumber: input.bmdcNumber,
                        specialty: input.specialty,
                        feePaisa: 0,
                      },
                    }
                  : undefined,
              credentials:
                certificate && certificateFile
                  ? { create: { fileName: certificate.fileName, ...certificateFile } }
                  : undefined,
            },
          },
        },
      });
      await recordAudit(tx, {
        actorId: user.id,
        branchId,
        action: 'STAFF_REGISTERED',
        entity: 'USER',
        entityId: user.id,
        after: { role: input.role, status: 'PENDING' },
      });
      await queueConfirmation(ctx, tx, user);
    }),
  );
  ctx.outbox.wake();
}

export async function logIn({ db }: AppContext, email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });
  const passwordMatches = await verifyPassword(user?.passwordHash ?? (await dummyHash), password);
  if (!user || !passwordMatches) throw wrongLogin();

  // Said only after the right password, so strangers cannot learn an account's status.
  if (user.status === 'PENDING') {
    throw new AppError(403, 'ACCOUNT_PENDING', 'An admin has not approved your account yet.');
  }
  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account is not active. Contact an admin.');
  }
  return { userId: user.id, refreshToken: await createRefreshToken(db, user.id) };
}

/** Swaps a refresh token for a new one. Using an old token again ends every session. */
export async function rotateRefreshToken({ db }: AppContext, token: string) {
  const result = await db.$transaction(async (tx) => {
    const tokenHash = hashToken(token);
    await tx.$queryRaw`SELECT id FROM refresh_tokens WHERE token_hash = ${tokenHash} FOR UPDATE`;
    const saved = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { status: true } } },
    });
    if (!saved || saved.expiresAt < new Date() || saved.user.status !== 'ACTIVE') return null;

    if (saved.revokedAt && Date.now() - saved.revokedAt.getTime() > REUSE_GRACE_MS) {
      await endAllSessions(tx, saved.userId);
      return null;
    }
    if (!saved.revokedAt) {
      await tx.refreshToken.update({ where: { id: saved.id }, data: { revokedAt: new Date() } });
    }
    return { userId: saved.userId, refreshToken: await createRefreshToken(tx, saved.userId) };
  });
  // Thrown out here, so ending the sessions above is not rolled back.
  if (!result) throw sessionEnded();
  return result;
}

/** Deleted rather than revoked, so the grace period cannot bring it back. */
export async function logOut({ db }: AppContext, token: string): Promise<void> {
  await db.refreshToken.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function endAllSessions(tx: Transaction, userId: string): Promise<void> {
  await tx.refreshToken.deleteMany({ where: { userId } });
}
