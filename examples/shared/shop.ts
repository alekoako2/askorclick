import { useSyncExternalStore } from 'react';
import type { STATUSES } from './app.js';

export type Status = (typeof STATUSES)[number];
export type Order = {
  id: string;
  customer: string;
  plants: string;
  status: Status;
  due: string;
};
export type Plant = { name: string; latin: string; count: number; dryDays: number };
type Shop = { orders: Order[]; plants: Plant[] };

/** A made up shop. A real app would load this and change it through its own api. */
let shop: Shop = {
  orders: [
    { id: '2107', customer: 'Nino', plants: '3 lemon trees', status: 'new', due: 'Friday' },
    {
      id: '2106',
      customer: 'Hotel Mtkvari',
      plants: '12 olive trees',
      status: 'new',
      due: 'Friday',
    },
    { id: '2105', customer: 'Luka', plants: '1 fig tree', status: 'sent', due: 'Yesterday' },
    {
      id: '2104',
      customer: 'Cafe Leila',
      plants: '6 rosemary, 6 thyme',
      status: 'late',
      due: 'Monday',
    },
    { id: '2103', customer: 'Tamar', plants: '2 ferns', status: 'sent', due: 'Last week' },
    {
      id: '2101',
      customer: 'School 53',
      plants: '20 geraniums',
      status: 'late',
      due: 'Last week',
    },
  ],
  plants: [
    { name: 'Fern', latin: 'Nephrolepis exaltata', count: 14, dryDays: 3 },
    { name: 'Lemon tree', latin: 'Citrus limon', count: 9, dryDays: 1 },
    { name: 'Olive tree', latin: 'Olea europaea', count: 31, dryDays: 6 },
    { name: 'Rosemary', latin: 'Salvia rosmarinus', count: 48, dryDays: 2 },
    { name: 'Geranium', latin: 'Pelargonium zonale', count: 60, dryDays: 0 },
  ],
};

const listeners = new Set<() => void>();

function change(next: Partial<Shop>): void {
  shop = { ...shop, ...next };
  for (const listener of listeners) listener();
}

/** Gives an order another status. */
export function setStatus(id: string, status: Status): void {
  change({ orders: shop.orders.map((one) => (one.id === id ? { ...one, status } : one)) });
}

/** Waters every plant of one kind. */
export function waterPlant(name: string): void {
  change({
    plants: shop.plants.map((one) => (one.name === name ? { ...one, dryDays: 0 } : one)),
  });
}

/** The shop as it is now. */
export function useShop(): Shop {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shop,
  );
}
