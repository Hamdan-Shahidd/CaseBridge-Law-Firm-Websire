import cron from 'node-cron';
import type { Logger } from 'pino';
import type { Env } from '../config/env.js';
import type { Notifier } from '../modules/notify/notifier.js';
import { runDueJobs } from './run-due-jobs.js';

/** Runs the due jobs every 5 minutes while the API is awake. Returns a function that stops it. */
export function startJobsWorker(
  deps: { env: Env; notifier: Notifier },
  logger: Logger,
): () => void {
  let running = false;
  const task = cron.schedule('*/5 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const result = await runDueJobs({ ...deps, logger });
      if (result.reminders + result.hearingReminders > 0) logger.info(result, 'Ran due jobs');
    } catch (error) {
      logger.error({ err: error }, 'Due jobs failed');
    } finally {
      running = false;
    }
  });
  return () => void task.stop();
}
