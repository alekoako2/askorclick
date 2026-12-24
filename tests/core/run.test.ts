import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ActionError, action, type Call } from '../../src/core/index.js';
import { setUp, tick } from './kit.js';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const id = z.object({ id: z.string() });

describe('run', () => {
  it('runs an action with its checked input and gives back what it returned', async () => {
    const { bridge, results } = setUp();
    const run = vi.fn(({ count }: { count: number }) => ({ total: count * 2 }));
    bridge.page('orders', {
      actions: {
        add: action({
          description: 'Add',
          input: z.object({ count: z.number().default(4) }),
          run,
        }),
      },
    });
    const result = await bridge.run({ name: 'orders_add', input: {} });
    expect(run).toHaveBeenCalledWith({ count: 4 }, { signal: expect.any(AbortSignal) });
    expect(result).toMatchObject({ status: 'done', name: 'orders_add', value: { total: 8 } });
    expect(results).toEqual([result]);
  });

  it('gives a context from after the redraw', async () => {
    const { bridge } = setUp();
    let selected: string | null = null;
    const contribution = () => ({
      shows: { selected },
      actions: {
        open: action({
          description: 'Open',
          input: id,
          run: (input: { id: string }) => {
            selected = input.id;
            setTimeout(() => page.update(contribution()), 5);
          },
        }),
      },
    });
    const page = bridge.page('orders', contribution());
    const result = await bridge.run({ name: 'orders_open', input: { id: '7' } });
    expect(result).toMatchObject({ context: { open: [{ shows: { selected: '7' } }] } });
  });

  it('says what is wrong with an input, and where', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    bridge.page('orders', {
      actions: {
        edit: action({
          description: 'Edit',
          input: z.object({ lines: z.array(z.object({ count: z.number() })) }),
          run,
        }),
      },
    });
    const result = await bridge.run({
      name: 'orders_edit',
      input: { lines: [{ count: 'two' }] },
    });
    expect(result).toMatchObject({ status: 'invalid', issues: [{ path: 'lines.0.count' }] });
    expect(run).not.toHaveBeenCalled();
  });

  it('answers rubbish from a model without throwing', async () => {
    const { bridge } = setUp();
    const run = vi.fn(() => 'ok');
    bridge.page('orders', { actions: { refresh: action({ description: 'Refresh', run }) } });
    const unknown = {
      status: 'unknown',
      available: ['orders_refresh', 'openPage', 'showView'],
    };
    for (const call of [
      undefined,
      null,
      {},
      { name: 7 },
      { name: 'nope' },
      { name: '__proto__' },
    ]) {
      expect(await bridge.run(call as unknown as Call)).toMatchObject(unknown);
    }
    for (const input of [null, undefined, {}, 'text', { extra: 1 }]) {
      expect(await bridge.run({ name: 'orders_refresh', input })).toMatchObject({
        value: 'ok',
      });
    }
    expect(run).toHaveBeenCalledTimes(5);
    expect(run.mock.calls[0]).toEqual([undefined, { signal: expect.any(AbortSignal) }]);
  });

  it('keeps an error in the app unless it is an ActionError', async () => {
    const { bridge } = setUp();
    const fail = (error: Error) =>
      action({
        description: 'Fail',
        run: async () => {
          throw error;
        },
      });
    bridge.page('orders', {
      actions: {
        secret: fail(new Error('password is hunter2')),
        plain: fail(new ActionError('That order already left.')),
      },
    });
    const secret = await bridge.run({ name: 'orders_secret' });
    expect(secret.status).toBe('failed');
    expect(JSON.stringify(secret)).not.toContain('hunter2');
    expect(await bridge.run({ name: 'orders_plain' })).toEqual({
      status: 'failed',
      name: 'orders_plain',
      message: 'That order already left.',
    });
  });

  it('leaves out a returned value that is not JSON, and says so to the developer', async () => {
    const { bridge, problems } = setUp();
    bridge.page('orders', {
      actions: { get: action({ description: 'Get', run: () => new Map() }) },
    });
    const result = await bridge.run({ name: 'orders_get' });
    expect(result.status).toBe('done');
    expect(result).not.toHaveProperty('value');
    expect(problems.map(({ code }) => code)).toEqual(['not-json']);
  });

  it('runs calls one at a time, and looks each one up when its turn comes', async () => {
    const { bridge } = setUp();
    const order: string[] = [];
    bridge.page('orders', {
      actions: {
        slow: action({
          description: 'Slow',
          run: async () => {
            order.push('slow starts');
            await tick(10);
            order.push('slow ends');
            bridge.page('customers', {
              actions: { next: action({ description: 'Next', run: () => order.push('next') }) },
            });
          },
        }),
      },
    });
    const results = await Promise.all([
      bridge.run({ name: 'orders_slow' }),
      bridge.run({ name: 'customers_next' }),
    ]);
    expect(results.map(({ status }) => status)).toEqual(['done', 'done']);
    expect(order).toEqual(['slow starts', 'slow ends', 'next']);
  });

  it('gives up on an action that takes too long, stops it, and goes on', async () => {
    const { bridge } = setUp({ actionTimeout: 20 });
    let stopped = false;
    bridge.page('orders', {
      actions: {
        forever: action({
          description: 'Forever',
          run: (_, { signal }) => {
            signal.addEventListener('abort', () => {
              stopped = true;
            });
            return new Promise(() => {});
          },
        }),
        quick: action({ description: 'Quick', run: () => 1 }),
      },
    });
    const [forever, quick] = await Promise.all([
      bridge.run({ name: 'orders_forever' }),
      bridge.run({ name: 'orders_quick' }),
    ]);
    expect(forever).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('long'),
    });
    expect(stopped).toBe(true);
    expect(quick.status).toBe('done');
  });

  it('does not run an action whose page closed while it waited for its turn', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    const page = bridge.page('orders', {
      actions: {
        leave: action({ description: 'Leave', run: () => page.close() }),
        late: action({ description: 'Late', run }),
      },
    });
    const [, late] = await Promise.all([
      bridge.run({ name: 'orders_leave' }),
      bridge.run({ name: 'orders_late' }),
    ]);
    expect(late.status).toBe('unknown');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('openPage', () => {
  it('goes to the url and is done once the page is there, with its actions', async () => {
    const { bridge, went } = setUp({
      navigate: (url) => {
        went.push(url);
        setTimeout(
          () =>
            bridge.page('orders', {
              shows: { status: 'late' },
              actions: { refresh: action({ description: 'Refresh', run: () => 'fresh' }) },
            }),
          10,
        );
      },
    });
    const [opened, refreshed] = await Promise.all([
      bridge.run({ name: 'openPage', input: { page: 'orders', input: { status: 'late' } } }),
      bridge.run({ name: 'orders_refresh' }),
    ]);
    expect(went).toEqual(['/orders?status=late']);
    expect(opened).toMatchObject({
      status: 'done',
      context: { view: 'split', open: [{ page: 'orders', shows: { status: 'late' } }] },
    });
    expect(refreshed).toMatchObject({ value: 'fresh' });
  });

  it('is done for a page that is open already, even when nothing changes', async () => {
    const { bridge, went } = setUp();
    bridge.page('customers', {});
    const result = await bridge.run({ name: 'openPage', input: { page: 'customers' } });
    expect(went).toEqual(['/customers']);
    expect(result.status).toBe('done');
  });

  it('says so when the page does not open, or the router breaks', async () => {
    const { bridge } = setUp({ pageTimeout: 20 });
    expect(await bridge.run({ name: 'openPage', input: { page: 'orders' } })).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('orders'),
    });
    const broken = setUp({
      navigate: () => {
        throw new Error('no router');
      },
    });
    const result = await broken.bridge.run({ name: 'openPage', input: { page: 'orders' } });
    expect(result.status).toBe('failed');
    expect(broken.bridge.views.get().view).toBe('chat');
  });

  it('checks the page and its input before it goes anywhere', async () => {
    const { bridge, went } = setUp();
    for (const input of [undefined, {}, { page: 'nope' }, { page: 'constructor' }]) {
      expect(await bridge.run({ name: 'openPage', input })).toMatchObject({
        status: 'invalid',
        issues: [{ path: 'page', message: 'Use one of: orders, customers.' }],
      });
    }
    const wrong = { page: 'orders', input: { status: 'old' } };
    expect(await bridge.run({ name: 'openPage', input: wrong })).toMatchObject({
      status: 'invalid',
      issues: [{ path: 'input.status' }],
    });
    expect(went).toEqual([]);
  });
});
