import type { Env } from '../../config/env.js';

export interface Email {
  to: string;
  subject: string;
  body: string;
}

/** Throws when the email was not accepted. */
export type Mailer = (email: Email) => Promise<void>;

/** Addresses here always fail, to show retries and the phone list on a demo site. */
const FAILING_DOMAIN = '@bounce.example';

const simulatedMailer: Mailer = async ({ to }) => {
  if (to.endsWith(FAILING_DOMAIN)) throw new Error('Simulated failure: mailbox does not exist');
};

function brevoMailer(apiKey: string, from: string): Mailer {
  return async ({ to, subject, body }) => {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { email: from, name: 'MedAxis' },
        to: [{ email: to }],
        subject,
        textContent: body,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // The reply may repeat the address, so only its status is kept.
    if (!response.ok) throw new Error(`Email service answered ${response.status}`);
  };
}

export function createMailer(env: Env): Mailer {
  return env.EMAIL_MODE === 'brevo'
    ? brevoMailer(env.BREVO_API_KEY, env.EMAIL_FROM)
    : simulatedMailer;
}
