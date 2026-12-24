import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test as base, expect, type Page } from '@playwright/test';

/** Both examples, which every browser test runs on. */
export const LOOKS = ['greenhouse', 'herbarium'];

/** A test that fails when the page logs an error or a warning. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const said: string[] = [];
    page.on('pageerror', (error) => said.push(String(error)));
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) said.push(message.text());
    });
    await use(page);
    expect(said).toEqual([]);
  },
});

export { expect };

/** Asks the chat for something. */
export async function ask(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Message' }).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}

/** The page region, which is called what its page is. */
export function shownPage(page: Page) {
  return page.getByRole('region', { name: /^(Orders|Plants)$/ });
}

/** The switch's option for a view. */
export function view(page: Page, name: 'Chat' | 'Page' | 'Split') {
  return page.getByRole('radio', { name, exact: true });
}

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Fails with every accessibility problem axe finds in what is on the screen now. */
export async function accessible(page: Page): Promise<void> {
  await page.evaluate(axe);
  const problems = await page.evaluate(async () => {
    // @ts-expect-error axe puts itself on the window
    const { violations } = await window.axe.run();
    return violations.map(({ id, nodes }: { id: string; nodes: { html: string }[] }) =>
      [id, ...nodes.map(({ html }) => html)].join('\n'),
    );
  });
  expect(problems).toEqual([]);
}
