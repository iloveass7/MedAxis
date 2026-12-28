import { useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/api';

/** Runs a form's request, keeping its busy state and error next to the form. */
export function useFormRequest(send: (form: FormData) => Promise<unknown>) {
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
