import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { loadActor } from '../middleware/authenticate.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import type { Database } from './prisma.js';

/**
 * Tells browsers that something changed, never what it changed to. They then ask the API,
 * which checks access as usual, so a live connection cannot leak data.
 */
export interface Realtime {
  changed: (...rooms: string[]) => void;
  disconnectUser: (userId: string) => void;
}

export const sessionRoom = (sessionId: string) => `session:${sessionId}`;
export const branchRoom = (branchId: string) => `branch:${branchId}`;
export const userRoom = (userId: string) => `user:${userId}`;

export const noRealtime: Realtime = { changed: () => {}, disconnectUser: () => {} };

const MAX_WATCHED_SESSIONS = 20;
const watchSchema = z.array(z.uuid()).max(MAX_WATCHED_SESSIONS);

export function startRealtime(server: HttpServer, db: Database, env: Env): Realtime {
  const io = new Server(server, { cors: { origin: env.WEB_ORIGIN } });

  // Signing in is optional: the waiting-room screen follows a queue without an account.
  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string') return next();
    verifyAccessToken(token, env.JWT_SECRET)
      .then((userId) => (userId ? loadActor(db, userId) : null))
      .then(async (actor) => {
        if (!actor) return next(new Error('SIGN_IN_REQUIRED'));
        await socket.join(userRoom(actor.userId));
        if (actor.branch) await socket.join(branchRoom(actor.branch.id));
        next();
      })
      .catch(() => next(new Error('UNAVAILABLE')));
  });

  io.on('connection', (socket) => {
    // Replaces the sessions this browser follows.
    socket.on('watch', (input: unknown) => {
      const sessionIds = watchSchema.safeParse(input);
      if (!sessionIds.success) return;
      for (const room of socket.rooms) {
        if (room.startsWith('session:')) void socket.leave(room);
      }
      void socket.join(sessionIds.data.map(sessionRoom));
    });
  });

  return {
    changed: (...rooms) => {
      io.to(rooms).emit('changed');
    },
    disconnectUser: (userId) => {
      io.in(userRoom(userId)).disconnectSockets(true);
    },
  };
}
