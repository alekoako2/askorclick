/** Anything JSON can hold. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** A value as JSON, or that it can not be JSON. */
export type JsonRead = { ok: true; value: Json } | { ok: false };

const NOT_JSON: JsonRead = { ok: false };

/**
 * Reads a value as JSON without changing its meaning. A key holding undefined is left out,
 * as JSON.stringify does. A Date, a Map, a function, NaN or a loop is not JSON here, so
 * nothing turns into something else on its way to the model. A value that throws while it is
 * read is not JSON either, and neither is a `__proto__` key, which would change the copy
 * without showing in it.
 */
export function readJson(value: unknown): JsonRead {
  try {
    return read(value, []);
  } catch {
    return NOT_JSON;
  }
}

/** Reads a value inside of others, which it can not hold again. */
function read(value: unknown, inside: readonly object[]): JsonRead {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : NOT_JSON;
  if (typeof value !== 'object' || inside.includes(value)) return NOT_JSON;
  const deeper = [...inside, value];
  if (Array.isArray(value)) {
    const list: Json[] = [];
    for (const item of value) {
      const one = read(item, deeper);
      if (!one.ok) return NOT_JSON;
      list.push(one.value);
    }
    return { ok: true, value: list };
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return NOT_JSON;
  const object: { [key: string]: Json } = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    if (key === '__proto__') return NOT_JSON;
    const one = read(item, deeper);
    if (!one.ok) return NOT_JSON;
    object[key] = one.value;
  }
  return { ok: true, value: object };
}
