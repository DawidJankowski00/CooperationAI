import { expect, test } from '@playwright/test';

test.describe('Worktrees on Settings (example data, CA-45)', () => {
  test('changes the location and moves open worktrees; a bad path is refused; back to default', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/settings');
    const panel = page.getByRole('region', { name: 'Worktrees' });
    await expect(panel.locator('[data-worktrees-folder]')).toContainText('12 GB free');
    const input = panel.getByLabel('Own folder of this project');
    await input.fill('worktrees');
    await panel.getByRole('button', { name: 'Save location' }).click();
    await expect(panel.getByRole('alert')).toContainText('Give a full path');

    await input.fill('D:\\wt');
    await expect(panel.getByRole('checkbox', { name: 'Also move' })).toBeChecked();
    await panel.getByRole('button', { name: 'Save location' }).click();
    await expect(panel.getByRole('status')).toHaveText(
      'New worktrees go to D:\\wt\\CooperationAI-wt. Moved: 1.',
    );
    await expect(panel.getByRole('row', { name: /CA-02/ })).toContainText('D:\\wt');
    await expect(panel.locator('[data-worktrees-folder]')).toContainText('500 GB free');

    await panel.getByRole('button', { name: 'Use the default' }).click();
    await expect(input).toHaveValue('');
    await expect(panel.getByRole('button', { name: 'Use the default' })).toHaveCount(0);
  });

  test('removes one and all unused after a question; an open task is kept; in Polish', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/settings');
    const panel = page.getByRole('region', { name: 'Worktrees' });
    const rows = panel.locator('tbody tr');
    await expect(rows).toHaveCount(3);
    const open = panel.getByRole('row', { name: /CA-02/ });
    await expect(open).toContainText('kept: CA-02 is not merged yet');
    await expect(open.getByRole('button')).toHaveCount(0);

    // "No" to the question removes nothing.
    page.once('dialog', (d) => void d.dismiss());
    await panel.getByRole('button', { name: 'Remove all unused (2)' }).click();
    await expect(rows).toHaveCount(3);

    page.on('dialog', (d) => void d.accept());
    await panel.getByRole('button', { name: /^Remove C:.*CA-01$/ }).click();
    await expect(rows).toHaveCount(2);
    await panel.getByRole('button', { name: 'Remove all unused (1)' }).click();
    await expect(panel.getByRole('status')).toHaveText('Removed: 1.');
    await expect(rows).toHaveCount(1);
    await expect(panel.getByRole('button', { name: 'Remove all unused (0)' })).toBeDisabled();

    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(
      page.getByRole('region', { name: 'Worktree' }).getByRole('button', {
        name: 'Usuń wszystkie nieużywane (0)',
      }),
    ).toBeVisible();
  });
});
