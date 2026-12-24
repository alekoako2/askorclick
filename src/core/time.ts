/** A time limit that ran out. */
export const LATE = Symbol('late');

/** The longest a timer can be. A longer one would go off at once. */
const LONGEST = 2 ** 31 - 1;

/** Calls back after `ms`, or never when that is longer than a timer can be. Gives its stop. */
export function after(ms: number, callBack: () => void): () => void {
  if (!(ms <= LONGEST)) return () => {};
  const timer = setTimeout(callBack, ms);
  return () => clearTimeout(timer);
}

/** Gives what the work gives, or LATE after `ms`. */
export function within<Value>(ms: number, work: Promise<Value>): Promise<Value | typeof LATE> {
  return new Promise((resolve, reject) => {
    const stop = after(ms, () => resolve(LATE));
    work.then(resolve, reject).finally(stop);
  });
}
