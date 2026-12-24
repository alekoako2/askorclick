import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { type Action, action, type Bridge, type InputSchema } from '../../src/core/index.js';
import { readJson } from '../../src/core/json.js';
import { setUp, tick } from './kit.js';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

const id = z.object({ id: z.string() });

/** The id of the only card. */
const cardOf = (bridge: Bridge) => bridge.waiting.get()[0]?.id ?? '';

/** A schema whose check takes as long as the test wants. */
function slowSchema(wait: Promise<unknown>): InputSchema<{ id: string }, { id: string }> {
  const { validate, ...rest } = id['~standard'];
  return {
    '~standard': { ...rest, validate: (value: unknown) => wait.then(() => validate(value)) },
  } as InputSchema<{ id: string }, { id: string }>;
}

describe('approvals that must not go wrong', () => {
  it('never lets a card from another bridge approve something here', async () => {
    const ask = async (kit: ReturnType<typeof setUp>, run: () => void) => {
      kit.bridge.page('orders', {
        actions: { it: action({ description: 'It', confirm: true, run }) },
      });
      await kit.bridge.run({ name: 'orders_it' });
      return cardOf(kit.bridge);
    };
    const old = await ask(setUp(), () => {});
    const now = setUp();
    const refund = vi.fn();
    await ask(now, refund);
    expect((await now.bridge.waiting.approve(old)).status).toBe('gone');
    expect(refund).not.toHaveBeenCalled();
  });

  it('asks for any confirm that is not false, also without TypeScript', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    for (const confirm of ['Are you sure?', 1, {}]) {
      const page = bridge.page('orders', {
        actions: { it: { description: 'It', confirm, run } as unknown as Action },
      });
      expect((await bridge.run({ name: 'orders_it' })).status).toBe('waiting');
      page.close();
    }
    expect(run).not.toHaveBeenCalled();
  });

  it('asks when the action starts to need it while its input is being checked', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    let checked = () => {};
    const input = slowSchema(new Promise<void>((resolve) => (checked = resolve)));
    const draw = (confirm: boolean) => ({
      actions: { it: action({ description: 'It', input, confirm, run }) },
    });
    const page = bridge.page('orders', draw(false));
    const result = bridge.run({ name: 'orders_it', input: { id: '1' } });
    await tick();
    page.update(draw(true));
    checked();
    expect((await result).status).toBe('waiting');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses an input that would show one thing on the card and be another', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    bridge.page('orders', {
      actions: {
        it: action({
          description: 'It',
          input: z.object({ order: z.any() }),
          confirm: true,
          run,
        }),
      },
    });
    const input = JSON.parse('{"order": {"__proto__": {"id": "7"}}}');
    expect((await bridge.run({ name: 'orders_it', input })).status).toBe('invalid');
    expect(bridge.waiting.get()).toEqual([]);
  });

  it('checks the input again when the action changed what it takes meanwhile', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    let checked = () => {};
    const slow = slowSchema(new Promise<void>((resolve) => (checked = resolve)));
    const page = bridge.page('orders', {
      actions: { it: action({ description: 'It', input: slow, run }) },
    });
    const result = bridge.run({ name: 'orders_it', input: { id: 'long' } });
    await tick();
    const short = z.object({ id: z.string().max(2) });
    page.update({ actions: { it: action({ description: 'It', input: short, run }) } });
    checked();
    expect((await result).status).toBe('invalid');
    expect(run).not.toHaveBeenCalled();
  });

  it('runs the input that was asked for, whatever happens to the objects around it', async () => {
    const { bridge } = setUp();
    const ran: unknown[] = [];
    bridge.page('orders', {
      actions: {
        it: action({
          description: 'It',
          input: z.object({ order: z.any() }),
          confirm: true,
          run: ({ order }) => void ran.push(order.id),
        }),
      },
    });
    const input = { order: { id: 1 } };
    await bridge.run({ name: 'orders_it', input });
    input.order.id = 2;
    const [card] = bridge.waiting.get();
    expect(card?.input).toEqual({ order: { id: 1 } });
    if (card) (card.input as typeof input).order.id = 3;
    await bridge.waiting.approve(cardOf(bridge));
    expect(ran).toEqual([1]);
  });
});

describe('a queue that never gets stuck', () => {
  it('goes on after an input check that never ends', async () => {
    const { bridge } = setUp({ actionTimeout: 20 });
    bridge.page('orders', {
      actions: {
        stuck: action({
          description: 'x',
          input: slowSchema(new Promise(() => {})),
          run: () => {},
        }),
        fine: action({ description: 'x', run: () => 1 }),
      },
    });
    const [stuck, fine] = await Promise.all([
      bridge.run({ name: 'orders_stuck', input: { id: '1' } }),
      bridge.run({ name: 'orders_fine' }),
    ]);
    expect(stuck.status).toBe('failed');
    expect(fine.status).toBe('done');
  });

  it('says done for something that was done, whatever breaks after it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bridge } = setUp({
      onProblem: () => {
        throw new Error('the reporter broke');
      },
    });
    const pay = vi.fn(() => new Map());
    const shows = {
      get broken(): string {
        throw new Error('a getter broke');
      },
    };
    bridge.page('orders', {
      shows,
      actions: { pay: action({ description: 'Pay', run: pay }) },
    });
    const result = await bridge.run({ name: 'orders_pay' });
    expect(result).toMatchObject({ status: 'done', context: { open: [{ shows: {} }] } });
    expect(pay).toHaveBeenCalledOnce();
  });

  it('takes an action that is there only sometimes, and leaves out what is no action', () => {
    const { bridge, problems } = setUp();
    const cancel = action({ description: 'Cancel', confirm: true, run: () => {} });
    const page = bridge.page('orders', { actions: { cancel: undefined } });
    const names = () => bridge.describe().actions.map(({ name }) => name);
    expect(names()).not.toContain('orders_cancel');
    page.update({ actions: { cancel, wrong: {} as Action } });
    expect(names()).toContain('orders_cancel');
    expect(names()).not.toContain('orders_wrong');
    expect(problems.map(({ code, name }) => [code, name])).toEqual([['bad-action', 'wrong']]);
  });

  it('takes a card away when its action turns undefined', async () => {
    const { bridge, results } = setUp();
    const cancel = action({ description: 'Cancel', confirm: true, run: () => {} });
    const page = bridge.page('orders', { actions: { cancel } });
    await bridge.run({ name: 'orders_cancel' });
    page.update({ actions: { cancel: undefined } });
    await tick();
    expect(bridge.waiting.get()).toEqual([]);
    expect(results.at(-1)?.status).toBe('gone');
  });

  it('waits for the redraw of its own page, not of another one', async () => {
    const { bridge } = setUp({ redrawTimeout: 1_000 });
    let selected = 'none';
    const draw = () => ({
      shows: { selected },
      actions: {
        open: action({
          description: 'Open',
          run: () => {
            selected = '7';
            setTimeout(() => clock.update({ shows: { time: 2 } }), 1);
            setTimeout(() => orders.update(draw()), 15);
          },
        }),
      },
    });
    const orders = bridge.page('orders', draw());
    const clock = bridge.page('customers', { shows: { time: 1 } });
    const result = await bridge.run({ name: 'orders_open' });
    expect(result).toMatchObject({
      context: { open: [{ shows: { selected: '7' } }, { shows: { time: 2 } }] },
    });
  });

  it('is done when the page is there, also when navigate never ends', async () => {
    const { bridge } = setUp({
      pageTimeout: 1_000,
      navigate: () => {
        setTimeout(() => bridge.page('customers', {}), 5);
        return new Promise(() => {});
      },
    });
    const result = await bridge.run({ name: 'openPage', input: { page: 'customers' } });
    expect(result).toMatchObject({ status: 'done', context: { view: 'split' } });
  });

  it('gives a page its time once, and not twice', async () => {
    const { bridge } = setUp({ pageTimeout: 150, navigate: () => new Promise(() => {}) });
    vi.useFakeTimers();
    let ended = false;
    const result = bridge.run({ name: 'openPage', input: { page: 'customers' } }).then((it) => {
      ended = true;
      return it;
    });
    await vi.advanceTimersByTimeAsync(149);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(ended).toBe(true);
    expect((await result).status).toBe('failed');
  });

  it('takes Infinity as no limit', async () => {
    const { bridge } = setUp({ actionTimeout: Number.POSITIVE_INFINITY });
    bridge.page('orders', {
      actions: { slow: action({ description: 'Slow', run: () => tick(20) }) },
    });
    expect((await bridge.run({ name: 'orders_slow' })).status).toBe('done');
  });

  it('does not run an action that left while its input was being checked', async () => {
    const { bridge } = setUp();
    const run = vi.fn();
    let checked = () => {};
    const input = slowSchema(new Promise<void>((resolve) => (checked = resolve)));
    const page = bridge.page('orders', {
      actions: { it: action({ description: 'It', input, run }) },
    });
    const result = bridge.run({ name: 'orders_it', input: { id: '1' } });
    await tick();
    page.update({});
    checked();
    expect((await result).status).toBe('unknown');
    expect(run).not.toHaveBeenCalled();
  });

  it('waits for an open page to show its new filter', async () => {
    const { bridge } = setUp({
      pageTimeout: 1_000,
      navigate: () => void setTimeout(() => page.update({ shows: { status: 'late' } }), 10),
    });
    const page = bridge.page('orders', { shows: { status: 'all' } });
    const input = { page: 'orders', input: { status: 'late' } };
    const result = await bridge.run({ name: 'openPage', input });
    expect(result).toMatchObject({ context: { open: [{ shows: { status: 'late' } }] } });
  });

  it('leaves no timer behind', async () => {
    vi.useFakeTimers();
    const { bridge } = setUp({ actionTimeout: 9_000, pageTimeout: 9_000, redrawTimeout: 10 });
    bridge.page('orders', { actions: { it: action({ description: 'It', run: () => {} }) } });
    const ran = bridge.run({ name: 'orders_it' });
    const opened = bridge.run({ name: 'openPage', input: { page: 'customers' } });
    await vi.advanceTimersByTimeAsync(20);
    bridge.page('customers', {});
    await vi.advanceTimersByTimeAsync(20);
    expect([(await ran).status, (await opened).status]).toEqual(['done', 'done']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('refuses the built in actions that are turned off', async () => {
    const { bridge, went } = setUp({ openPage: false, showView: false });
    const open = await bridge.run({ name: 'openPage', input: { page: 'orders' } });
    const show = await bridge.run({ name: 'showView', input: { view: 'split' } });
    expect([open.status, show.status]).toEqual(['unknown', 'unknown']);
    expect(went).toEqual([]);
    expect(bridge.views.get().view).toBe('chat');
  });

  it('tells every listener, also after one that throws, until it stops listening', async () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bridge } = setUp();
    bridge.onResult(() => {
      throw new Error('a listener broke');
    });
    const heard = vi.fn();
    const stop = bridge.onResult(heard);
    await bridge.run({ name: 'nope' });
    stop();
    await bridge.run({ name: 'nope' });
    expect(heard).toHaveBeenCalledOnce();
    expect(told).toHaveBeenCalledTimes(2);
  });
});

describe('what reaches the model and the developer', () => {
  it('takes only what JSON can hold', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    for (const bad of [Number.NaN, 1 / 0, loop, new Date(), new Map(), () => {}, 1n, [loop]]) {
      expect(readJson(bad)).toEqual({ ok: false });
    }
    const twice = { a: 1 };
    const good = { list: [twice, twice, null, 'x', true], none: undefined };
    expect(readJson(good)).toEqual({
      ok: true,
      value: { list: [{ a: 1 }, { a: 1 }, null, 'x', true] },
    });
  });

  it('leaves out a name that is too long for a model', () => {
    const { bridge, problems } = setUp();
    const it = action({ description: 'It', run: () => {} });
    const fits = 'a'.repeat(64 - 'orders_'.length);
    bridge.page('orders', { actions: { [fits]: it, [`${fits}a`]: it } });
    expect(bridge.describe().actions[0]?.name).toHaveLength(64);
    expect(bridge.describe().actions[1]?.name).toBe('openPage');
    expect(problems.map(({ code }) => code)).toEqual(['bad-name']);
  });

  it('gives every tool a schema of its own', () => {
    const { bridge } = setUp();
    bridge.page('orders', { actions: { it: action({ description: 'It', run: () => {} }) } });
    const [tool] = bridge.describe().actions;
    if (tool) tool.inputSchema.edited = true;
    expect(bridge.describe().actions[0]?.inputSchema).not.toHaveProperty('edited');
  });

  it('warns on the console in development, and only there', () => {
    setUp().bridge.page('nope', {});
    expect(console.warn).toHaveBeenCalledOnce();
    vi.stubEnv('NODE_ENV', 'production');
    const { bridge, problems } = setUp();
    bridge.page('nope', {});
    vi.unstubAllEnvs();
    expect(console.warn).toHaveBeenCalledOnce();
    expect(problems).toHaveLength(1);
  });
});
