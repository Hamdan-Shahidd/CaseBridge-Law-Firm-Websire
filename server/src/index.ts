import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDatabase, disconnectDatabase, isDatabaseUp } from './db/mongo.js';

const env = loadEnv();
const logger = createLogger(env);

try {
  await connectDatabase(env.MONGODB_URI);
} catch (error) {
  logger.fatal(
    { err: error },
    'Could not connect to MongoDB. In development, run: docker compose up -d',
  );
  process.exit(1);
}

const server = createApp({ env, logger, isDatabaseUp }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

function shutDown(signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`);
  server.close(() => {
    void disconnectDatabase().finally(() => process.exit(0));
  });
  // Do not hang forever on a stuck connection.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
