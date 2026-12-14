import { expect, test } from '@playwright/test';

test.describe('Owner changes a task status on its page (example data, CA-44)', () => {
  test('to repair, then back to todo (frees the task); in Polish too', async ({ page }) => {
    await page.goto('/p/cooperationai/tasks/CA-03');
    const form = page.locator('[data-set-status]');
    const select = form.getByLabel('New status');
    const submit = form.getByRole('button', { name: 'Change status' });
    await expect(submit).toBeDisabled();
    // The current status is not offered.
    await expect(select.locator('option[value="review"]')).toHaveCount(0);

    await select.selectOption('repair');
    await form.getByLabel('Reason (optional, kept in the event log)').fill('tests fail on Linux');
    await submit.click();
    await expect(page.getByRole('status')).toHaveText('CA-03 is now to repair.');
    await expect(page.locator('.task-meta-grid')).toContainText('repair');

    await select.selectOption('todo');
    await submit.click();
    await expect(page.getByRole('status')).toHaveText(
      'CA-03 is now todo (back to the queue, frees the task).',
    );
    await expect(page.getByText('claude-code (claude)')).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(page.locator('[data-set-status]').getByLabel('Nowy status')).toBeVisible();
    await expect(
      page.locator('[data-set-status]').getByRole('button', { name: 'Zmień status' }),
    ).toBeVisible();
  });

  test('a status that needs an author is refused with the reason', async ({ page }) => {
    await page.goto('/p/cooperationai/tasks/CA-05');
    const form = page.locator('[data-set-status]');
    await form.getByLabel('New status').selectOption('review');
    await form.getByRole('button', { name: 'Change status' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'CA-05 has no author yet: assign it or let an agent take it first.',
    );
  });
});
