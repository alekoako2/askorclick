'use client';

import { useSyncExternalStore } from 'react';
import type { Bridge, Waiting } from '../core/bridge.js';
import { useBridge } from './BridgeProvider.js';

/** What waits for a tap, and the two taps. */
export type WaitingControls = {
  waiting: readonly Waiting[];
  approve: Bridge['waiting']['approve'];
  decline: Bridge['waiting']['decline'];
};

const NOTHING: readonly Waiting[] = [];

/** The actions the chat asked for that wait for the person, to draw their cards. */
export function useWaiting(): WaitingControls {
  const { subscribe, get, approve, decline } = useBridge().waiting;
  const waiting = useSyncExternalStore(subscribe, get, () => NOTHING);
  return { waiting, approve, decline };
}
