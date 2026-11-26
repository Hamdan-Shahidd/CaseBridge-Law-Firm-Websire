// Usage: npm run seed:admin -w @casebridge/server -- --name "Firm Owner" --email owner@example.com
import { parseArgs } from 'node:util';
import { createUserRequestSchema } from '@casebridge/shared';
import { loadEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { connectDatabase, disconnectDatabase } from '../db/mongo.js';
import { createSmtpMailer } from '../modules/notify/mailer.js';
import { createNotifier } from '../modules/notify/notifier.js';
import { seedAdmin } from './seed-admin.js';

const { values } = parseArgs({
  options: { name: { type: 'string' }, email: { type: 'string' } },
});

const parsed = createUserRequestSchema
  .pick({ name: true, email: true })
  .safeParse({ name: values.name, email: values.email });
if (!parsed.success) {
  console.error(
    'Usage: npm run seed:admin -w @casebridge/server -- --name "Full Name" --email you@example.com',
  );
  process.exit(1);
}

const env = loadEnv();
const logger = createLogger(env);
const notifier = createNotifier({ env, logger, mailer: createSmtpMailer(env) });

await connectDatabase(env.MONGODB_URI);
try {
  const { link } = await seedAdmin(parsed.data, { env, notifier });
  await notifier.idle();
  console.log(`Admin created. An invite email was sent to ${parsed.data.email}.`);
  console.log(`If it does not arrive, open this link within 7 days to set the password:\n${link}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
