import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { rm } from 'node:fs/promises';
import type { TestProject } from 'vitest/node';
import { TEST_STORAGE_DIR } from './storage-dir.js';

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/** One in-memory replica set for the whole run, so transactions behave as in Atlas. */
export default async function setup(project: TestProject) {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  project.provide('mongoUri', replSet.getUri());

  return async () => {
    await replSet.stop();
    await rm(TEST_STORAGE_DIR, { recursive: true, force: true });
  };
}
