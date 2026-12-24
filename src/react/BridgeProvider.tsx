import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { type Bridge, type BridgeOptions, createBridge } from '../core/bridge.js';
import type { App } from '../core/define.js';
import { useDrawnEffect } from './useDrawnEffect.js';

const BridgeContext = createContext<Bridge | null>(null);

/** What the provider takes: the app, and everything `createBridge` does. */
export type BridgeProviderProps = BridgeOptions & { app: App; children?: ReactNode };

/**
 * Makes one bridge for everything inside it. `navigate` and `onProblem` can change on any
 * render. The other options and the app are read once, when it mounts.
 */
export function BridgeProvider({ app, children, ...options }: BridgeProviderProps) {
  const latest = useRef(options);
  const [bridge] = useState(() =>
    createBridge(app, {
      ...options,
      navigate: (url) => latest.current.navigate(url),
      onProblem: (problem) => latest.current.onProblem?.(problem),
    }),
  );
  useEffect(() => {
    latest.current = options;
  });
  useDrawnEffect(() => bridge.start(), [bridge]);
  return <BridgeContext.Provider value={bridge}>{children}</BridgeContext.Provider>;
}

/** The bridge itself, for `describe`, `run` and `onResult`. */
export function useBridge(): Bridge {
  const bridge = useContext(BridgeContext);
  if (!bridge) throw new Error('askorclick: put a BridgeProvider around this component.');
  return bridge;
}
