import { StrictMode, useEffect, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { z } from 'zod';
import { action } from '../../src/core/index.js';
import { useAppActions, useBridge, usePage } from '../../src/react/index.js';
import { draw, eventually, one } from './kit.js';

/** A list with one selected order, which the button and the chat both change. */
function Orders({ log = [] }: { log?: string[] }) {
  const [selected, setSelected] = useState('none');
  const { open, next } = usePage('orders', {
    shows: { selected },
    actions: {
      open: action({
        description: 'Open one order',
        input: z.object({ id: z.string() }),
        run: ({ id }) => {
          log.push(id);
          setSelected(id);
          return id.length;
        },
      }),
      next: action({
        description: 'Open the next order',
        run: () => setSelected(String(Number(selected) + 1)),
      }),
    },
  });
  expectTypeOf(open).toEqualTypeOf<(input: { id: string }) => number>();
  expectTypeOf(next).toEqualTypeOf<(input: void) => void>();
  return (
    <>
      <output>{selected}</output>
      <button type="button" id="open" onClick={() => open({ id: '7' })} />
      <button type="button" id="next" onClick={() => next()} />
    </>
  );
}

describe('usePage', () => {
  it('runs the same function for the button and for the chat', async () => {
    const log: string[] = [];
    const { bridge } = await draw(<Orders log={log} />);
    one('#open').click();
    await eventually(() => {
      expect(one('output').textContent).toBe('7');
      expect(bridge.describe().open).toEqual([{ page: 'orders', shows: { selected: '7' } }]);
    });
    const result = await bridge.run({ name: 'orders_open', input: { id: '42' } });
    expect(log).toEqual(['7', '42']);
    expect(one('output').textContent).toBe('42');
    expect(result).toMatchObject({
      status: 'done',
      value: 2,
      context: { open: [{ shows: { selected: '42' } }] },
    });
  });

  it('gives each call what the call before it left on the screen', async () => {
    const { bridge } = await draw(<Orders />);
    await Promise.all([
      bridge.run({ name: 'orders_open', input: { id: '1' } }),
      bridge.run({ name: 'orders_next' }),
      bridge.run({ name: 'orders_next' }),
    ]);
    expect(one('output').textContent).toBe('3');
    one('#next').click();
    await eventually(() => expect(one('output').textContent).toBe('4'));
  });

  it('leaves nothing behind in strict mode, and nothing after it unmounts', async () => {
    const { bridge, problems, show } = await draw(
      <StrictMode>
        <Orders />
      </StrictMode>,
    );
    expect(bridge.describe().open).toHaveLength(1);
    expect(bridge.describe().actions.map(({ name }) => name)).toEqual([
      'orders_open',
      'orders_next',
      'openPage',
      'showView',
    ]);
    expect(problems).toEqual([]);
    show(null);
    await eventually(() => expect(bridge.describe().open).toEqual([]));
  });

  it('follows a page id that changes', async () => {
    const Page = ({ id }: { id: string }) => {
      usePage(id, { shows: { id } });
      return null;
    };
    const { bridge, show } = await draw(<Page id="orders" />);
    show(<Page id="customers" />);
    const customers = [{ page: 'customers', shows: { id: 'customers' } }];
    await eventually(() => expect(bridge.describe().open).toEqual(customers));
  });

  it('keeps the same functions between redraws, and they do the newest thing', async () => {
    const seen = new Set<unknown>();
    const Page = ({ count }: { count: number }) => {
      const { go } = usePage('orders', {
        shows: { count },
        actions: { go: action({ description: 'Go', run: () => count }) },
      });
      seen.add(go);
      return <button type="button" onClick={() => one('button').append(String(go()))} />;
    };
    const { bridge, show } = await draw(<Page count={1} />);
    const { size } = seen;
    show(<Page count={2} />);
    await eventually(() => expect(bridge.describe().open[0]?.shows.count).toBe(2));
    expect(seen.size).toBe(size);
    one('button').click();
    expect(one('button').textContent).toBe('2');
  });

  it('lets an error reach the button that caused it', async () => {
    let caught: unknown;
    const Page = () => {
      const { fail } = usePage('orders', {
        actions: {
          fail: action({
            description: 'Fail',
            run: () => {
              throw new Error('on the button');
            },
          }),
        },
      });
      const press = () => {
        try {
          fail();
        } catch (error) {
          caught = error;
        }
      };
      return <button type="button" onClick={press} />;
    };
    await draw(<Page />);
    one('button').click();
    expect(caught).toEqual(new Error('on the button'));
  });

  it('gives a button only for the actions that are there, and types them that way', async () => {
    const run = vi.fn((_: { id: string }): void => {});
    const Page = ({ can }: { can: boolean }) => {
      const go = action({ description: 'Go', input: z.object({ id: z.string() }), run });
      const buttons = usePage('orders', {
        shows: { can },
        actions: { go: can ? go : undefined, ...(can ? { also: go } : {}) },
      });
      expectTypeOf(buttons.go).toEqualTypeOf<((input: { id: string }) => void) | undefined>();
      expectTypeOf(buttons.also).toEqualTypeOf<((input: { id: string }) => void) | undefined>();
      return <button type="button" onClick={() => buttons.go?.({ id: '1' })} />;
    };
    const { bridge, show } = await draw(<Page can={false} />);
    one('button').click();
    expect(run).not.toHaveBeenCalled();
    show(<Page can />);
    await eventually(() => expect(bridge.describe().actions).toHaveLength(4));
    one('button').click();
    expect(run).toHaveBeenCalledOnce();
  });

  it('gives an effect of a child the actions of the same render', async () => {
    const said: number[] = [];
    const Child = ({ count, say }: { count: number; say: () => void }) => {
      useEffect(() => {
        if (count > 0) say();
      }, [count, say]);
      return null;
    };
    const Page = ({ count }: { count: number }) => {
      const { say } = usePage('orders', {
        actions: { say: action({ description: 'Say', run: () => void said.push(count) }) },
      });
      return <Child count={count} say={say} />;
    };
    const { show } = await draw(<Page count={0} />);
    show(<Page count={5} />);
    await eventually(() => expect(said).toEqual([5]));
  });

  it('has a place for the actions of no page', async () => {
    const create = vi.fn();
    const Layout = () => {
      useAppActions({ create: action({ description: 'Create an order', run: create }) });
      return null;
    };
    const { bridge } = await draw(<Layout />, { redrawTimeout: 1 });
    expect((await bridge.run({ name: 'app_create' })).status).toBe('done');
    expect(create).toHaveBeenCalledOnce();
  });
});

describe('BridgeProvider', () => {
  it('goes with the newest navigate', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const Page = ({ count }: { count: number }) => {
      usePage('orders', { shows: { count } });
      return null;
    };
    const { bridge, show } = await draw(<Page count={1} />, { navigate: first });
    show(<Page count={2} />, { navigate: second });
    await eventually(() => expect(bridge.describe().open[0]?.shows.count).toBe(2));
    await bridge.run({ name: 'openPage', input: { page: 'orders' } });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('/orders');
  });

  it('says so when it is missing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Lost = () => {
      useBridge();
      return null;
    };
    expect(() => renderToString(<Lost />)).toThrow('BridgeProvider');
  });
});
