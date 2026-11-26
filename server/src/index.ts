import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDatabase, disconnectDatabase, isDatabaseUp } from './db/mongo.js';
import { createSmtpMailer } from './modules/notify/mailer.js';
import { createNotifier } from './modules/notify/notifier.js';
import { ensureDefaultTemplates } from './modules/notify/templates.js';
import { startEmailWorker } from './modules/notify/worker.js';

const env = loadEnv();
const logger = createLogger(env);

try {
  await connectDatabase(env.MONGODB_URI);
  await ensureDefaultTemplates();
} catch (error) {
  logger.fatal(
    { err: error },
    'Could not connect to MongoDB. In development, run: docker compose up -d',
  );
  process.exit(1);
}

const notifier = createNotifier({ env, logger, mailer: createSmtpMailer(env) });
const stopEmailWorker = env.EMAIL_WORKER_ENABLED ? startEmailWorker(notifier, logger) : () => {};

const server = createApp({ env, logger, notifier, isDatabaseUp }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

function shutDown(signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`);
  stopEmailWorker();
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
