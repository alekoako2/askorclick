// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setUp } from './kit.js';

/** A storage in memory, starting with what was kept. */
function memory(kept?: unknown) {
  const values = new Map<string, string>();
  if (kept !== undefined) values.set('askorclick', JSON.stringify(kept));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

/** A screen whose width can change. */
function screen(narrow: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: narrow,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    listeners,
    resize: (next: boolean) => {
      query.matches = next;
      for (const listener of listeners) listener();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('views', () => {
  it('says what each region is in each view', () => {
    const { views } = setUp().bridge;
    const shapes = () => [views.region('chat').shape, views.region('page').shape];
    expect(shapes()).toEqual(['full', 'hidden']);
    views.setView('page');
    expect(shapes()).toEqual(['strip', 'full']);
    views.setView('split');
    expect(shapes()).toEqual(['side', 'side']);
    expect(views.region('chat')).toEqual({ view: 'split', shape: 'side', hidden: false });
  });

  it('hides the chat under a page alone when the app wants that', () => {
    const { views } = setUp({ firstView: 'page', chatOnPage: 'hidden' }).bridge;
    expect(views.region('chat')).toEqual({ view: 'page', shape: 'hidden', hidden: true });
  });

  it('brings a page in sight in Split first, and then the way it was last seen', () => {
    const { views } = setUp().bridge;
    views.showPage();
    expect(views.get().view).toBe('split');
    views.setView('page');
    views.setView('chat');
    views.showPage();
    expect(views.get().view).toBe('page');
  });

  it('shows Split as Page on a narrow screen, and brings it back', () => {
    const { resize, listeners } = screen(true);
    const { views } = setUp({ firstView: 'split' }).bridge;
    expect(views.get()).toEqual({ view: 'split', narrow: false });
    const stop = views.start();
    expect(views.get()).toEqual({ view: 'page', narrow: true });
    views.setView('chat');
    views.setView('page');
    expect(views.get().view).toBe('page');
    resize(false);
    expect(views.get()).toEqual({ view: 'split', narrow: false });
    stop();
    expect(listeners.size).toBe(0);
  });

  it('remembers the last view, and starts as usual when what was kept is broken', () => {
    screen(false);
    const storage = memory();
    const first = setUp({ storage }).bridge.views;
    first.start();
    first.setView('page');
    first.setView('chat');
    const second = setUp({ storage, firstView: 'split' }).bridge.views;
    expect(second.first.view).toBe('split');
    second.start();
    expect(second.get().view).toBe('chat');
    second.showPage();
    expect(second.get().view).toBe('page');
    for (const kept of [{ view: 'nope' }, 7, null, []]) {
      const { views } = setUp({ storage: memory(kept), firstView: 'split' }).bridge;
      views.start();
      expect(views.get().view).toBe('split');
    }
  });

  it('starts with the chat when the first view is not a view', () => {
    const firstView = 'from an old cookie' as 'chat';
    const { bridge } = setUp({ firstView });
    expect(bridge.views.get().view).toBe('chat');
    expect(bridge.views.region('chat').shape).toBe('full');
  });

  it('keeps a view that was picked before it started, over the remembered one', () => {
    screen(false);
    const storage = memory({ view: 'chat', withPage: 'split' });
    const { views } = setUp({ storage }).bridge;
    views.setView('page');
    views.start();
    expect(views.get().view).toBe('page');
    expect(storage.getItem('askorclick')).toBe('{"view":"page","withPage":"page"}');
  });

  it('works when the storage throws', () => {
    screen(false);
    const blocked = () => {
      throw new Error('blocked');
    };
    const storage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    const { views } = setUp({ storage }).bridge;
    views.start();
    views.setView('split');
    expect(views.get().view).toBe('split');
  });

  it('moves the focus out of a region that hides, and leaves it alone otherwise', () => {
    document.body.innerHTML =
      '<button id="menu"></button><aside tabindex="-1"><input></aside><main tabindex="-1"></main>';
    const [menu, chat, input, page] = ['#menu', 'aside', 'input', 'main'].map(
      (query) => document.querySelector(query) as HTMLElement,
    );
    if (!menu || !chat || !input || !page) throw new Error('no page');
    const { views } = setUp({ firstView: 'split', chatOnPage: 'hidden' }).bridge;
    views.attach('chat', chat);
    views.attach('page', page);
    input.focus();
    views.setView('page');
    views.drawn();
    expect(document.activeElement).toBe(page);
    views.setView('split');
    input.focus();
    views.setView('page');
    views.setView('split');
    views.drawn();
    expect(document.activeElement).toBe(input);
    menu.focus();
    views.setView('chat');
    views.drawn();
    expect(document.activeElement).toBe(menu);
  });

  it('lets the model show a view, and only a real one', async () => {
    const { bridge } = setUp();
    expect(await bridge.run({ name: 'showView', input: { view: 'split' } })).toMatchObject({
      status: 'done',
      context: { view: 'split' },
    });
    expect((await bridge.run({ name: 'showView', input: { view: 'full' } })).status).toBe(
      'invalid',
    );
    expect(bridge.views.get().view).toBe('split');
  });
});
