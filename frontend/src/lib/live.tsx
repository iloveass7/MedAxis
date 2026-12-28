import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiGet, getAccessToken } from './api';
import { useAuth } from './auth';
import { refreshData } from './refresh';

/** The open connection, or null while there is none. */
const LiveContext = createContext<Socket | null>(null);

/** The socket goes straight to the API, because the web host does not pass sockets on. */
const socketUrl: string = import.meta.env.VITE_SOCKET_URL || window.location.origin;

/**
 * Keeps one connection open. The server only says that something changed, and the pages
 * then load it again through the API. Reconnecting also reloads, to catch missed changes.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.userId;
  const sessionKnown = user !== undefined;
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    if (!sessionKnown) return;
    const connection = io(socketUrl, {
      auth: (send) => send({ token: getAccessToken() ?? undefined }),
    });
    let retryTimer: number | undefined;
    const reload = () => void refreshData(queryClient);

    connection.on('connect', () => {
      setSocket(connection);
      reload();
    });
    connection.on('changed', reload);
    connection.on('disconnect', () => setSocket(null));
    connection.on('connect_error', () => {
      // After a refusal the socket stops trying. Any API call renews an expired token.
      if (connection.active) return;
      retryTimer = window.setTimeout(() => {
        void apiGet('/auth/me')
          .catch(() => {})
          .finally(() => connection.connect());
      }, 3000);
    });

    return () => {
      window.clearTimeout(retryTimer);
      connection.close();
      setSocket(null);
    };
  }, [queryClient, sessionKnown, userId]);

  return <LiveContext value={socket}>{children}</LiveContext>;
}

/** Follows the given sessions while the page is open. Returns whether updates are live. */
export function useLiveSessions(sessionIds: string[]): boolean {
  const socket = use(LiveContext);
  const key = sessionIds.join();
  useEffect(() => {
    if (!socket) return;
    socket.emit('watch', key ? key.split(',') : []);
    return () => {
      socket.emit('watch', []);
    };
  }, [socket, key]);
  return socket !== null;
}

/** A safety net for when the live connection is blocked. */
export const LIVE_BACKUP_MS = 20_000;
