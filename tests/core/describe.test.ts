import { toStandardJsonSchema } from '@valibot/to-json-schema';
import { type } from 'arktype';
import * as v from 'valibot';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { action, defineApp } from '../../src/core/index.js';
import { setUp } from './kit.js';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const open = action({
  description: 'Open one order',
  input: z.object({ id: z.string() }),
  run: () => {},
});

describe('describe', () => {
  it('gives the page, what it shows and what can be done there, as plain JSON', () => {
    const { bridge } = setUp();
    bridge.page('orders', {
      shows: { status: 'late', selected: undefined },
      actions: { open },
    });
    const context = bridge.describe();
    expect(JSON.parse(JSON.stringify(context))).toEqual(context);
    expect(context.version).toBe(1);
    expect(context.view).toBe('chat');
    expect(context.open).toEqual([{ page: 'orders', shows: { status: 'late' } }]);
    expect(context.actions.map(({ name }) => name)).toEqual([
      'orders_open',
      'openPage',
      'showView',
    ]);
    expect(context.actions[0]).toMatchObject({
      description: 'Open one order',
      confirm: false,
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    });
    expect(context.actions[0]?.inputSchema).not.toHaveProperty('$schema');
  });

  it('lists every page the chat can open with its input, also the ones not on the screen', () => {
    const { bridge } = setUp();
    const { pages, actions, open } = bridge.describe();
    expect(open).toEqual([]);
    expect(pages.map(({ id }) => id)).toEqual(['orders', 'customers']);
    expect(pages[0]?.inputSchema).toMatchObject({
      properties: { status: { enum: ['new', 'late'] } },
    });
    expect(actions[0]?.inputSchema).toMatchObject({
      properties: { page: { enum: ['orders', 'customers'] } },
    });
  });

  it('leaves out the built in actions that are turned off', () => {
    const { bridge } = setUp({ openPage: false, showView: false });
    expect(bridge.describe()).toMatchObject({ actions: [], pages: [] });
  });

  it('merges the components of one page, and shows two pages when two are open', () => {
    const { bridge } = setUp();
    bridge.page('orders', { shows: { status: 'new' } });
    const panel = bridge.page('orders', { shows: { panel: 'history' }, actions: { open } });
    bridge.page('customers', { shows: { count: 3 } });
    expect(bridge.describe().open).toEqual([
      { page: 'orders', shows: { status: 'new', panel: 'history' } },
      { page: 'customers', shows: { count: 3 } },
    ]);
    panel.close();
    expect(bridge.describe().open[0]).toEqual({ page: 'orders', shows: { status: 'new' } });
    expect(bridge.describe().actions.map(({ name }) => name)).not.toContain('orders_open');
  });

  it('lets a page go once its last component closed, and closing twice does nothing', () => {
    const { bridge } = setUp();
    const first = bridge.page('orders', {});
    const second = bridge.page('orders', {});
    first.close();
    first.close();
    expect(bridge.describe().open).toHaveLength(1);
    second.close();
    expect(bridge.describe().open).toHaveLength(0);
  });

  it('gives the actions of no page their own name and shows no page for them', () => {
    const { bridge } = setUp();
    bridge.appActions({ create: action({ description: 'Create an order', run: () => {} }) });
    const { open, actions } = bridge.describe();
    expect(open).toEqual([]);
    expect(actions[0]).toEqual({
      name: 'app_create',
      description: 'Create an order',
      inputSchema: { type: 'object', properties: {} },
      confirm: false,
    });
  });

  it('describes ArkType and Valibot inputs too', () => {
    const { bridge } = setUp();
    bridge.page('orders', {
      actions: {
        ark: action({ description: 'a', input: type({ id: 'string' }), run: () => {} }),
        vali: action({
          description: 'v',
          input: toStandardJsonSchema(v.object({ id: v.string() })),
          run: () => {},
        }),
      },
    });
    const [ark, vali] = bridge.describe().actions;
    for (const tool of [ark, vali]) {
      expect(tool?.inputSchema).toMatchObject({
        type: 'object',
        properties: { id: { type: 'string' } },
      });
    }
  });
});

describe('problems', () => {
  it('tells about a page nobody defined, once, and carries on', () => {
    const { bridge, problems } = setUp();
    const page = bridge.page('ordrs', { shows: { a: 1 } });
    bridge.page('ordrs', {});
    page.update({});
    page.close();
    expect(problems.map(({ code }) => code)).toEqual(['unknown-page']);
    expect(bridge.describe().open).toEqual([]);
  });

  it('leaves out only the action or the value that is wrong', () => {
    const { bridge, problems } = setUp();
    bridge.page('orders', {
      shows: { good: 1, date: new Date(), call: () => {} },
      actions: {
        open,
        'not a name': open,
        list: action({ description: 'x', input: z.array(z.string()), run: () => {} }),
        odd: action({ description: 'x', input: z.object({ at: z.date() }), run: () => {} }),
      },
    });
    const { open: pages, actions } = bridge.describe();
    bridge.describe();
    expect(pages[0]?.shows).toEqual({ good: 1 });
    expect(actions[0]?.name).toBe('orders_open');
    expect(actions[1]?.name).toBe('openPage');
    expect(problems.map(({ code, name }) => [code, name])).toEqual([
      ['bad-name', 'not a name'],
      ['bad-schema', 'list'],
      ['bad-schema', 'odd'],
      ['not-json', 'date'],
      ['not-json', 'call'],
    ]);
  });

  it('keeps the first of two with one name, and the second takes over when it closes', async () => {
    const { bridge, problems } = setUp();
    const say = (word: string) => action({ description: word, run: () => word });
    const first = bridge.page('orders', { shows: { a: 1 }, actions: { say: say('first') } });
    bridge.page('orders', { shows: { a: 2 }, actions: { say: say('second') } });
    expect(await bridge.run({ name: 'orders_say' })).toMatchObject({ value: 'first' });
    expect(bridge.describe().open[0]?.shows).toEqual({ a: 1 });
    first.close();
    expect(await bridge.run({ name: 'orders_say' })).toMatchObject({ value: 'second' });
    expect(problems.map(({ code }) => code)).toEqual(['duplicate-action', 'duplicate-shows']);
  });

  it('says when a page shows a lot, and still sends it', () => {
    const { bridge, problems } = setUp();
    bridge.page('orders', { shows: { text: 'x'.repeat(5_000) } });
    expect(bridge.describe().open[0]?.shows.text).toHaveLength(5_000);
    expect(problems.map(({ code }) => code)).toEqual(['too-big']);
  });

  it('refuses a page id a model could not use', () => {
    const page = { description: 'x', url: () => '/' };
    expect(() => defineApp({ pages: { 'my orders': page } })).toThrow('my orders');
    expect(() => defineApp({ pages: { app: page } })).toThrow('app');
  });
});
