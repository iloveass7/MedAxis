import type { AppContext } from '../../lib/context.js';
import { queueReportReminders } from '../lab/lab.service.js';
import { closeForgottenSessions } from '../sessions/session-changes.service.js';
import { queueReminders, sendDueNotifications } from './notifications.service.js';

const INTERVAL_MS = 30_000;

export interface Outbox {
  /** Sends new emails now instead of at the next round. Call after the transaction commits. */
  wake: () => void;
}

export const noOutbox: Outbox = { wake: () => {} };

export function startOutbox(ctx: AppContext): Outbox {
  let running = false;
  let wokenMeanwhile = false;

  async function run(): Promise<void> {
    if (running) {
      wokenMeanwhile = true;
      return;
    }
    running = true;
    try {
      do {
        wokenMeanwhile = false;
        await sendDueNotifications(ctx);
      } while (wokenMeanwhile);
    } catch (error) {
      ctx.logger.error({ err: error }, 'Sending emails failed');
    } finally {
      running = false;
    }
  }

  async function round(): Promise<void> {
    for (const job of [closeForgottenSessions, queueReminders, queueReportReminders]) {
      await job(ctx).catch((error: unknown) =>
        ctx.logger.error({ err: error, job: job.name }, 'A background job failed'),
      );
    }
    await run();
  }

  void round();
  setInterval(() => void round(), INTERVAL_MS).unref();
  return { wake: () => void run() };
}
