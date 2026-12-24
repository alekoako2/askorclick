import type { InputSchema, OutputOf } from './schema.js';

/** What `run` gets beside its input. */
export type RunExtra = {
  /** Aborted when the action took too long, for work that can stop. */
  signal: AbortSignal;
};

/** One thing a page can do, for its button and for the chat. Make it with `action`. */
export type Action<Input = any, Returned = unknown> = {
  /** What it does, for the model. */
  description: string;
  /** What it takes. Without one it takes nothing. */
  input?: InputSchema | undefined;
  /** Whether the chat waits for a tap first: always, or for the inputs it says true to. */
  confirm?: boolean | ((input: Input) => boolean) | undefined;
  /** Does it. What it returns goes to the model, so return only what the model may see. */
  run: (input: Input, extra: RunExtra) => Returned;
};

/** Describes an action once. The button calls it, and the chat can ask for it. */
export function action<Schema extends InputSchema, Returned>(definition: {
  description: string;
  input: Schema;
  confirm?: boolean | ((input: OutputOf<Schema>) => boolean);
  run: (input: OutputOf<Schema>, extra: RunExtra) => Returned;
}): Action<OutputOf<Schema>, Returned>;
export function action<Returned>(definition: {
  description: string;
  input?: undefined;
  confirm?: boolean | (() => boolean);
  run: (input: undefined, extra: RunExtra) => Returned;
}): Action<void, Returned>;
export function action(definition: Action): Action {
  return definition;
}

/** A page the chat may open. Make it with `page`. */
export type Page = {
  /** What the page is, for the model. */
  description: string;
  /** What it can open with, like a filter. */
  input?: InputSchema | undefined;
  /** Its url for that input, which the app's own router gets. */
  url: (input: any) => string;
};

/** Describes a page the chat may open, also while it is not on the screen. */
export function page<Schema extends InputSchema>(definition: {
  description: string;
  input: Schema;
  url: (input: OutputOf<Schema>) => string;
}): Page;
export function page(definition: {
  description: string;
  input?: undefined;
  url: () => string;
}): Page;
export function page(definition: Page): Page {
  return definition;
}

/** Everything about an app that never changes: its pages. */
export type App = { readonly pages: Readonly<Record<string, Page>> };

/** The page id the actions of no page go under. */
export const APP = 'app';

/** Names are letters and digits, since a model's tool names take little else. */
const NAME = /^[A-Za-z][A-Za-z0-9]*$/;

/** Whether a page or an action can have this name. */
export function isName(name: string): boolean {
  return NAME.test(name);
}

/** Describes the app's pages, once and outside of any framework. */
export function defineApp(app: App): App {
  for (const id of Object.keys(app.pages)) {
    if (!isName(id) || id === APP) {
      throw new Error(
        `askorclick: a page can not be called "${id}". Use letters and digits, and not "${APP}".`,
      );
    }
  }
  return app;
}

/** An error whose message the model may read. The message of any other error stays in the app. */
export class ActionError extends Error {
  override name = 'ActionError';
}
