import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, apiPost, setAccessToken, setSessionEndHandler } from './api';
import type { User } from './types';

interface Session {
  accessToken: string;
  user: User;
}

interface Auth {
  /** undefined while the saved session is being checked, null when signed out. */
  user: User | null | undefined;
  logIn: (email: string, password: string) => Promise<User>;
  signUpPatient: (details: object) => Promise<User>;
  logOut: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);
const SERVER_RETRY_MS = 3000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>();

  const start = useCallback(
    (session: Session) => {
      // Never show the last person's data to the next one on a shared computer.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'server-ready' });
      setAccessToken(session.accessToken);
      setUser(session.user);
      return session.user;
    },
    [queryClient],
  );

  const end = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'server-ready' });
  }, [queryClient]);

  useEffect(() => {
    setSessionEndHandler(end);
    let stopped = false;
    let timer: number | undefined;
    async function restore() {
      try {
        const session = await apiPost<Session>('/auth/refresh');
        if (!stopped) start(session);
      } catch (error) {
        if (stopped) return;
        // Only a clear "no" signs the person out. A sleeping server is asked again.
        if (error instanceof ApiError && error.status === 401) setUser(null);
        else timer = window.setTimeout(restore, SERVER_RETRY_MS);
      }
    }
    void restore();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [start, end]);

  const auth: Auth = {
    user,
    logIn: async (email, password) =>
      start(await apiPost<Session>('/auth/login', { email, password })),
    signUpPatient: async (details) =>
      start(await apiPost<Session>('/auth/signup/patient', details)),
    logOut: async () => {
      await apiPost('/auth/logout').catch(() => {});
      end();
    },
  };
  return <AuthContext value={auth}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = use(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}

/** For pages that are only shown to signed-in people. */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('useUser must be used on a signed-in page');
  return user;
}
