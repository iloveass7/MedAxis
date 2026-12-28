import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Brand } from '../../components/Brand';
import { Button, buttonClass, ErrorNote, Input, Loading } from '../../components/ui';
import { apiPost } from '../../lib/api';
import { useFormRequest } from './useFormRequest';

function AccountCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <title>{`${title} · MedAxis`}</title>
      <div className="border-outline-variant/50 bg-surface-lowest/90 w-full max-w-md rounded-2xl border p-6 shadow-xl backdrop-blur-md sm:p-8">
        <Link to="/" className="mb-6 inline-block rounded-md">
          <Brand />
        </Link>
        <h1 className="font-display mb-4 text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}

const signInLink = (
  <Link to="/login" className={buttonClass()}>
    Go to sign in
  </Link>
);

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { onSubmit, busy, error } = useFormRequest(async (form) => {
    await apiPost('/auth/forgot-password', { email: form.get('email') });
    setSent(true);
  });
  return (
    <AccountCard title="Forgot your password?">
      {sent ? (
        <div className="flex flex-col items-start gap-4" role="status">
          <p>
            If an account uses this address, we have sent a link to it. The link works for one hour.
          </p>
          {signInLink}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {error && <ErrorNote error={error} />}
          <Input label="Email" name="email" type="email" autoComplete="email" required autoFocus />
          <Button type="submit" busy={busy}>
            Send me a link
          </Button>
          <Link to="/login" className="text-primary text-center font-semibold hover:underline">
            Back to sign in
          </Link>
        </form>
      )}
    </AccountCard>
  );
}

const missingLink = new Error('This link is not complete. Open it again from the email.');

export function SetPasswordPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [done, setDone] = useState(false);
  const { onSubmit, busy, error, errorOf } = useFormRequest(async (form) => {
    if (form.get('password') !== form.get('repeat')) {
      throw new Error('The two passwords are not the same.');
    }
    await apiPost('/auth/set-password', { token, password: form.get('password') });
    setDone(true);
  });
  return (
    <AccountCard title="Choose a password">
      {done ? (
        <div className="flex flex-col items-start gap-4" role="status">
          <p>Your password is saved. Please sign in with it. Other devices were signed out.</p>
          {signInLink}
        </div>
      ) : !token ? (
        <ErrorNote error={missingLink} />
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {error && <ErrorNote error={error} />}
          <Input
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            hint="At least 8 characters"
            required
            autoFocus
            error={errorOf('password')}
          />
          <Input
            label="Repeat the password"
            name="repeat"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <Button type="submit" busy={busy}>
            Save password
          </Button>
        </form>
      )}
    </AccountCard>
  );
}

export function ConfirmEmailPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [result, setResult] = useState<'done' | Error | null>(token ? null : missingLink);
  const started = useRef(false);
  useEffect(() => {
    // The link works once, and React runs effects twice in development.
    if (started.current || !token) return;
    started.current = true;
    apiPost('/auth/confirm-email', { token }).then(
      () => setResult('done'),
      (error: Error) => setResult(error),
    );
  }, [token]);
  return (
    <AccountCard title="Confirm your email">
      {result === null && <Loading label="Checking the link" />}
      {result === 'done' && (
        <div className="flex flex-col items-start gap-4" role="status">
          <p>Thank you. Your email address is confirmed.</p>
          <a href="/" className={buttonClass()}>
            Continue
          </a>
        </div>
      )}
      {result instanceof Error && <ErrorNote error={result} />}
    </AccountCard>
  );
}
