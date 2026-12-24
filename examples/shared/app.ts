import { defineApp, page } from 'askorclick';
import { z } from 'zod';

/** The words an order can be in. */
export const STATUSES = ['new', 'late', 'sent', 'cancelled'] as const;

/** The pages of the shop. Both looks use this same file. */
export const app = defineApp({
  pages: {
    orders: page({
      description: 'The orders of the shop. It can show only the ones with one status.',
      input: z.object({ status: z.enum(STATUSES).optional() }),
      url: ({ status }) => (status ? `#/orders?status=${status}` : '#/orders'),
    }),
    plants: page({
      description: 'The plants in the greenhouse, and when each one was last watered.',
      url: () => '#/plants',
    }),
  },
});
