import { defineApp, page } from '../../src/core/index.js';
import { BridgeProvider, usePage, useViews, useWaiting } from '../../src/react/index.js';

const app = defineApp({ pages: { orders: page({ description: 'x', url: () => '/' }) } });

function Screen() {
  usePage('orders', { shows: { count: 1 } });
  const { waiting } = useWaiting();
  const { view, regionProps } = useViews();
  return (
    <main {...regionProps('page')}>
      {view} {waiting.length}
    </main>
  );
}

/** What a server draws, and what the browser takes over. */
export function Drawn() {
  return (
    <BridgeProvider app={app} navigate={() => {}} firstView="split">
      <Screen />
    </BridgeProvider>
  );
}
