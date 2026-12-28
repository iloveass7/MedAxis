import { Button, Modal, TextArea } from './ui';

/** Asks why before a change that affects other people. The reason goes to the audit log. */
export function ReasonModal({
  title,
  message,
  confirm,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  message?: string;
  confirm: string;
  busy: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(String(new FormData(event.currentTarget).get('reason')));
        }}
      >
        {message && <p className="text-on-surface-variant">{message}</p>}
        <TextArea label="Reason" name="reason" minLength={3} maxLength={500} required autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button type="submit" variant="danger" busy={busy}>
            {confirm}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
