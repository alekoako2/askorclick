import { useEffect, useInsertionEffect, useMemo, useRef } from 'react';
import { type Action, APP } from '../core/define.js';
import type { Contribution, PageHandle } from '../core/registrations.js';
import { useBridge } from './BridgeProvider.js';

/** The actions as functions for buttons: each takes what its action takes. */
export type Buttons<Actions> = {
  [Key in keyof Actions]: NonNullable<Actions[Key]> extends Action<infer Input, infer Returned>
    ? ((input: Input) => Returned) | (undefined extends Actions[Key] ? undefined : never)
    : never;
};

/** No actions, for a page that only shows something. */
type NoActions = Record<never, never>;

/**
 * Says what this component shows and what can be done in it, for as long as it is mounted,
 * and gives the actions back for its buttons. A button calls the action right away, with no
 * card in between, because the tap is already a yes.
 */
export function usePage<Actions extends Record<string, Action | undefined> = NoActions>(
  id: string,
  contribution: { shows?: Record<string, unknown>; actions?: Actions },
): Buttons<Actions> {
  const bridge = useBridge();
  const latest = useRef<Contribution>(contribution);
  const handle = useRef<PageHandle | null>(null);
  useInsertionEffect(() => {
    latest.current = contribution;
  });
  useEffect(() => {
    handle.current?.update(contribution);
  });
  useEffect(() => {
    const added =
      id === APP
        ? bridge.appActions(latest.current.actions ?? {})
        : bridge.page(id, latest.current);
    handle.current = added;
    return () => {
      handle.current = null;
      added.close();
    };
  }, [bridge, id]);
  const names = Object.entries(contribution.actions ?? {})
    .flatMap(([name, action]) => (action ? [name] : []))
    .join('\n');
  return useMemo(() => {
    const press = (name: string) => (input: unknown) =>
      latest.current.actions?.[name]?.run(input, { signal: new AbortController().signal });
    const keys = names === '' ? [] : names.split('\n');
    return Object.fromEntries(keys.map((name) => [name, press(name)])) as Buttons<Actions>;
  }, [names]);
}

/** Actions that belong to no page, like creating something from anywhere. */
export function useAppActions<Actions extends Record<string, Action | undefined>>(
  actions: Actions,
): Buttons<Actions> {
  return usePage(APP, { actions });
}
