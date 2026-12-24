import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { type Action, action } from '../../src/core/index.js';
import { setUp } from './kit.js';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const id = z.object({ id: z.string() });

/** A page whose cancel asks first, and what it cancelled. */
function withCancel(confirm: Action['confirm'] = true) {
  const kit = setUp();
  const cancelled: string[] = [];
  const actions = {
    cancel: action({
      description: 'Cancel an order',
      input: id,
      confirm: confirm as boolean,
      run: ({ id }) => {
        cancelled.push(id);
      },
    }),
    look: action({ description: 'Look', run: () => 'seen' }),
  };
  return { ...kit, cancelled, actions, page: kit.bridge.page('orders', { actions }) };
}

const CANCEL = { name: 'orders_cancel', input: { id: '7' } };

describe('asking first', () => {
  it('waits for a tap, shows what it would do, and lets the calls behind it go on', async () => {
    const { bridge, cancelled, results } = withCancel();
    const [asked, looked] = await Promise.all([
      bridge.run(CANCEL),
      bridge.run({ name: 'orders_look' }),
    ]);
    expect(asked).toEqual({ status: 'waiting', name: 'orders_cancel', id: '1' });
    expect(looked.status).toBe('done');
    expect(cancelled).toEqual([]);
    expect(results.map(({ status }) => status)).toEqual(['done']);
    expect(bridge.waiting.get()).toEqual([
      {
        id: '1',
        name: 'orders_cancel',
        page: 'orders',
        action: 'cancel',
        description: 'Cancel an order',
        input: { id: '7' },
      },
    ]);
  });

  it('runs once when approved, however many times it is tapped', async () => {
    const { bridge, cancelled, results } = withCancel();
    await bridge.run(CANCEL);
    const [first, second] = await Promise.all([
      bridge.waiting.approve('1'),
      bridge.waiting.approve('1'),
    ]);
    const later = await bridge.waiting.decline('1');
    expect(first).toMatchObject({ status: 'done', name: 'orders_cancel', id: '1' });
    expect(second).toBe(first);
    expect(later).toBe(first);
    expect(cancelled).toEqual(['7']);
    expect(bridge.waiting.get()).toEqual([]);
    expect(results.map(({ status }) => status)).toEqual(['done']);
  });

  it('does nothing when declined, and approving after that does nothing either', async () => {
    const { bridge, cancelled } = withCancel();
    await bridge.run(CANCEL);
    expect(await bridge.waiting.decline('1')).toEqual({
      status: 'declined',
      name: 'orders_cancel',
      id: '1',
    });
    expect((await bridge.waiting.approve('1')).status).toBe('declined');
    expect(cancelled).toEqual([]);
  });

  it('runs what was asked, even when the page changed before the tap', async () => {
    const { bridge } = setUp();
    const cancelled: string[] = [];
    const draw = (selected: string) => ({
      actions: {
        cancelSelected: action({
          description: 'Cancel the selected order',
          confirm: true,
          run: () => void cancelled.push(selected),
        }),
      },
    });
    const page = bridge.page('orders', draw('2104'));
    await bridge.run({ name: 'orders_cancelSelected' });
    page.update(draw('9999'));
    await bridge.waiting.approve('1');
    expect(cancelled).toEqual(['2104']);
  });

  it('goes away when its page closes or the action leaves the page', async () => {
    const { bridge, page, cancelled, results, actions } = withCancel();
    await bridge.run(CANCEL);
    await bridge.run(CANCEL);
    page.update({ actions: { look: actions.look } });
    expect(bridge.waiting.get()).toEqual([]);
    page.update({ actions });
    expect(await bridge.waiting.approve('1')).toEqual({
      status: 'gone',
      name: 'orders_cancel',
      id: '1',
    });
    await bridge.run(CANCEL);
    page.close();
    expect((await bridge.waiting.approve('3')).status).toBe('gone');
    expect(cancelled).toEqual([]);
    expect(results.map(({ status }) => status)).toEqual(['gone', 'gone', 'gone']);
  });

  it('says gone when the page closes after the tap and before its turn', async () => {
    const { bridge, page, cancelled } = withCancel();
    await bridge.run(CANCEL);
    const slow = bridge.run({ name: 'orders_look' });
    const approved = bridge.waiting.approve('1');
    page.close();
    await slow;
    expect((await approved).status).toBe('gone');
    expect(cancelled).toEqual([]);
  });

  it('answers a tap on something that never was', async () => {
    const { bridge } = setUp();
    expect(await bridge.waiting.approve('42')).toEqual({ status: 'gone', name: '', id: '42' });
  });

  it('asks only for the inputs that need it, and asks when that check breaks', async () => {
    const some = withCancel((input) => input.id === '7');
    expect((await some.bridge.run(CANCEL)).status).toBe('waiting');
    expect((await some.bridge.run({ name: 'orders_cancel', input: { id: '8' } })).status).toBe(
      'done',
    );
    expect(some.bridge.describe().actions[0]?.confirm).toBe(true);
    const broken = withCancel(() => {
      throw new Error('oops');
    });
    expect((await broken.bridge.run(CANCEL)).status).toBe('waiting');
    const vague = withCancel((() => undefined) as unknown as Action['confirm']);
    expect((await vague.bridge.run(CANCEL)).status).toBe('waiting');
  });

  it('never asks for an input that is wrong', async () => {
    const { bridge } = withCancel();
    const result = await bridge.run({ name: 'orders_cancel', input: { id: 7 } });
    expect(result.status).toBe('invalid');
    expect(bridge.waiting.get()).toEqual([]);
  });
});
