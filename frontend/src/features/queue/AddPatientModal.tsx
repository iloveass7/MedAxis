import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Empty, ErrorNote, Input, Modal } from '../../components/ui';
import { ApiError, apiGet, apiPost } from '../../lib/api';
import { formatFullDate, formatSerial } from '../../lib/format';
import type { BasicPatient } from '../../lib/types';
import { useAction } from '../../lib/useAction';

/** Finds a patient from any branch, or registers a new one. */
export function PatientPicker({
  busy,
  action,
  onPick,
}: {
  busy?: boolean;
  action: string;
  onPick: (patient: BasicPatient) => void;
}) {
  const [search, setSearch] = useState('');
  const [registering, setRegistering] = useState(false);
  const term = useDeferredValue(search.trim());
  const results = useQuery({
    queryKey: ['patients', term],
    queryFn: ({ signal }) =>
      apiGet<BasicPatient[]>(`/patients?${new URLSearchParams({ search: term })}`, signal),
    enabled: term.length >= 3,
  });
  const register = useAction((details: object) => apiPost<BasicPatient>('/patients', details), {
    success: 'Patient registered',
    onSuccess: onPick,
    quiet: true,
  });
  const errorOf = (field: string) =>
    register.error instanceof ApiError
      ? register.error.details.find((detail) => detail.field === field)?.message
      : undefined;

  if (registering) {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget));
          register.mutate({ ...form, email: form.email || null });
        }}
      >
        {register.error && <ErrorNote error={register.error} />}
        <Input label="Full name" name="name" required error={errorOf('name')} />
        <Input
          label="Mobile number"
          name="phone"
          type="tel"
          placeholder="01712345678"
          hint="Family members may share one number"
          required
          error={errorOf('phone')}
        />
        <Input
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          required
          error={errorOf('dateOfBirth')}
        />
        <Input
          label="Email (optional)"
          name="email"
          type="email"
          hint="Without an email, reception phones this patient about changes"
          error={errorOf('email')}
        />
        <div className="flex justify-between gap-2">
          <Button variant="secondary" onClick={() => setRegistering(false)}>
            Back to search
          </Button>
          <Button type="submit" busy={register.isPending || busy}>
            Register and continue
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Input
        label="Find a patient"
        type="search"
        placeholder="Name, phone or patient code"
        hint="Searches every branch. Type at least 3 characters."
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        autoFocus
      />
      {results.error && <ErrorNote error={results.error} />}
      {results.data && (
        <ul className="divide-outline-variant/40 max-h-64 divide-y overflow-y-auto">
          {results.data.map((patient) => (
            <li key={patient.id} className="flex items-center justify-between gap-3 py-2.5">
              <div>
                <p className="font-semibold">{patient.name}</p>
                <p className="text-on-surface-variant text-xs">
                  {patient.patientCode} · {patient.phone} · born{' '}
                  {formatFullDate(patient.dateOfBirth)}
                </p>
              </div>
              <Button size="sm" disabled={busy} onClick={() => onPick(patient)}>
                {action}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {results.data?.length === 0 && (
        <Empty title="No patient found">Check the spelling, or register them.</Empty>
      )}
      <Button variant="secondary" onClick={() => setRegistering(true)}>
        Register a new patient
      </Button>
    </div>
  );
}

export function AddPatientModal({
  sessionId,
  title,
  onClose,
}: {
  sessionId: string;
  title: string;
  onClose: () => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [booked, setBooked] = useState<{ serialNo: number; patient: BasicPatient } | null>(null);
  const book = useAction(
    async (patient: BasicPatient) => {
      const { serialNo } = await apiPost<{ serialNo: number }>(
        `/sessions/${sessionId}/appointments`,
        { patientId: patient.id },
        idempotencyKey,
      );
      return { serialNo, patient };
    },
    { onSuccess: setBooked },
  );
  return (
    <Modal title={title} onClose={onClose}>
      {booked ? (
        <div className="text-center">
          <p className="text-on-surface-variant">{booked.patient.name} has serial</p>
          <p className="font-display text-primary my-2 text-6xl font-bold tabular-nums">
            {formatSerial(booked.serialNo)}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link
              to={`/invoices?search=${booked.patient.patientCode}`}
              className={buttonClass('secondary')}
            >
              Take payment
            </Link>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <PatientPicker
          action="Book"
          busy={book.isPending}
          onPick={(patient) => book.mutate(patient)}
        />
      )}
    </Modal>
  );
}
