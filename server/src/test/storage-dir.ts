import { tmpdir } from 'node:os';
import path from 'node:path';

/** Where tests keep uploaded files. Removed when the test run ends. */
export const TEST_STORAGE_DIR = path.join(tmpdir(), 'casebridge-test-storage');
