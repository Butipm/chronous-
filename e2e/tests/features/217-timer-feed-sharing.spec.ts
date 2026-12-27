import { expect, test } from '../fixtures/override';

test('turning feed sharing off keeps the address and sharing again takes one click', async ({ context }) => {
  const timerPage = await context.newPage();
  const controlPage = await context.newPage();
  await timerPage.goto('/timer');
  await controlPage.goto('/timercontrol');

  // set an address from the timer view without typing a protocol - local tools default to http
  await timerPage.getByRole('button', { name: 'Set the feed URL' }).click();
  const input = timerPage.getByPlaceholder('Paste a URL to show here (FreeShow, ProPresenter output, YouTube...)');
  await input.fill('localhost:5505');
  await input.press('Enter');

  await expect(timerPage.locator('.feed-frame')).toHaveAttribute('src', 'http://localhost:5505/');
  await expect(controlPage.locator('.feed-frame')).toHaveAttribute('src', 'http://localhost:5505/');

  // turning sharing off stops the feed on every screen and keeps the address in the input
  await timerPage.getByRole('button', { name: 'Stop sharing the feed' }).click();
  await expect(timerPage.locator('.feed-frame')).toHaveCount(0);
  await expect(controlPage.locator('.feed-frame')).toHaveCount(0);
  await expect(input).toHaveValue('http://localhost:5505/');
  await expect(timerPage.getByRole('button', { name: 'Share the feed' })).toBeVisible();

  // one click puts the saved address back on air on every screen
  await timerPage.getByRole('button', { name: 'Share the feed' }).click();
  await expect(timerPage.locator('.feed-frame')).toHaveAttribute('src', 'http://localhost:5505/');
  await expect(controlPage.locator('.feed-frame')).toHaveAttribute('src', 'http://localhost:5505/');

  // a separate Clear action removes the saved address
  await timerPage.getByRole('button', { name: 'Edit feed address' }).click();
  await timerPage.getByRole('button', { name: 'Clear feed address' }).click();
  await expect(timerPage.locator('.feed-frame')).toHaveCount(0);
  await expect(controlPage.locator('.feed-frame')).toHaveCount(0);
  await expect(timerPage.getByRole('button', { name: 'Set the feed URL' })).toBeVisible();
});
