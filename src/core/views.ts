import { type Readable, store } from './store.js';

/** What the person sees: the chat alone, the page alone, or both side by side. */
export type View = 'chat' | 'page' | 'split';

/** The two parts of the screen. */
export type Region = 'chat' | 'page';

/** How much room a region has: all of it, a side, a strip under the page, or none. */
export type Shape = 'full' | 'side' | 'strip' | 'hidden';

/** What a region is right now, to put on its element. */
export type RegionState = { view: View; shape: Shape; hidden: boolean };

/** Where the last view is kept, like localStorage. */
export type ViewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The view on the screen, and whether the screen is too narrow for both sides. */
export type ViewState = { view: View; narrow: boolean };

/** How the views start and behave. */
export type ViewOptions = {
  /** The view before anything is remembered, `chat` when not given. */
  firstView?: View | undefined;
  /** What the chat is while the page is alone: a strip, or hidden. `strip` when not given. */
  chatOnPage?: 'strip' | 'hidden' | undefined;
  /** The media query of a screen too narrow for Split, or false for never. */
  narrow?: string | false | undefined;
  /** Where the last view is kept: localStorage when not given, null for nowhere. */
  storage?: ViewStorage | null | undefined;
  /** The key it is kept under. */
  storageKey?: string | undefined;
};

/** The three views and what each region is in them. */
export type Views = Readable<ViewState> & {
  /** The state before start, which is what a server draws. */
  first: ViewState;
  /** Shows a view. On a narrow screen Split shows as Page. */
  setView: (view: View) => void;
  /** Brings the page in sight from the chat alone, the way it was last seen. */
  showPage: () => void;
  /** What a region is in the view of `state`. */
  region: (region: Region, state?: ViewState) => RegionState;
  /** Says which element a region is, so the focus can move out of one that hides. */
  attach: (region: Region, element: HTMLElement) => () => void;
  /** Says the last change is on the screen now, so the focus can move. */
  drawn: () => void;
  /** Reads what was remembered and follows the screen's width, until the returned stop. */
  start: () => () => void;
};

/** Every view, in the order a switch shows them. */
export const VIEWS: readonly View[] = ['chat', 'page', 'split'];

/** Whether a value names a view. */
export function isView(value: unknown): value is View {
  return VIEWS.includes(value as View);
}

/** What each region is in each view. */
const SHAPES: Record<View, Record<Region, Shape>> = {
  chat: { chat: 'full', page: 'hidden' },
  page: { chat: 'strip', page: 'full' },
  split: { chat: 'side', page: 'side' },
};

/** The browser's own storage, or null where there is none or it is blocked. */
function browserStorage(): ViewStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Makes the views. Nothing touches the browser before `start`. */
export function createViews({
  firstView: givenView,
  chatOnPage = 'strip',
  narrow: narrowQuery = '(max-width: 767px)',
  storage: givenStorage,
  storageKey = 'askorclick',
}: ViewOptions): Views {
  const firstView: View = isView(givenView) ? givenView : 'chat';
  let chosen: View = firstView;
  let withPage: Exclude<View, 'chat'> = firstView === 'page' ? 'page' : 'split';
  let storage: ViewStorage | null = null;
  /** Whether a view was picked already, which counts more than a remembered one. */
  let picked = false;
  let focusNext: Region | null = null;
  const elements = new Map<Region, HTMLElement>();
  const first: ViewState = { view: firstView, narrow: false };
  const state = store<ViewState>(first);

  function region(name: Region, at: ViewState = state.get()): RegionState {
    const drawn = SHAPES[at.view][name];
    const shape = drawn === 'strip' ? chatOnPage : drawn;
    return { view: at.view, shape, hidden: shape === 'hidden' };
  }

  function apply(narrow: boolean): void {
    focusNext = null;
    const view = chosen === 'split' && narrow ? 'page' : chosen;
    const before = state.get();
    if (before.view === view && before.narrow === narrow) return;
    const next = { view, narrow };
    for (const [name, element] of elements) {
      if (region(name, next).hidden && element.contains(element.ownerDocument.activeElement)) {
        focusNext = name === 'chat' ? 'page' : 'chat';
      }
    }
    state.set(next);
  }

  function setView(view: View): void {
    const { narrow } = state.get();
    if (view !== 'chat' && !(narrow && view === 'page')) withPage = view;
    chosen = view === 'chat' ? 'chat' : withPage;
    picked = true;
    keep();
    apply(narrow);
  }

  function keep(): void {
    try {
      storage?.setItem(storageKey, JSON.stringify({ view: chosen, withPage }));
    } catch {
      storage = null;
    }
  }

  function remember(): void {
    try {
      const kept = JSON.parse(storage?.getItem(storageKey) ?? 'null');
      if (kept?.withPage === 'page' || kept?.withPage === 'split') withPage = kept.withPage;
      if (isView(kept?.view)) chosen = kept.view;
    } catch {
      return;
    }
  }

  return {
    get: state.get,
    subscribe: state.subscribe,
    first,
    setView,
    showPage: () => {
      if (chosen === 'chat') setView(withPage);
    },
    region,
    attach: (name, element) => {
      elements.set(name, element);
      return () => {
        if (elements.get(name) === element) elements.delete(name);
      };
    },
    drawn: () => {
      if (!focusNext) return;
      elements.get(focusNext)?.focus({ preventScroll: true });
      focusNext = null;
    },
    start: () => {
      storage = givenStorage === undefined ? browserStorage() : givenStorage;
      if (picked) keep();
      else remember();
      const query = narrowQuery === false ? null : globalThis.matchMedia?.(narrowQuery);
      const follow = () => apply(query?.matches ?? false);
      follow();
      query?.addEventListener('change', follow);
      return () => query?.removeEventListener('change', follow);
    },
  };
}
