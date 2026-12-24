import type { Call, Context, Result } from 'askorclick';
import { STATUSES } from './app.js';

/** What a model answers with: words, calls, or both. */
export type Turn = { say?: string; calls: Call[] };

/** What a sentence asks for: the page it needs, the call, and what to say when its done. */
type Wish = { page?: string; call: Call; done: string };

/** Reads a sentence with a few patterns. A real model does this part much better. */
function wishOf(text: string): Wish | null {
  const said = text.toLowerCase();
  const id = said.match(/\d{3,}/)?.[0];
  if (id && /cancel/.test(said)) {
    const call = { name: 'orders_cancel', input: { id } };
    return { page: 'orders', call, done: `Order ${id} is cancelled.` };
  }
  if (id && /sent|send|ship/.test(said)) {
    const call = { name: 'orders_markSent', input: { id } };
    return { page: 'orders', call, done: `Order ${id} is marked as sent.` };
  }
  if (id) {
    const call = { name: 'orders_open', input: { id } };
    return { page: 'orders', call, done: `Here is order ${id}.` };
  }
  const plant = said.match(/water (?:the |all )?([a-z ]+?)s?[.!]?$/)?.[1];
  if (plant) {
    const call = { name: 'plants_water', input: { name: plant } };
    return { page: 'plants', call, done: `The ${plant}s are watered.` };
  }
  if (/order/.test(said)) {
    const status = STATUSES.find((one) => said.includes(one));
    const input = { page: 'orders', input: status ? { status } : {} };
    const done = status ? `These are the ${status} orders.` : 'These are all the orders.';
    return { call: { name: 'openPage', input }, done };
  }
  if (/plant/.test(said)) {
    return {
      call: { name: 'openPage', input: { page: 'plants' } },
      done: 'Here are the plants.',
    };
  }
  const view = /side by side|split/.test(said) ? 'split' : /chat/.test(said) ? 'chat' : null;
  if (view) return { call: { name: 'showView', input: { view } }, done: 'There you go.' };
  return null;
}

/** Says what is on the screen, from the context alone. */
function lookAt({ open }: Context): string {
  const [page] = open;
  if (!page) return 'No page is open right now.';
  const listed = page.shows.orders ?? page.shows.plants;
  const count = Array.isArray(listed) ? listed.length : 0;
  const order = page.shows.openOrder;
  return `The ${page.page} page is open, with ${count} on it${order ? `, and order ${order}` : ''}.`;
}

/** What to say about a call that did not simply work. */
function trouble(result: Result): string {
  switch (result.status) {
    case 'waiting':
      return 'That one needs your OK first.';
    case 'failed':
      return result.message;
    case 'invalid':
      return result.issues.map(({ message }) => message).join(' ');
    default:
      return 'I could not do that.';
  }
}

/**
 * Stands in for a model, so the examples run with no key and cost nothing. It gets exactly
 * what a real one would: the sentence, the context, and how its last call ended.
 */
export function askModel(text: string, context: Context, last?: Result): Turn {
  if (/what.*(screen|open|see)/i.test(text)) return { say: lookAt(context), calls: [] };
  const wish = wishOf(text);
  if (!wish) {
    return { say: 'Try one of the suggestions, I only know a few sentences.', calls: [] };
  }
  if (last && last.name === wish.call.name) {
    return { say: last.status === 'done' ? wish.done : trouble(last), calls: [] };
  }
  if (last && last.status !== 'done') return { say: trouble(last), calls: [] };
  const ready = context.actions.some(({ name }) => name === wish.call.name);
  if (ready) return { calls: [wish.call] };
  return { calls: [{ name: 'openPage', input: { page: wish.page } }] };
}
