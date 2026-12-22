// Usage: npm run seed:demo -w @casebridge/server
import { loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/mongo.js';
import '../models.js';
import { DEFAULT_PASSWORD, SEED_LIMITS, seedDemo } from './demo/seed.js';
import { LAWYERS, TEAM } from './demo/people.js';

const env = loadEnv({ ...process.env, ...SEED_LIMITS });

// Made-up people and cases must never appear in a real firm's records.
if (env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
  console.error(
    'This adds made-up clients and cases. It will not run in production without --force.',
  );
  process.exit(1);
}

const password = process.env.DEMO_PASSWORD ?? DEFAULT_PASSWORD;
const database = new URL(env.MONGODB_URI).pathname.slice(1);
await connectDatabase(env.MONGODB_URI);
try {
  console.log(`Adding the demo firm to the database "${database}"...`);
  const result = await seedDemo({ env, password, say: (message) => console.log(`  ${message}`) });
  if (result.alreadySeeded) {
    console.log('\nThe demo firm is already here (or an earlier run stopped part way).');
    console.log('To start again, use an empty database. See docs/demo.md.');
  } else {
    console.log('\nDone.', JSON.stringify(result.counts));
    console.log('\nSign in at the web app with these accounts. All use the same password:');
    console.log(`  ${password}\n`);
    console.log(`  Admin   ${TEAM.admin.email}`);
    console.log(`  Staff   ${TEAM.clerk.email}`);
    console.log(`  Lawyer  ${LAWYERS.ayesha.email}   (also bilal, hina, usman and farah)`);
    console.log('  Client  muhammad.aslam@demo.example.test   (documents to send, messages)');
  }
} finally {
  await disconnectDatabase();
}
