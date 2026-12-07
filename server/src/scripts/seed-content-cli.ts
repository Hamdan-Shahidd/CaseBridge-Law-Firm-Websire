// Usage: npm run seed:content -w @casebridge/server
import { loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/mongo.js';
import '../models.js';
import { seedContent } from './seed-content.js';

const env = loadEnv();

// Made-up lawyers must never appear on a real firm's website.
if (env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
  console.error('This adds made-up sample content. It will not run in production without --force.');
  process.exit(1);
}

await connectDatabase(env.MONGODB_URI);
try {
  const added = await seedContent();
  console.log(
    `Added ${added.areas} practice areas, ${added.lawyers} lawyer profiles, ${added.articles} articles and ${added.faqs} chat questions.`,
  );
} finally {
  await disconnectDatabase();
}
