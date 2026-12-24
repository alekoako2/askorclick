import { accessible, ask, expect, LOOKS, shownPage, test, view } from './kit.js';

for (const look of LOOKS) {
  test.describe(look, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(`/${look}/`);
    });

    test('the chat opens the page it needs, waits for a tap, and then does it', async ({
      page,
    }) => {
      await page.goto(`/${look}/#/plants`);
      await view(page, 'Chat').click();
      await expect(shownPage(page)).toBeHidden();
      await ask(page, 'Cancel order 2104');
      const card = page.getByRole('region', { name: 'Needs your OK' });
      await expect(card).toContainText('2104');
      await expect(view(page, 'Split')).toBeChecked();
      await expect(page).toHaveURL(/#\/orders$/);
      await expect(page.getByText('cancelled', { exact: true })).toHaveCount(0);
      await accessible(page);
      await card.getByRole('button', { name: 'Yes, do it' }).click();
      await expect(card).toBeHidden();
      await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
      await expect(page.getByText('Done, that order is cancelled.')).toBeVisible();
    });

    test('No leaves the order alone', async ({ page }) => {
      await ask(page, 'Cancel order 2104');
      await page.getByRole('button', { name: 'No', exact: true }).click();
      await expect(page.getByText('OK, I left it as it is.')).toBeVisible();
      await expect(page.getByText('cancelled', { exact: true })).toHaveCount(0);
    });

    test('the button does the same thing right away', async ({ page }) => {
      await page.getByRole('button', { name: /^2104/ }).click();
      await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
      await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Needs your OK' })).toHaveCount(0);
    });

    test('the chat knows what the person did with the buttons', async ({ page }) => {
      await page.getByRole('button', { name: /^2106/ }).click();
      await ask(page, 'What is on the screen?');
      await expect(page.getByText('with 6 on it, and order 2106')).toBeVisible();
      await ask(page, 'Send order 2105');
      await expect(page.getByText('Order 2105 is already sent.')).toBeVisible();
    });

    test('a filter from the chat is in the url, so Back takes it off', async ({ page }) => {
      await ask(page, 'Show late orders');
      await expect(page).toHaveURL(/status=late/);
      await expect(page.getByText('These are the late orders.')).toBeVisible();
      await expect(page.getByRole('button', { name: /^2107/ })).toHaveCount(0);
      await page.goBack();
      await expect(page.getByRole('button', { name: /^2107/ })).toBeVisible();
    });

    test('a half written message survives every view, and so does the view a reload', async ({
      page,
    }) => {
      const box = page.getByRole('textbox', { name: 'Message' });
      await box.fill('Water the');
      for (const name of ['Page', 'Chat', 'Split', 'Page'] as const) {
        await view(page, name).click();
        await expect(view(page, name)).toBeChecked();
      }
      await expect(box).toHaveValue('Water the');
      await page.reload();
      await expect(view(page, 'Page')).toBeChecked();
    });

    test('the switch works with the keyboard, and the focus never gets lost', async ({
      page,
    }) => {
      await view(page, 'Split').focus();
      await page.keyboard.press('ArrowRight');
      await expect(view(page, 'Chat')).toBeChecked();
      await expect(view(page, 'Chat')).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(view(page, 'Split')).toBeChecked();
      await page.getByRole('button', { name: /^2106/ }).focus();
      await page.evaluate(() => {
        document.querySelector<HTMLElement>('[role="radio"]')?.click();
      });
      await expect(page.getByRole('region', { name: 'Chat', exact: true })).toBeFocused();
    });

    test('every view is accessible', async ({ page }) => {
      for (const name of ['Chat', 'Page', 'Split'] as const) {
        await view(page, name).click();
        await accessible(page);
      }
      await page.goto(`/${look}/#/plants`);
      await expect(page.getByRole('heading', { name: 'Plants' })).toBeVisible();
      await accessible(page);
    });
  });
}
