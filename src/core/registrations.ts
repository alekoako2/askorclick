import { type Action, APP, type App, isName } from './define.js';
import { type Json, readJson } from './json.js';
import type { Report } from './problems.js';
import { describeInput, type ObjectSchema } from './schema.js';
import { after } from './time.js';

/** Actions by name. One that is undefined is not there, like `can ? action(...) : undefined`. */
export type Actions = Record<string, Action | undefined>;

/** What a component says about its page: what it shows, and what can be done there. */
export type Contribution = {
  /** What is on the screen, as plain values. Ids and short names, not long texts. */
  shows?: Record<string, unknown> | undefined;
  /** What can be done there, by name. */
  actions?: Actions | undefined;
};

/** A component's place on its page, until it closes. */
export type PageHandle = {
  /** Says it again after a redraw. */
  update: (contribution: Contribution) => void;
  /** Takes away everything it said. */
  close: () => void;
};

/** One component's contribution, for as long as the component is there. */
export type Registration = { page: string; now: Contribution; open: boolean };

/** An action the chat can ask for now, under the name the model uses. */
export type Available = {
  name: string;
  page: string;
  key: string;
  action: Action;
  inputSchema: ObjectSchema;
  registration: Registration;
};

/** A page on the screen and what it shows. */
export type OpenPage = { page: string; shows: { [key: string]: Json } };

/** The longest name a model's tool can have. */
const LONGEST_NAME = 64;

/** How much a page can show before the developer hears it is a lot, in characters. */
const BIG = 4096;

/** One value of what a page shows. A getter that throws gives something that is not JSON. */
function shownValue(shows: Record<string, unknown>, key: string): unknown {
  try {
    return shows[key];
  } catch {
    return Number.NaN;
  }
}

/** Keeps what every component on the screen said, and answers from all of it together. */
export function registrations(app: App, report: Report) {
  const all: Registration[] = [];
  const watching = new Set<() => void>();
  const changes = new Map<string, number>();

  function changed(page: string): void {
    changes.set(page, (changes.get(page) ?? 0) + 1);
    for (const heard of [...watching]) heard();
  }

  function add(page: string, contribution: Contribution): PageHandle {
    if (page !== APP && !Object.hasOwn(app.pages, page)) {
      report({
        code: 'unknown-page',
        page,
        message: `"${page}" is not in defineApp's pages, so the chat does not know about it.`,
      });
      return { update: () => {}, close: () => {} };
    }
    const registration: Registration = { page, now: contribution, open: true };
    all.push(registration);
    changed(page);
    return {
      update: (next) => {
        if (!registration.open) return;
        registration.now = next;
        changed(page);
      },
      close: () => {
        if (!registration.open) return;
        registration.open = false;
        all.splice(all.indexOf(registration), 1);
        changed(page);
      },
    };
  }

  /** Every action the chat can ask for. One that is described wrong is left out and reported. */
  function available(): Map<string, Available> {
    const found = new Map<string, Available>();
    for (const registration of all) {
      const { page } = registration;
      for (const [key, action] of Object.entries(registration.now.actions ?? {})) {
        if (!action) continue;
        const name = `${page}_${key}`;
        if (typeof action.run !== 'function') {
          report({
            code: 'bad-action',
            page,
            name: key,
            message: `"${key}" on "${page}" is not an action. Make it with action({ description, run }).`,
          });
          continue;
        }
        if (!isName(key) || name.length > LONGEST_NAME) {
          report({
            code: 'bad-name',
            page,
            name: key,
            message: `The action "${key}" on "${page}" needs a name of letters and digits, and at most ${LONGEST_NAME} characters with its page.`,
          });
          continue;
        }
        if (found.has(name)) {
          report({
            code: 'duplicate-action',
            page,
            name: key,
            message: `Two components on "${page}" have an action called "${key}". The first one counts.`,
          });
          continue;
        }
        const inputSchema = describeInput(action.input);
        if (!inputSchema) {
          report({
            code: 'bad-schema',
            page,
            name: key,
            message: `The input of "${key}" on "${page}" can not be described to a model. It has to be an object, from a schema library with Standard JSON Schema.`,
          });
          continue;
        }
        found.set(name, { name, page, key, action, inputSchema, registration });
      }
    }
    return found;
  }

  /** What every component of one page shows, as one object. */
  function showsOf(page: string): { [key: string]: Json } {
    const shows: { [key: string]: Json } = {};
    for (const registration of all) {
      if (registration.page !== page) continue;
      const said = registration.now.shows ?? {};
      for (const key of Object.keys(said)) {
        const value = shownValue(said, key);
        if (value === undefined) continue;
        if (Object.hasOwn(shows, key)) {
          report({
            code: 'duplicate-shows',
            page,
            name: key,
            message: `Two components on "${page}" show "${key}". The first one counts.`,
          });
          continue;
        }
        const read = readJson(value);
        if (!read.ok) {
          report({
            code: 'not-json',
            page,
            name: key,
            message: `What "${page}" shows as "${key}" is not plain JSON, so the chat does not get it.`,
          });
          continue;
        }
        shows[key] = read.value;
      }
    }
    const size = JSON.stringify(shows).length;
    if (size > BIG) {
      report({
        code: 'too-big',
        page,
        message: `"${page}" shows ${size} characters, which the model reads with every message. Show ids and counts instead.`,
      });
    }
    return shows;
  }

  function isOpen(page: string): boolean {
    return all.some((registration) => registration.page === page);
  }

  /** The pages on the screen, in the order they opened. */
  function openPages(): OpenPage[] {
    const pages = [...new Set(all.map(({ page }) => page))].filter((page) => page !== APP);
    return pages.map((page) => ({ page, shows: showsOf(page) }));
  }

  /** Waits until `until` is true, asking again after each change, or gives up after `ms`. */
  function waitFor(until: () => boolean, ms: number): Promise<boolean> {
    if (until()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const finish = (happened: boolean) => {
        stop();
        watching.delete(ask);
        resolve(happened);
      };
      const ask = () => {
        if (until()) finish(true);
      };
      const stop = after(ms, () => finish(false));
      watching.add(ask);
    });
  }

  return {
    add,
    available,
    isOpen,
    openPages,
    waitFor,
    /** How many times a page changed, to tell whether it did since. For APP it is every page. */
    changes: (page: string) =>
      page === APP
        ? [...changes.values()].reduce((sum, count) => sum + count, 0)
        : (changes.get(page) ?? 0),
    /** Hears every change, for as long as the bridge lives. */
    onChange: (heard: () => void) => {
      watching.add(heard);
    },
  };
}

/** The action as its component says it now, or null when it left or its component closed. */
export function currentAction({ registration, key }: Available): Action | null {
  const action = registration.open ? registration.now.actions?.[key] : undefined;
  return typeof action?.run === 'function' ? action : null;
}
