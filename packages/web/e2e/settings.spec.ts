import { expect, test } from '@playwright/test';

test.describe('Settings: work mode (example data, CA-46)', () => {
  test('saves a mode, which then reaches the prompts on Dispatch', async ({ page }) => {
    await page.goto('/p/cooperationai/dispatch');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const modes = page.getByRole('radiogroup', { name: 'Work mode' });
    await expect(modes.getByRole('radio')).toHaveCount(5);
    await expect(modes.getByRole('radio', { name: 'Safe' })).toBeChecked();
    const save = page.getByRole('button', { name: 'Save the mode' });
    await expect(save).toBeDisabled();

    await modes.getByRole('radio', { name: 'No tests' }).check();
    await save.click();
    await expect(page.getByRole('status')).toHaveText('Work mode: No tests.');
    await expect(save).toBeDisabled();

    await page.getByRole('link', { name: 'Dispatch' }).click();
    await expect(page.getByText('Work mode: No tests').first()).toBeAttached();
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(modes.getByRole('radio', { name: 'No tests' })).toBeChecked();
  });

  test('Turbo plus asks first and is not saved when the owner says no; in Polish', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/settings');
    await page.getByLabel('Language').selectOption('pl');
    const plus = page.getByRole('radio', { name: 'Turbo plus' });
    await plus.check();
    let question = '';
    page.once('dialog', (dialog) => {
      question = dialog.message();
      void dialog.dismiss();
    });
    await page.getByRole('button', { name: 'Zapisz tryb' }).click();
    await expect.poll(() => question).toContain('bez Twojego kliknięcia');
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zapisz tryb' })).toBeEnabled();

    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Zapisz tryb' }).click();
    await expect(page.getByRole('status')).toHaveText('Tryb pracy: Turbo plus.');
  });
});
