import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { homePath } from '../../components/AppShell';
import { Brand } from '../../components/Brand';
import { Button, ErrorNote, Input, Select } from '../../components/ui';
import { ApiError, apiGet, apiPost } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { roleNames, type Branch, type Role } from '../../lib/types';

type AccountType = Exclude<Role, 'ADMIN'>;
const accountTypes: AccountType[] = [
  'PATIENT',
  'DOCTOR',
  'RECEPTIONIST',
  'LAB_TECHNICIAN',
  'PATHOLOGIST',
  'FINANCE',
];
const needsCertificate: AccountType[] = ['DOCTOR', 'LAB_TECHNICIAN', 'PATHOLOGIST'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

/** Runs a form's request, keeping its busy state and error next to the form. */
function useFormRequest(send: (form: FormData) => Promise<unknown>) {
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await send(form);
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }
  const errorOf = (field: string) =>
    error instanceof ApiError
      ? error.details.find((detail) => detail.field === field)?.message
      : undefined;
  return { onSubmit, busy, error, errorOf };
}

function SignInForm() {
  const { logIn } = useAuth();
  const { onSubmit, busy, error } = useFormRequest((form) =>
    logIn(String(form.get('email')), String(form.get('password'))),
  );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && <ErrorNote error={error} />}
      <Input label="Email" name="email" type="email" autoComplete="email" required />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Button type="submit" busy={busy}>
        Sign in
      </Button>
    </form>
  );
}

function CreateAccountForm({ onPending }: { onPending: () => void }) {
  const { signUpPatient } = useAuth();
  const [role, setRole] = useState<AccountType>('PATIENT');
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });

  const { onSubmit, busy, error, errorOf } = useFormRequest(async (form) => {
    const { certificate, ...details } = Object.fromEntries(form);
    if (role === 'PATIENT') return signUpPatient(details);
    if (certificate instanceof File) {
      if (certificate.size > MAX_FILE_BYTES) {
        throw new Error('The certificate must be 2 MB or smaller.');
      }
      Object.assign(details, {
        certificate: { fileName: certificate.name, contentBase64: await toBase64(certificate) },
      });
    }
    await apiPost('/auth/signup/staff', details);
    onPending();
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && <ErrorNote error={error} />}
      <Select
        label="Account type"
        name="role"
        value={role}
        onChange={(event) => setRole(event.target.value as AccountType)}
        hint={role === 'PATIENT' ? undefined : 'An admin must approve this account first.'}
      >
        {accountTypes.map((type) => (
          <option key={type} value={type}>
            {roleNames[type]}
          </option>
        ))}
      </Select>
      <Input label="Full name" name="name" autoComplete="name" required error={errorOf('name')} />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        error={errorOf('email')}
      />
      <Input
        label="Mobile number"
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="01712345678"
        required
        error={errorOf('phone')}
      />
      {role === 'PATIENT' && (
        <Input
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          required
          error={errorOf('dateOfBirth')}
        />
      )}
      {role === 'DOCTOR' && (
        <>
          <Input
            label="BMDC registration number"
            name="bmdcNumber"
            required
            error={errorOf('bmdcNumber')}
          />
          <Input
            label="Specialty"
            name="specialty"
            placeholder="Cardiology"
            required
            error={errorOf('specialty')}
          />
        </>
      )}
      {role !== 'PATIENT' && role !== 'DOCTOR' && (
        <Select label="Branch" name="branchId" required defaultValue="">
          <option value="" disabled>
            Choose a branch
          </option>
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
      )}
      {needsCertificate.includes(role) && (
        <Input
          label="Certificate"
          name="certificate"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          hint="PDF, PNG or JPEG, up to 2 MB"
          required
        />
      )}
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters"
        required
        error={errorOf('password')}
      />
      <Button type="submit" busy={busy}>
        Create account
      </Button>
    </form>
  );
}

export function LoginPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState<'sign-in' | 'create' | 'pending'>('sign-in');

  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? homePath(user.role)} replace />;
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <title>Sign in · MedAxis</title>
      <div className="border-outline-variant/50 bg-surface-lowest/90 w-full max-w-md rounded-2xl border p-6 shadow-xl backdrop-blur-md sm:p-8">
        <Link to="/" className="mb-6 inline-block rounded-md">
          <Brand />
        </Link>
        <h1 className="sr-only">Sign in or create an account</h1>

        {mode === 'pending' ? (
          <div className="flex flex-col gap-4">
            <h2 className="font-display text-xl font-semibold">Waiting for approval</h2>
            <p className="text-on-surface-variant">
              Your account was created. You can sign in once an admin has checked your details.
            </p>
            <Button variant="secondary" onClick={() => setMode('sign-in')}>
              Back to sign in
            </Button>
          </div>
        ) : (
          <>
            <div className="bg-surface-low mb-6 grid grid-cols-2 rounded-lg p-1">
              {(['sign-in', 'create'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={mode === option}
                  onClick={() => setMode(option)}
                  className="text-on-surface-variant aria-pressed:bg-surface-lowest aria-pressed:text-on-surface cursor-pointer rounded-md px-3 py-2 text-xs font-semibold aria-pressed:shadow-sm"
                >
                  {option === 'sign-in' ? 'Sign in' : 'Create account'}
                </button>
              ))}
            </div>
            {mode === 'sign-in' ? (
              <SignInForm />
            ) : (
              <CreateAccountForm onPending={() => setMode('pending')} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
