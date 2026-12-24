import { accessible, ask, expect, LOOKS, shownPage, test, view } from './kit.js';

for (const look of LOOKS) {
  test(`${look} on a phone has a chat and a page, and no Split`, async ({ page }) => {
    await page.goto(`/${look}/`);
    await expect(view(page, 'Split')).toHaveCount(0);
    await expect(view(page, 'Page')).toBeChecked();
    await expect(shownPage(page)).toBeVisible();
    await view(page, 'Chat').click();
    await expect(shownPage(page)).toBeHidden();
    await ask(page, 'Water the olive trees');
    await expect(view(page, 'Page')).toBeChecked();
    await expect(page.getByText('The olive trees are watered.')).toBeVisible();
    await accessible(page);
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(wide).toBe(false);
  });
}
