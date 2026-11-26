import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import '../db/mongo.js';
import '../models.js';

/**
 * Gives the calling test file its own database on the shared in-memory replica set.
 * Collections are emptied after each test unless `clearBetweenTests` is false.
 */
export function useTestDatabase(options: { clearBetweenTests?: boolean } = {}): void {
  const dbName = `test-${randomUUID()}`;

  beforeAll(async () => {
    await mongoose.connect(inject('mongoUri'), { dbName });
    await mongoose.connection.syncIndexes();
  });

  if (options.clearBetweenTests ?? true) {
    afterEach(clearDatabase);
  }

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

/** Empties every collection through the driver, so append-only model hooks don't block it. */
export async function clearDatabase(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  await Promise.all(collections.map(({ name }) => db.collection(name).deleteMany({})));
}
