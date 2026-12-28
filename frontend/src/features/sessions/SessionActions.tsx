import { useState } from 'react';
import { ReasonModal } from '../../components/ReasonModal';
import { Button, Input, Modal } from '../../components/ui';
import { apiPost } from '../../lib/api';
import { useAction } from '../../lib/useAction';

/** Announce a delay or cancel. Both tell every waiting patient. */
export function SessionActions({
  session,
  size,
}: {
  session: { id: string; booked: number };
  size?: 'sm' | 'md';
}) {
  const [open, setOpen] = useState<'delay' | 'cancel' | null>(null);
  const close = () => setOpen(null);
  const delay = useAction((details: object) => apiPost(`/sessions/${session.id}/delay`, details), {
    success: 'Delay announced',
    onSuccess: close,
  });
  const cancel = useAction(
    (reason: string) => apiPost(`/sessions/${session.id}/cancel`, { reason }),
    { success: 'Session cancelled and patients told', onSuccess: close },
  );

  return (
    <>
      <Button variant="secondary" size={size} onClick={() => setOpen('delay')}>
        Running late
      </Button>
      <Button
        variant="secondary"
        size={size}
        className="text-error"
        onClick={() => setOpen('cancel')}
      >
        Cancel session
      </Button>

      {open === 'delay' && (
        <Modal title="Announce a delay" onClose={close}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              delay.mutate({
                delayMinutes: Number(form.get('delayMinutes')),
                reason: form.get('reason'),
              });
            }}
          >
            <Input
              label="Minutes late"
              name="delayMinutes"
              type="number"
              min={5}
              max={240}
              defaultValue={15}
              required
              autoFocus
            />
            <Input
              label="Reason"
              name="reason"
              minLength={3}
              hint="Kept in the audit log. Patients do not see it."
              required
            />
            <Button type="submit" busy={delay.isPending}>
              Tell waiting patients
            </Button>
          </form>
        </Modal>
      )}
      {open === 'cancel' && (
        <ReasonModal
          title="Cancel this session?"
          message={`${session.booked === 1 ? '1 appointment' : `${session.booked} appointments`} will be cancelled and the patients told, with the doctor's other dates. This cannot be undone. The reason is kept in the audit log and not shown to patients.`}
          confirm="Cancel session"
          busy={cancel.isPending}
          onConfirm={(reason) => cancel.mutate(reason)}
          onClose={close}
        />
      )}
    </>
  );
}
