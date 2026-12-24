/** A value people can watch: read it with `get`, hear about changes with `subscribe`. */
export type Readable<Value> = {
  get: () => Value;
  /** Calls the listener after each change, until the returned function is called. */
  subscribe: (listener: () => void) => () => void;
};

/** Reports an error the way an uncaught one is, without stopping a server for it. */
function reportBroken(error: unknown): void {
  if (typeof reportError === 'function') reportError(error);
  else console.error(error);
}

/** Calls every listener, and one that throws does not stop the others. */
export function callAll<Args extends unknown[]>(
  listeners: Iterable<(...args: Args) => void>,
  ...args: Args
): void {
  for (const listener of [...listeners]) {
    try {
      listener(...args);
    } catch (error) {
      reportBroken(error);
    }
  }
}

/** A readable value with a way to change it. Setting the same value tells nobody. */
export function store<Value>(first: Value): Readable<Value> & { set: (value: Value) => void } {
  const listeners = new Set<() => void>();
  let current = first;
  return {
    get: () => current,
    set: (value) => {
      if (Object.is(value, current)) return;
      current = value;
      callAll(listeners);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
