import { apiPost } from '../lib/api';
import { useUser } from '../lib/auth';
import { useAction } from '../lib/useAction';
import { Button } from './ui';

export function ConfirmEmailBanner() {
  const { email, emailConfirmed } = useUser();
  const resend = useAction(() => apiPost('/auth/resend-confirmation'), {
    success: 'We sent a new link',
  });
  if (emailConfirmed) return null;
  return (
    <div className="bg-warning-container text-on-warning-container mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 print:hidden">
      <p>
        Please confirm your email. We sent a link to <strong className="break-all">{email}</strong>.
      </p>
      <Button
        size="sm"
        variant="secondary"
        busy={resend.isPending}
        disabled={resend.isSuccess}
        onClick={() => resend.mutate()}
      >
        {resend.isSuccess ? 'Sent' : 'Send it again'}
      </Button>
    </div>
  );
}
