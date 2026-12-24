import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { action } from '../../src/core/index.js';
import { usePage, useViews, useWaiting } from '../../src/react/index.js';
import { draw, eventually, one } from './kit.js';

/** A whole small app: a switch, a chat with a draft in it, and a page. */
function Screen() {
  const { regionProps, switchProps, optionProps } = useViews();
  return (
    <>
      <div {...switchProps('View')}>
        <button {...optionProps('chat')}>Chat</button>
        <button {...optionProps('page')}>Page</button>
        <button {...optionProps('split')}>Split</button>
      </div>
      <aside {...regionProps('chat')}>
        <input />
      </aside>
      <main {...regionProps('page')}>
        <button type="button">On the page</button>
      </main>
    </>
  );
}

const options = () => [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
const checked = () => options().map((option) => option.getAttribute('aria-checked') === 'true');
const showsView = (view: string) =>
  eventually(() => {
    expect(checked()).toEqual(['chat', 'page', 'split'].map((one) => one === view));
    expect(one('main').dataset.view).toBe(view);
  });

function press(key: string): void {
  const at = document.activeElement;
  at?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('useViews', () => {
  it('puts the view on the elements of the app', async () => {
    await draw(<Screen />, { firstView: 'split' });
    await showsView('split');
    expect(one('[role="radiogroup"]').getAttribute('aria-label')).toBe('View');
    expect(one('aside').dataset.shape).toBe('side');
    options()[0]?.click();
    await showsView('chat');
    expect(one('aside').dataset.shape).toBe('full');
    expect(one('main').hidden).toBe(true);
    expect(one('main').style.display).toBe('none');
    options()[1]?.click();
    await showsView('page');
    expect(one('main').hidden).toBe(false);
    expect(one('main').style.display).toBe('');
    expect(one('aside').dataset.shape).toBe('strip');
  });

  it('keeps the elements it hides, with everything in them', async () => {
    await draw(<Screen />, { firstView: 'split', chatOnPage: 'hidden' });
    const input = one<HTMLInputElement>('input');
    input.value = 'half a mess';
    options()[1]?.click();
    await showsView('page');
    expect(one('aside').hidden).toBe(true);
    options()[2]?.click();
    await showsView('split');
    expect(one('input')).toBe(input);
    expect(input.value).toBe('half a mess');
  });

  it('works as a radio group with the arrow keys', async () => {
    await draw(<Screen />, { firstView: 'chat' });
    expect(options().map((option) => option.tabIndex)).toEqual([0, -1, -1]);
    options()[0]?.focus();
    press('ArrowRight');
    await showsView('page');
    expect(document.activeElement).toBe(options()[1]);
    press('ArrowLeft');
    await showsView('chat');
    press('ArrowUp');
    await showsView('split');
    press('a');
    await showsView('split');
  });

  it('moves the focus to the region that shows when its own hides', async () => {
    const { bridge } = await draw(<Screen />, { firstView: 'split' });
    one('main button').focus();
    bridge.views.setView('chat');
    await eventually(() => expect(document.activeElement).toBe(one('aside')));
  });
});

describe('useWaiting', () => {
  it('lists what waits, and runs it after the tap', async () => {
    const cancelled: string[] = [];
    const Page = () => {
      usePage('orders', {
        actions: {
          cancel: action({
            description: 'Cancel an order',
            input: z.object({ id: z.string() }),
            confirm: true,
            run: ({ id }) => void cancelled.push(id),
          }),
        },
      });
      const { waiting, approve, decline } = useWaiting();
      return waiting.map(({ id, input }) => (
        <article key={id}>
          <p>{JSON.stringify(input)}</p>
          <button type="button" className="yes" onClick={() => approve(id)} />
          <button type="button" className="no" onClick={() => decline(id)} />
        </article>
      ));
    };
    const { bridge, results } = await draw(<Page />, { redrawTimeout: 50 });
    const cancel = (id: string) => bridge.run({ name: 'orders_cancel', input: { id } });
    await cancel('7');
    await eventually(() => expect(one('article p').textContent).toBe('{"id":"7"}'));
    expect(cancelled).toEqual([]);
    const yes = one('.yes');
    yes.click();
    yes.click();
    await eventually(() => expect(results.map(({ status }) => status)).toEqual(['done']));
    await eventually(() => expect(document.querySelector('article')).toBeNull());
    await cancel('8');
    await eventually(() => one('.no'));
    one('.no').click();
    await eventually(() => expect(results.at(-1)?.status).toBe('declined'));
    expect(cancelled).toEqual(['7']);
  });
});
