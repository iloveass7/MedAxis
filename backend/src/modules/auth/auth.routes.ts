import express, { Router, type CookieOptions, type Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { AppContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { actorOf, loadActor } from '../../middleware/authenticate.js';
import { loginSchema, patientSignUpSchema, staffSignUpSchema } from './auth.schemas.js';
import { logIn, logOut, rotateRefreshToken, signUpPatient, signUpStaff } from './auth.service.js';
import { createAccessToken, REFRESH_TOKEN_DAYS } from './tokens.js';

const REFRESH_COOKIE = 'medaxis_refresh';
const FIFTEEN_MINUTES = 15 * 60 * 1000;

export function authRoutes(ctx: AppContext): Router {
  const router = Router();

  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: ctx.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth',
  };

  const limiter = (limit: number, keyByEmail: boolean) =>
    rateLimit({
      windowMs: FIFTEEN_MINUTES,
      limit,
      skip: () => !ctx.rateLimits,
      skipSuccessfulRequests: keyByEmail,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => {
        const ip = ipKeyGenerator(req.ip ?? '');
        return keyByEmail ? `${ip}|${String(req.body?.email).toLowerCase()}` : ip;
      },
      handler: (_req, _res, next) =>
        next(new AppError(429, 'TOO_MANY_TRIES', 'Too many tries. Please wait 15 minutes.')),
    });

  async function startSession(
    res: Response,
    session: { userId: string; refreshToken: string },
    status = 200,
  ) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...cookieOptions,
      maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
    });
    res.status(status).json({
      accessToken: await createAccessToken(session.userId, ctx.env.JWT_SECRET),
      user: await loadActor(ctx.db, session.userId),
    });
  }

  router.post('/login', limiter(100, false), limiter(10, true), async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    await startSession(res, await logIn(ctx, email, password));
  });

  router.post('/signup/patient', limiter(20, false), async (req, res) => {
    await startSession(res, await signUpPatient(ctx, patientSignUpSchema.parse(req.body)), 201);
  });

  // A 2 MB certificate grows by a third when sent as text.
  router.post(
    '/signup/staff',
    limiter(20, false),
    express.json({ limit: '3mb' }),
    async (req, res) => {
      await signUpStaff(ctx, staffSignUpSchema.parse(req.body));
      res.status(201).json({ status: 'PENDING' });
    },
  );

  router.post('/refresh', async (req, res) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    if (typeof token !== 'string') {
      throw new AppError(401, 'SESSION_ENDED', 'Please sign in again.');
    }
    await startSession(res, await rotateRefreshToken(ctx, token));
  });

  router.post('/logout', async (req, res) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    if (typeof token === 'string') await logOut(ctx, token);
    res.clearCookie(REFRESH_COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', (req, res) => {
    res.json(actorOf(req));
  });

  return router;
}
