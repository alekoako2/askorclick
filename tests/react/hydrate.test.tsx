import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { eventually, one } from './kit.js';
import { Drawn } from './serverScreen.js';

it('takes over what the server drew, and only then goes to the remembered view', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('askorclick', JSON.stringify({ view: 'page', withPage: 'page' }));
  document.body.innerHTML = `<div id="root">${renderToString(<Drawn />)}</div>`;
  expect(one('main').dataset.view).toBe('split');
  error.mockClear();
  const recovered = vi.fn();
  const root = hydrateRoot(one('#root'), <Drawn />, { onRecoverableError: recovered });
  await eventually(() => expect(one('main').dataset.view).toBe('page'));
  expect(recovered).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  root.unmount();
});
