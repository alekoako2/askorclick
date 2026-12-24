import { ActionError, action } from 'askorclick';
import { usePage } from 'askorclick/react';
import { z } from 'zod';
import { useShop, waterPlant } from './shop.js';

/** Everything the plants page can do. */
export function usePlants() {
  const { plants } = useShop();
  const buttons = usePage('plants', {
    shows: { plants: plants.map(({ name, dryDays }) => ({ name, dryDays })) },
    actions: {
      water: action({
        description: 'Water one kind of plant',
        input: z.object({ name: z.string().describe('The name of the plant') }),
        run: ({ name }) => {
          const found = plants.find((one) => one.name.toLowerCase() === name.toLowerCase());
          if (!found) throw new ActionError(`There is no plant called ${name}.`);
          waterPlant(found.name);
        },
      }),
    },
  });
  return { plants, buttons };
}

/** How long ago a plant was watered, in words. */
export function wateredWords(dryDays: number): string {
  if (dryDays === 0) return 'Watered today';
  return dryDays === 1 ? 'Watered yesterday' : `Watered ${dryDays} days ago`;
}
