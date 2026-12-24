// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Drawn } from './serverScreen.js';

it('draws the first view on a server with no window, without a complaint', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(typeof window).toBe('undefined');
  const html = renderToString(<Drawn />);
  expect(html).toContain('data-view="split"');
  expect(html).toContain('data-shape="side"');
  expect(error).not.toHaveBeenCalled();
});
