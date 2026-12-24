import { type Action, ActionError, APP, type App, type Page } from './define.js';
import { type Json, readJson } from './json.js';
import { type Problem, problemReporter } from './problems.js';
import {
  type Actions,
  type Available,
  type Contribution,
  currentAction,
  type OpenPage,
  type PageHandle,
  registrations,
} from './registrations.js';
import {
  type Checked,
  checkInput,
  describeInput,
  type InputIssue,
  type InputSchema,
  type ObjectSchema,
} from './schema.js';
import { callAll, type Readable, store } from './store.js';
import { LATE, within } from './time.js';
import {
  createViews,
  isView,
  VIEWS,
  type View,
  type ViewOptions,
  type Views,
} from './views.js';

/** What the model picked: an action's name and what it goes with. */
export type Call = { name: string; input?: unknown };

/** One action the way a model's tool describes it. */
export type Tool = {
  name: string;
  description: string;
  inputSchema: ObjectSchema;
  /** Whether it can wait for a tap before it runs. */
  confirm: boolean;
};

/** Everything the chat should know right now, as plain JSON. */
export type Context = {
  /** The shape of this object. It changes when the shape does. */
  version: 1;
  view: View;
  /** The pages on the screen and what they show. */
  open: OpenPage[];
  /** What the model can ask for. */
  actions: Tool[];
  /** The pages openPage can open. */
  pages: { id: string; description: string; inputSchema: ObjectSchema }[];
};

/**
 * How a call ended, as plain JSON for the model. The messages are for the model too. A result
 * with an `id` is about the action that waited under that id.
 */
export type Result =
  | { status: 'done'; name: string; id?: string; value?: Json; context: Context }
  | { status: 'waiting'; name: string; id: string }
  | { status: 'declined'; name: string; id: string }
  | { status: 'invalid'; name: string; issues: InputIssue[] }
  | { status: 'unknown'; name: string; available: string[] }
  | { status: 'gone'; name: string; id: string }
  | { status: 'failed'; name: string; id?: string; message: string };

/** An action that waits for the person, for the app to draw its card from. */
export type Waiting = {
  id: string;
  /** The name the model used, like `orders_cancelOrder`. */
  name: string;
  /** Its page, or `app` for an action of no page. */
  page: string;
  /** Its name on that page. */
  action: string;
  description: string;
  /** The checked input, which is exactly what it runs with. */
  input: unknown;
};

/** How a bridge behaves. Only `navigate` is needed. */
export type BridgeOptions = ViewOptions & {
  /** Goes to a page's url with the app's own router. */
  navigate: (url: string) => unknown;
  /** Hears every mistake in how the app describes itself. */
  onProblem?: ((problem: Problem) => void) | undefined;
  /** False takes openPage away from the model. */
  openPage?: boolean | undefined;
  /** False takes showView away from the model. */
  showView?: boolean | undefined;
  /** How long a page has to open, in milliseconds. */
  pageTimeout?: number | undefined;
  /** How long an action has, in milliseconds. */
  actionTimeout?: number | undefined;
  /** How long to wait for a redraw after an action, in milliseconds. */
  redrawTimeout?: number | undefined;
};

/** Connects the pages on the screen with the chat. */
export type Bridge = {
  /** What the chat should know now. Send it with the person's message. */
  describe: () => Context;
  /** Runs what the model picked, after the calls before it. It never throws. */
  run: (call: Call) => Promise<Result>;
  /** Adds a component to its page. */
  page: (id: string, contribution: Contribution) => PageHandle;
  /** Adds actions that belong to no page. */
  appActions: (actions: Actions) => PageHandle;
  /** What waits for a tap. */
  waiting: Readable<readonly Waiting[]> & {
    approve: (id: string) => Promise<Result>;
    decline: (id: string) => Promise<Result>;
  };
  views: Views;
  /** Hears how every call ended, also the ones that waited for a tap. */
  onResult: (listener: (result: Result) => void) => () => void;
  /** Starts following the browser, until the returned stop. */
  start: () => () => void;
};

/** An approval that waits, with the action exactly as it was when the chat asked. */
type Asked = { found: Available; action: Action; value: unknown };

const PAGE_TIMEOUT = 5_000;
const ACTION_TIMEOUT = 30_000;

/** How long a redraw can take before nothing is taken to have changed. */
const REDRAW = 100;

/** The same for a page that was open already, which may load something for its new input. */
const REOPEN = 1_000;

/** How often an input is checked again when its page redraws during the check. */
const MOST_CHECKS = 5;

/** A copy for the card, so nothing done to it reaches the action. */
function copyOf(value: unknown): unknown {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

/** Runs tasks one at a time, in the order they came. */
function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve();
  return <Value>(task: () => Promise<Value>): Promise<Value> => {
    const turn = last.then(task);
    last = turn.catch(() => {});
    return turn;
  };
}

/** Makes the bridge of one app. Outside of a framework, call `start` once in the browser. */
export function createBridge(app: App, options: BridgeOptions): Bridge {
  const {
    pageTimeout = PAGE_TIMEOUT,
    actionTimeout = ACTION_TIMEOUT,
    redrawTimeout = REDRAW,
  } = options;
  const report = problemReporter((problem) => options.onProblem?.(problem));
  const pages = registrations(app, report);
  const views = createViews(options);
  const enqueue = oneAtATime();
  const waiting = store<readonly Waiting[]>([]);
  const asked = new Map<string, Asked>();
  const decided = new Map<string, Promise<Result>>();
  const listeners = new Set<(result: Result) => void>();
  let asks = 0;
  /** Starts every id, so an old card from before a reload never fits a new one. */
  let batch = '';

  /** Tells the listeners how a call ended. One that waits for a tap has not ended. */
  function ended(result: Result): Result {
    if (result.status !== 'waiting') callAll(listeners, result);
    return result;
  }

  /** The pages the model can open, without the ones that can not be described. */
  function openable(): Context['pages'] {
    if (options.openPage === false) return [];
    return Object.entries(app.pages).flatMap(([id, page]) => {
      const inputSchema = describeInput(page.input);
      if (inputSchema) return [{ id, description: page.description, inputSchema }];
      report({
        code: 'bad-schema',
        page: id,
        message: `The input of the page "${id}" can not be described to a model. It has to be an object, from a schema library with Standard JSON Schema.`,
      });
      return [];
    });
  }

  function describe(): Context {
    const canOpen = openable();
    const actions: Tool[] = [...pages.available().values()].map(
      ({ name, action, inputSchema }) => ({
        name,
        description: action.description,
        inputSchema,
        confirm: Boolean(action.confirm),
      }),
    );
    if (canOpen.length > 0) {
      actions.push({
        name: 'openPage',
        description: 'Open a page of the app. `pages` says what each one is and its input.',
        inputSchema: {
          type: 'object',
          properties: {
            page: { type: 'string', enum: canOpen.map(({ id }) => id) },
            input: { type: 'object' },
          },
          required: ['page'],
        },
        confirm: false,
      });
    }
    if (options.showView !== false) {
      actions.push({
        name: 'showView',
        description: 'Show the chat alone, the page alone, or both side by side.',
        inputSchema: {
          type: 'object',
          properties: { view: { type: 'string', enum: [...VIEWS] } },
          required: ['view'],
        },
        confirm: false,
      });
    }
    return {
      version: 1,
      view: views.get().view,
      open: pages.openPages(),
      actions,
      pages: canOpen,
    };
  }

  function failed(name: string, error: unknown): Result {
    const message =
      error instanceof ActionError ? error.message : 'Something went wrong in the app.';
    return { status: 'failed', name, message };
  }

  function invalid(name: string, path: string, message: string): Result {
    return { status: 'invalid', name, issues: [{ path, message }] };
  }

  /** Runs one action, waits until its page has redrawn, and says how it went. */
  async function perform(
    { name, page, key }: Available,
    action: Action,
    value: unknown,
  ): Promise<Result> {
    const stop = new AbortController();
    let returned: unknown;
    try {
      const work = (async () => action.run(value, { signal: stop.signal }))();
      returned = await within(actionTimeout, work);
    } catch (error) {
      return failed(name, error);
    }
    if (returned === LATE) {
      stop.abort();
      return failed(name, new ActionError('It is taking too long, and may still finish.'));
    }
    const before = pages.changes(page);
    await pages.waitFor(() => pages.changes(page) > before, redrawTimeout);
    if (returned === undefined) return { status: 'done', name, context: describe() };
    const read = readJson(returned);
    if (read.ok) return { status: 'done', name, value: read.value, context: describe() };
    report({
      code: 'not-json',
      page,
      name: `${key} returned`,
      message: `What "${key}" on "${page}" returned is not plain JSON, so the chat does not get it.`,
    });
    return { status: 'done', name, context: describe() };
  }

  /** Checks an input in time, on a copy, so nobody can change it after the check. */
  async function check(schema: InputSchema | undefined, input: unknown): Promise<Checked> {
    const copy =
      input === undefined ? { ok: true as const, value: undefined } : readJson(input);
    if (!copy.ok) return { ok: false, issues: [{ path: '', message: 'It is not JSON.' }] };
    const checked = await within(actionTimeout, checkInput(schema, copy.value));
    if (checked === LATE) throw new ActionError('Checking the input is taking too long.');
    return checked;
  }

  /**
   * The action as it is after its input was checked, with the input checked by that same
   * action. A page can redraw during a check, and then the new action checks it again.
   */
  async function checkedNow(found: Available, input: unknown) {
    let { action }: { action: Action | null } = found;
    for (let time = 0; time < MOST_CHECKS; time += 1) {
      const checked = await check(action?.input, input);
      const now = currentAction(found);
      if (!now || now.input === action?.input) return { action: now, checked };
      action = now;
    }
    throw new ActionError('The page keeps changing. Try again.');
  }

  /** Opens a page the model asked for, and is done once the page is there. */
  async function openPage(input: unknown): Promise<Result> {
    const name = 'openPage';
    const { page: id, input: pageInput } = (input ?? {}) as { page?: unknown; input?: unknown };
    const ids = openable().map((page) => page.id);
    if (typeof id !== 'string' || !ids.includes(id)) {
      return invalid(name, 'page', `Use one of: ${ids.join(', ')}.`);
    }
    const page = app.pages[id] as Page;
    const checked = await check(page.input, pageInput);
    if (!checked.ok) {
      const issues = checked.issues.map(({ path, message }) => ({
        path: path ? `input.${path}` : 'input',
        message,
      }));
      return { status: 'invalid', name, issues };
    }
    const before = pages.isOpen(id) ? pages.changes(id) : null;
    const going = (async () => options.navigate(page.url(checked.value)))();
    const arriving =
      before === null
        ? pages.waitFor(() => pages.isOpen(id), pageTimeout)
        : pages.waitFor(() => pages.changes(id) > before, Math.min(REOPEN, pageTimeout));
    await Promise.race([arriving, going.then(() => arriving)]);
    if (pages.isOpen(id)) {
      views.showPage();
      return { status: 'done', name, context: describe() };
    }
    return failed(name, new ActionError(`The page "${id}" did not open in time.`));
  }

  /** Shows a view the model asked for. */
  function showView(input: unknown): Result {
    const { view } = (input ?? {}) as { view?: unknown };
    if (!isView(view)) return invalid('showView', 'view', `Use one of: ${VIEWS.join(', ')}.`);
    views.setView(view);
    return { status: 'done', name: 'showView', context: describe() };
  }

  /** Whether an action waits for a tap. When its own check breaks, it does. */
  function asksFirst(action: Action, value: unknown): boolean {
    if (typeof action.confirm !== 'function') return Boolean(action.confirm);
    try {
      return action.confirm(value) !== false;
    } catch {
      return true;
    }
  }

  /** Puts an action before the person, who approves it exactly as it is now. */
  function ask(found: Available, action: Action, value: unknown): Result {
    batch ||= Math.random().toString(36).slice(2, 10);
    asks += 1;
    const id = `${batch}-${asks}`;
    const { name, page, key } = found;
    asked.set(id, { found, action, value });
    const card = { id, name, page, action: key, description: action.description };
    waiting.set([...waiting.get(), { ...card, input: copyOf(value) }]);
    return { status: 'waiting', name, id };
  }

  async function execute(call: Call): Promise<Result> {
    const name = typeof call?.name === 'string' ? call.name : '';
    try {
      if (name === 'openPage' && openable().length > 0) return await openPage(call.input);
      if (name === 'showView' && options.showView !== false) return showView(call.input);
      const found = pages.available().get(name);
      if (!found) return unknown(name);
      const { action, checked } = await checkedNow(found, call.input);
      if (!action) return unknown(name);
      if (!checked.ok) return { status: 'invalid', name, issues: checked.issues };
      if (asksFirst(action, checked.value)) return ask(found, action, checked.value);
      return await perform(found, action, checked.value);
    } catch (error) {
      return failed(name, error);
    }
  }

  function unknown(name: string): Result {
    return { status: 'unknown', name, available: describe().actions.map((tool) => tool.name) };
  }

  /** Takes a waiting action off the list, for whoever decides it first. */
  function take(id: string): Asked | null {
    const found = asked.get(id) ?? null;
    asked.delete(id);
    if (found) waiting.set(waiting.get().filter((one) => one.id !== id));
    return found;
  }

  /** Decides a waiting action once. A second tap gets the same answer. */
  function decide(id: string, how: (one: Asked) => Promise<Result>): Promise<Result> {
    const already = decided.get(id);
    if (already) return already;
    const one = take(id);
    if (!one) return Promise.resolve({ status: 'gone', name: '', id });
    const result = how(one).then(ended);
    decided.set(id, result);
    return result;
  }

  function gone(id: string, { found }: Asked): Result {
    return { status: 'gone', name: found.name, id };
  }

  pages.onChange(() => {
    for (const [id, one] of [...asked]) {
      if (!currentAction(one.found)) decide(id, async () => gone(id, one));
    }
  });

  return {
    describe,
    run: (call) => enqueue(() => execute(call)).then(ended),
    page: (id, contribution) => pages.add(id, contribution),
    appActions: (actions) => pages.add(APP, { actions }),
    waiting: {
      get: waiting.get,
      subscribe: waiting.subscribe,
      approve: (id) =>
        decide(id, (one) =>
          enqueue(async () => {
            const { found, action, value } = one;
            if (!currentAction(found)) return gone(id, one);
            return { ...(await perform(found, action, value)), id } as Result;
          }),
        ),
      decline: (id) =>
        decide(id, async ({ found }) => ({ status: 'declined', name: found.name, id })),
    },
    views,
    onResult: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start: views.start,
  };
}
