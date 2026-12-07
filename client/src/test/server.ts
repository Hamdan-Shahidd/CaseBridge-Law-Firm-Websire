import { setupServer } from 'msw/node';
import { appHandlers, emptyContentHandlers } from './content';

/**
 * Mock API for tests. The public website's lists start empty; each test registers anything else it
 * needs with `server.use()`.
 */
export const server = setupServer(...emptyContentHandlers, ...appHandlers);
