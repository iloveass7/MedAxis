import type { Request, RequestHandler } from 'express';
import type { Role } from '../generated/prisma/client.js';
import type { AppContext } from '../lib/context.js';
import { AppError } from '../lib/errors.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';

/** The signed-in person, read from the database on every request. */
export interface Actor {
  userId: string;
  email: string;
  emailConfirmed: boolean;
  role: Role;
  name: string;
  patientId: string | null;
  patientCode: string | null;
  staffId: string | null;
  doctorId: string | null;
  branch: { id: string; name: string } | null;
  isDeptHead: boolean;
  /** Doctors this receptionist assists. */
  assistedDoctorIds: string[];
}

declare module 'express-serve-static-core' {
  interface Request {
    actor?: Actor;
  }
}

const signInRequired = () => new AppError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');

/** Returns null unless the account exists and is active right now. */
export async function loadActor(db: AppContext['db'], userId: string): Promise<Actor | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      patient: { select: { id: true, name: true, patientCode: true } },
      staffProfile: {
        include: {
          branch: { select: { id: true, name: true } },
          doctor: { select: { id: true } },
          assists: { select: { doctorId: true } },
        },
      },
    },
  });
  if (!user || user.status !== 'ACTIVE') return null;

  const { patient, staffProfile: staff } = user;
  return {
    userId: user.id,
    email: user.email,
    // Only staff are asked to confirm their address.
    emailConfirmed: user.role === 'PATIENT' || user.emailConfirmedAt !== null,
    role: user.role,
    name: staff?.name ?? patient?.name ?? user.email,
    patientId: patient?.id ?? null,
    patientCode: patient?.patientCode ?? null,
    staffId: staff?.id ?? null,
    doctorId: staff?.doctor?.id ?? null,
    branch: staff?.branch ?? null,
    isDeptHead: staff?.isDeptHead ?? false,
    assistedDoctorIds: staff?.assists.map((assist) => assist.doctorId) ?? [],
  };
}

/**
 * Attaches the actor when a valid token is sent. Account status comes from the database,
 * so a suspended account stops working at once, even with an unexpired token.
 */
export function authenticate({ db, env }: AppContext): RequestHandler {
  return async (req, _res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (token) {
      const userId = await verifyAccessToken(token, env.JWT_SECRET);
      const actor = userId && (await loadActor(db, userId));
      if (!actor) throw signInRequired();
      req.actor = actor;
    }
    next();
  };
}

export function actorOf(req: Request): Actor {
  if (!req.actor) throw signInRequired();
  return req.actor;
}

export const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'Your account does not have access to this.');

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(actorOf(req).role)) throw forbidden();
    next();
  };
}
