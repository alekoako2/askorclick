import { type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, vi } from 'vitest';
import { type Bridge, defineApp, type Problem, type Result } from '../../src/core/index.js';
import { BridgeProvider, type BridgeProviderProps, useBridge } from '../../src/react/index.js';

/** The app the React tests run in. */
export const app = defineApp({
  pages: {
    orders: { description: 'Every order', url: () => '/orders' },
    customers: { description: 'Every customer', url: () => '/customers' },
  },
});

const roots = new Set<Root>();

afterEach(() => {
  for (const root of roots) root.unmount();
  roots.clear();
  document.body.innerHTML = '';
  localStorage.clear();
});

/** Draws the app with React's own timing, the way a browser does, and hands out its bridge. */
export async function draw(children: ReactNode, options: Partial<BridgeProviderProps> = {}) {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  roots.add(root);
  const problems: Problem[] = [];
  const results: Result[] = [];
  let bridge: Bridge | undefined;
  let mounted = false;
  function Mounted() {
    bridge = useBridge();
    useEffect(() => {
      mounted = true;
    });
    return null;
  }
  const show = (next: ReactNode, more: Partial<BridgeProviderProps> = {}) =>
    root.render(
      <BridgeProvider
        app={app}
        navigate={() => {}}
        redrawTimeout={2_000}
        onProblem={(problem) => problems.push(problem)}
        {...options}
        {...more}
      >
        {next}
        <Mounted />
      </BridgeProvider>,
    );
  show(children);
  const ready = await vi.waitFor(() => {
    if (!bridge) throw new Error('not drawn yet');
    return bridge;
  });
  ready.onResult((result) => results.push(result));
  await eventually(() => {
    if (!mounted) throw new Error('not mounted yet');
  });
  return { bridge: ready, container, problems, results, show, root };
}

/** Waits until the check holds, however busy the machine is. */
export function eventually(check: () => void): Promise<void> {
  return vi.waitFor(check, { timeout: 4_000, interval: 5 });
}

/** The only element that matches, or an error that names what is missing. */
export function one<Kind extends HTMLElement = HTMLElement>(query: string): Kind {
  const found = document.querySelector<Kind>(query);
  if (!found) throw new Error(`nothing matches ${query}`);
  return found;
}
