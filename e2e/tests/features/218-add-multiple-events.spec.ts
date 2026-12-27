import { expect, test } from '../fixtures/override';

test('adds several events at once from the modal', async ({ page }) => {
  await page.goto('/editor');
  const editButton = page.getByRole('button', { name: 'Edit' });
  await editButton.waitFor({ state: 'visible', timeout: 15_000 });
  await editButton.click();

  // start from an empty rundown so the new rows are the only events
  await page.getByRole('button', { name: 'Rundown menu' }).click();
  await page.getByRole('menuitem', { name: 'Clear all' }).click();
  await page.getByRole('button', { name: 'Delete all' }).click();
  await expect(page.getByTestId('rundown-event')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add multiple' }).first().click();
  const modal = page.getByRole('dialog', { name: 'Add multiple events' });
  await expect(modal).toBeVisible();

  await modal.getByLabel('Row 1 title').fill('Batch Alpha');
  await modal.getByLabel('Row 1 duration').fill('00:10:00');
  await modal.getByLabel('Row 1 start').fill('09:00:00');

  await modal.getByRole('button', { name: 'Add row' }).click();
  await modal.getByLabel('Row 2 title').fill('Batch Beta');
  await modal.getByLabel('Row 2 duration').fill('00:05:00');
  await expect(modal.getByLabel('Row 2 start')).toHaveValue('09:10:00');
  await modal.getByLabel('Row 2 note').fill('second session');

  // Enter on the last field of the last row adds another row; an empty row is ignored on save
  await modal.getByLabel('Row 2 note').press('Enter');
  await expect(modal.getByLabel('Row 3 title')).toBeFocused();

  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(modal).toBeHidden();

  await expect(page.getByTestId('rundown-event')).toHaveCount(2);
  await expect(page.getByTestId('entry-1').getByTestId('time-input-timeStart')).toHaveValue('09:00:00');
  await expect(page.getByTestId('entry-1').getByTestId('time-input-duration')).toHaveValue('00:10:00');
  await expect(page.getByTestId('entry-2').getByTestId('time-input-timeStart')).toHaveValue('09:10:00');
  await expect(page.getByTestId('entry-2').getByTestId('time-input-duration')).toHaveValue('00:05:00');
  await expect(page.getByTestId('entry-1').getByPlaceholder('Event title')).toHaveValue('Batch Alpha');
  await expect(page.getByTestId('entry-2').getByPlaceholder('Event title')).toHaveValue('Batch Beta');
});
