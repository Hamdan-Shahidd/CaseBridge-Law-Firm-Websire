import cron from 'node-cron';
import type { Logger } from 'pino';
import type { Notifier } from './notifier.js';

/** Retries unsent email once a minute. Returns a function that stops it. */
export function startEmailWorker(notifier: Notifier, logger: Logger): () => void {
  let running = false;
  const task = cron.schedule('* * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const attempted = await notifier.processOutbox();
      if (attempted > 0) logger.info({ attempted }, 'Retried queued email');
    } catch (error) {
      logger.error({ err: error }, 'Email retry job failed');
    } finally {
      running = false;
    }
  });
  return () => void task.stop();
}
