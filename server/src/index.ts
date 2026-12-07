import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDatabase, disconnectDatabase, isDatabaseUp } from './db/mongo.js';
import { startJobsWorker } from './jobs/worker.js';
import { ConsultationModel } from './modules/bookings/model.js';
import { CaseModel } from './modules/cases/model.js';
import { DocumentRequestModel } from './modules/checklists/model.js';
import { ClientModel } from './modules/clients/model.js';
import { CaseDocumentModel } from './modules/documents/model.js';
import { IntakeModel } from './modules/intakes/model.js';
import { MessageModel } from './modules/messages/model.js';
import { createSmtpMailer } from './modules/notify/mailer.js';
import { createNotifier } from './modules/notify/notifier.js';
import { ensureDefaultTemplates } from './modules/notify/templates.js';
import { TaskModel } from './modules/tasks/model.js';
import { startEmailWorker } from './modules/notify/worker.js';

const env = loadEnv();
const logger = createLogger(env);

try {
  await connectDatabase(env.MONGODB_URI);
  await ensureDefaultTemplates();
  // Never take bookings before the unique index that prevents double booking exists.
  // The same for the rules that keep one client per account and one case per intake.
  await Promise.all(
    [
      ConsultationModel,
      ClientModel,
      CaseModel,
      IntakeModel,
      CaseDocumentModel,
      DocumentRequestModel,
      MessageModel,
      TaskModel,
    ].map((model) => model.init()),
  );
} catch (error) {
  logger.fatal(
    { err: error },
    'Could not connect to MongoDB. In development, run: docker compose up -d',
  );
  process.exit(1);
}

if (env.NODE_ENV === 'production' && env.STORAGE_DRIVER === 'local') {
  logger.warn('Documents are on this disk, which many hosts erase. Set STORAGE_DRIVER=s3.');
}

const notifier = createNotifier({ env, logger, mailer: createSmtpMailer(env) });
const stopEmailWorker = env.EMAIL_WORKER_ENABLED ? startEmailWorker(notifier, logger) : () => {};

const stopJobs = env.JOBS_ENABLED ? startJobsWorker({ env, notifier }, logger) : () => {};

const server = createApp({ env, logger, notifier, isDatabaseUp }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

function shutDown(signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`);
  stopEmailWorker();
  stopJobs();
  server.close(() => {
    void notifier
      .idle()
      .then(() => disconnectDatabase())
      .finally(() => process.exit(0));
  });
  // Do not hang forever on a stuck connection.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
