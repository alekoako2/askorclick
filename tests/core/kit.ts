import { z } from 'zod';
import {
  type BridgeOptions,
  createBridge,
  defineApp,
  type Problem,
  page,
  type Result,
} from '../../src/core/index.js';

/** An app with two pages, for the core's tests. */
export const app = defineApp({
  pages: {
    orders: page({
      description: 'Every order, newest first',
      input: z.object({ status: z.enum(['new', 'late']).optional() }),
      url: ({ status }) => (status ? `/orders?status=${status}` : '/orders'),
    }),
    customers: page({ description: 'Everyone who ordered', url: () => '/customers' }),
  },
});

/** A bridge with short waits, and everything it told anybody. */
export function setUp(options: Partial<BridgeOptions> = {}) {
  const went: string[] = [];
  const problems: Problem[] = [];
  const results: Result[] = [];
  const bridge = createBridge(app, {
    navigate: (url) => void went.push(url),
    onProblem: (problem) => problems.push(problem),
    storage: null,
    pageTimeout: 60,
    actionTimeout: 60,
    ...options,
  });
  bridge.onResult((result) => results.push(result));
  return { bridge, went, problems, results };
}

/** Lets everything that is ready run. */
export function tick(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
