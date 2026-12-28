import { randomBytes, randomUUID } from 'node:crypto';
import type { AccountTokenPurpose } from '../../generated/prisma/client.js';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, type Transaction } from '../../lib/prisma.js';
import type { Actor } from '../../middleware/authenticate.js';
import { recordAudit } from '../audit/audit.service.js';
import { messages } from '../notifications/notifications.messages.js';
import { queueAccountEmail } from '../notifications/notifications.service.js';
import { endAllSessions } from './auth.service.js';
import { hashPassword } from './passwords.js';
import { hashToken } from './tokens.js';

const HOUR_MS = 60 * 60 * 1000;
const RESET_LIFETIME_MS = HOUR_MS;
const INVITATION_LIFETIME_MS = 72 * HOUR_MS;
const CONFIRMATION_LIFETIME_MS = 72 * HOUR_MS;

const badLink = () =>
  new AppError(400, 'BAD_LINK', 'This link has expired or was already used. Ask for a new one.');

/** The token follows a #, which browsers never send to a server, so it stays out of logs. */
async function createLink(
  ctx: AppContext,
  tx: Transaction,
  userId: string,
  purpose: AccountTokenPurpose,
  lifetimeMs: number,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  // Only the newest link works.
  await tx.accountToken.deleteMany({ where: { userId, purpose, usedAt: null } });
  await tx.accountToken.create({
    data: {
      userId,
      purpose,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + lifetimeMs),
    },
  });
  const page = purpose === 'SET_PASSWORD' ? 'set-password' : 'confirm-email';
  return `${ctx.env.WEB_ORIGIN}/${page}#${token}`;
}

/** Marks a link as used and returns its owner. Works once, even when sent twice at once. */
async function redeem(
  tx: Transaction,
  token: string,
  purpose: AccountTokenPurpose,
): Promise<string> {
  const tokenHash = hashToken(token);
  const { count } = await tx.accountToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count === 0) throw badLink();
  return (await tx.accountToken.findUniqueOrThrow({ where: { tokenHash } })).userId;
}

export async function requestPasswordReset(ctx: AppContext, email: string): Promise<void> {
  const user = await ctx.db.user.findUnique({ where: { email } });
  if (!user || user.status !== 'ACTIVE') return;
  await ctx.db.$transaction(async (tx) => {
    const link = await createLink(ctx, tx, user.id, 'SET_PASSWORD', RESET_LIFETIME_MS);
    await queueAccountEmail(tx, user, 'PASSWORD_RESET', messages.passwordReset(link));
  });
  ctx.outbox.wake();
}

export async function setPassword(ctx: AppContext, token: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const userId = await ctx.db.$transaction(async (tx) => {
    const userId = await redeem(tx, token, 'SET_PASSWORD');
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.status !== 'ACTIVE') throw badLink();
    await tx.user.update({
      where: { id: userId },
      // The link reached this address, which also confirms it.
      data: { passwordHash, emailConfirmedAt: user.emailConfirmedAt ?? new Date() },
    });
    // Whoever knew the old password is signed out everywhere.
    await endAllSessions(tx, userId);
    await recordAudit(tx, {
      actorId: userId,
      action: 'PASSWORD_CHANGED',
      entity: 'USER',
      entityId: userId,
    });
    return userId;
  });
  ctx.realtime.disconnectUser(userId);
}

export async function queueConfirmation(
  ctx: AppContext,
  tx: Transaction,
  user: { id: string; email: string },
): Promise<void> {
  const link = await createLink(ctx, tx, user.id, 'CONFIRM_EMAIL', CONFIRMATION_LIFETIME_MS);
  await queueAccountEmail(tx, user, 'EMAIL_CONFIRMATION', messages.confirmEmail(link));
}

export async function resendConfirmation(ctx: AppContext, actor: Actor): Promise<void> {
  if (actor.emailConfirmed) return;
  await ctx.db.$transaction((tx) =>
    queueConfirmation(ctx, tx, { id: actor.userId, email: actor.email }),
  );
  ctx.outbox.wake();
}

export async function confirmEmail(ctx: AppContext, token: string): Promise<void> {
  await ctx.db.$transaction(async (tx) => {
    const userId = await redeem(tx, token, 'CONFIRM_EMAIL');
    await tx.user.update({ where: { id: userId }, data: { emailConfirmedAt: new Date() } });
    await recordAudit(tx, {
      actorId: userId,
      action: 'EMAIL_CONFIRMED',
      entity: 'USER',
      entityId: userId,
    });
  });
}

/** Creates another admin, who chooses a password through an emailed link. */
export async function inviteAdmin(
  ctx: AppContext,
  actor: Actor,
  { name, email }: { name: string; email: string },
): Promise<void> {
  // Nobody knows this password. It only keeps the account closed until the link is used.
  const passwordHash = await hashPassword(randomUUID());
  try {
    await ctx.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          role: 'ADMIN',
          status: 'ACTIVE',
          staffProfile: { create: { name } },
        },
      });
      const link = await createLink(ctx, tx, user.id, 'SET_PASSWORD', INVITATION_LIFETIME_MS);
      await queueAccountEmail(tx, user, 'ADMIN_INVITED', messages.adminInvited(name, link));
      await recordAudit(tx, {
        actorId: actor.userId,
        action: 'ADMIN_INVITED',
        entity: 'USER',
        entityId: user.id,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'ALREADY_REGISTERED', 'An account with this email already exists.');
    }
    throw error;
  }
  ctx.outbox.wake();
}

/**
 * Opens a new, empty installation. Does nothing once any admin exists, so leaving the
 * settings in place cannot create or change an account later.
 */
export async function createFirstAdmin({ db, env, logger }: AppContext): Promise<void> {
  const { INITIAL_ADMIN_EMAIL: email, INITIAL_ADMIN_PASSWORD: password } = env;
  if (!email || !password) return;
  if ((await db.user.count({ where: { role: 'ADMIN' } })) > 0) return;

  const passwordHash = await hashPassword(password);
  const created = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261229)`;
    if ((await tx.user.count({ where: { role: 'ADMIN' } })) > 0) return false;
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        role: 'ADMIN',
        status: 'ACTIVE',
        emailConfirmedAt: new Date(),
        staffProfile: { create: { name: 'Administrator' } },
      },
    });
    await recordAudit(tx, {
      actorId: null,
      action: 'FIRST_ADMIN_CREATED',
      entity: 'USER',
      entityId: user.id,
    });
    return true;
  });
  if (created) logger.info('First admin created. Remove INITIAL_ADMIN_PASSWORD from the settings.');
}
