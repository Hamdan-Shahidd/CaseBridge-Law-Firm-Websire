/** Empties the end-to-end database and adds the sample content and the accounts. */
import { loadEnv } from '../../server/src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../../server/src/db/mongo.js';
import '../../server/src/models.js';
import { hashPassword } from '../../server/src/modules/auth/passwords.js';
import { UserModel } from '../../server/src/modules/users/model.js';
import { seedContent } from '../../server/src/scripts/seed-content.js';
import mongoose from 'mongoose';
import { ACCOUNTS, PASSWORD, SERVER_ENV } from './env.js';

const env = loadEnv(SERVER_ENV);
const database = new URL(env.MONGODB_URI).pathname.slice(1);
// This deletes everything in the database, so it runs against nothing but a test one.
if (!database.endsWith('_e2e')) throw new Error(`Refusing to empty the database "${database}"`);

await connectDatabase(env.MONGODB_URI);
try {
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await seedContent();
  const passwordHash = await hashPassword(PASSWORD, env.BCRYPT_ROUNDS);
  for (const role of ['admin', 'staff'] as const) {
    await UserModel.create({ ...ACCOUNTS[role], role, passwordHash });
  }
  await UserModel.updateOne({ email: ACCOUNTS.lawyer.email }, { passwordHash });
} finally {
  await disconnectDatabase();
}
