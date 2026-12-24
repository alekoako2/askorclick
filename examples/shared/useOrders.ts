import { ActionError, action } from 'askorclick';
import { usePage } from 'askorclick/react';
import { useState } from 'react';
import { z } from 'zod';
import { STATUSES } from './app.js';
import { usePlace } from './router.js';
import { type Status, setStatus, useShop } from './shop.js';

const order = z.object({ id: z.string().describe('The number of the order') });

/**
 * Everything the orders page can do. This is the whole connection with the chat: a new
 * feature is one more action here, and its button in the page.
 */
export function useOrders() {
  const { orders } = useShop();
  const { params } = usePlace();
  const status = STATUSES.find((one) => one === params.get('status'));
  const [openId, setOpenId] = useState<string | null>(null);
  const listed = status ? orders.filter((one) => one.status === status) : orders;
  const open = orders.find((one) => one.id === openId) ?? null;

  /** The order with this number, or words the model can read. */
  function find(id: string) {
    const found = orders.find((one) => one.id === id);
    if (!found) throw new ActionError(`There is no order ${id}.`);
    return found;
  }

  /** Moves an order that has not left yet. */
  function move(id: string, to: Status) {
    const { status: from } = find(id);
    if (from === 'sent' || from === 'cancelled') {
      throw new ActionError(`Order ${id} is already ${from}.`);
    }
    setStatus(id, to);
  }

  const buttons = usePage('orders', {
    shows: {
      status: status ?? 'all',
      orders: listed.map(({ id, customer, status }) => ({ id, customer, status })),
      openOrder: openId,
    },
    actions: {
      open: action({
        description: 'Open one order beside the list',
        input: order,
        run: ({ id }) => setOpenId(find(id).id),
      }),
      close: action({ description: 'Close the open order', run: () => setOpenId(null) }),
      markSent: action({
        description: 'Mark an order as sent',
        input: order,
        run: ({ id }) => move(id, 'sent'),
      }),
      cancel: action({
        description: 'Cancel an order',
        input: order,
        confirm: true,
        run: ({ id }) => move(id, 'cancelled'),
      }),
    },
  });

  return { listed, status, openOrder: open, buttons };
}

/** Whether an order can still be sent or cancelled. */
export function canMove(status: Status): boolean {
  return status === 'new' || status === 'late';
}
