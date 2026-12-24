# Quick start

In four steps you have a page where a button and a chat do the same thing. No model yet, thats [the next page](connect-a-model.md).

You need React 18 or 19 and a schema library. Here its Zod (4.2 or newer).

## 1. Describe your pages

```ts
// app.ts
import { defineApp, page } from 'askorclick';
import { z } from 'zod';

export const app = defineApp({
  pages: {
    orders: page({
      description: 'Every order, newest first',
      input: z.object({ status: z.enum(['new', 'late']).optional() }),
      url: ({ status }) => (status ? `/orders?status=${status}` : '/orders'),
    }),
  },
});
```

The description is for the model, so say what the page is for. Page ids are letters and digits.

## 2. Put the provider and the two regions in your layout

```tsx
// Shell.tsx
import { BridgeProvider, useViews } from 'askorclick/react';
import type { ReactNode } from 'react';
import { app } from './app';
import { Chat } from './Chat';

type ShellProps = { navigate: (url: string) => void; children: ReactNode };

export function Shell({ navigate, children }: ShellProps) {
  return (
    <BridgeProvider app={app} navigate={navigate} firstView="split">
      <Regions>{children}</Regions>
    </BridgeProvider>
  );
}

function Regions({ children }: { children: ReactNode }) {
  const { regionProps, switchProps, optionProps } = useViews();
  return (
    <>
      <div {...switchProps('View')}>
        <button {...optionProps('chat')}>Chat</button>
        <button {...optionProps('page')}>Page</button>
        <button {...optionProps('split')}>Split</button>
      </div>
      <main className="regions">
        <section aria-label="Chat" {...regionProps('chat')}>
          <Chat />
        </section>
        <section aria-label="Page" {...regionProps('page')}>
          {children}
        </section>
      </main>
    </>
  );
}
```

`navigate` is your router's own function, like `router.push` in Next (put this file under `'use client'` there).

Theres no CSS in the library, so give it some:

```css
.regions { display: flex; height: 90vh; }
.regions > section { flex: 1; overflow: auto; }
.regions:has([data-shape='strip']) { flex-direction: column-reverse; }
.regions > [data-shape='strip'] { flex: none; }

/* until the scripts run, a phone shows Split as the page alone */
@media (max-width: 767px) {
  .regions > section:first-child[data-view='split'] { display: none; }
}
```

Let each region scroll on its own, like here. Then switching views keeps the scroll place too.

## 3. Say what a page shows and does

```tsx
// Orders.tsx
import { action } from 'askorclick';
import { usePage } from 'askorclick/react';
import { useState } from 'react';
import { z } from 'zod';

const order = z.object({ id: z.string() });

export function Orders() {
  const [orders, setOrders] = useState(['2104', '2105', '2106']);
  const [openId, setOpenId] = useState<string | null>(null);
  const { open, cancel } = usePage('orders', {
    shows: { orders, openOrder: openId },
    actions: {
      open: action({
        description: 'Open one order',
        input: order,
        run: ({ id }) => setOpenId(id),
      }),
      cancel: action({
        description: 'Cancel an order',
        input: order,
        confirm: true,
        run: ({ id }) => setOrders((all) => all.filter((one) => one !== id)),
      }),
    },
  });
  return (
    <ul>
      {orders.map((id) => (
        <li key={id}>
          <button onClick={() => open({ id })}>{id === openId ? `${id} is open` : id}</button>
          <button onClick={() => cancel({ id })}>Cancel</button>
        </li>
      ))}
    </ul>
  );
}
```

The next feature is one more action here and its button. Nothing else to register.

## 4. Ask for it from the chat

```tsx
// Chat.tsx
import { useBridge, useWaiting } from 'askorclick/react';

export function Chat() {
  const bridge = useBridge();
  const { waiting, approve, decline } = useWaiting();
  return (
    <>
      <button onClick={() => console.log(bridge.describe())}>What does the chat know?</button>
      <button onClick={() => bridge.run({ name: 'orders_open', input: { id: '2105' } })}>
        Open 2105
      </button>
      <button onClick={() => bridge.run({ name: 'orders_cancel', input: { id: '2104' } })}>
        Cancel 2104
      </button>
      {waiting.map(({ id, description, input }) => (
        <article key={id}>
          <p>
            {description}: {JSON.stringify(input)}
          </p>
          <button onClick={() => approve(id)}>Yes</button>
          <button onClick={() => decline(id)}>No</button>
        </article>
      ))}
    </>
  );
}
```

Open 2105 happens at once. Cancel 2104 puts a card in the chat and waits for your Yes. The Cancel button in the list doesnt ask, because your tap was already the yes.

These calls are exactly what a model will send. [Connect one](connect-a-model.md).

## Good to know

- A name in the chat is the page and the action together, `orders_open`. Actions that belong to no page go in `useAppActions` and start with `app_`.
- Something missing from `describe()`? Look at the console, every mistake is told there in development. `onProblem` on the provider gets them always.
- `shows` is what the model reads with every message. Ids, counts and short names are enough.
- An action that sends, pays or deletes should have `confirm`, and take what it acts on as its input, so your card can show it.
