import { expect, test } from '@playwright/test';

test.describe('Auto-dispatch on Dispatch (example data, CA-31)', () => {
  test('off by default; pick agents, turn on, see what waits, pause; in Polish', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/dispatch');
    const panel = page.getByRole('region', { name: 'Auto-dispatch' });
    await expect(panel).toBeVisible();
    await expect(panel.locator('[data-auto-dispatch-state]')).toHaveText('Off.');
    const turnOn = panel.getByRole('button', { name: 'Turn on' });
    await expect(turnOn).toBeDisabled();
    await expect(panel).toContainText('Pick at least one agent to turn it on.');

    await panel.getByRole('checkbox', { name: 'Claude Code' }).check();
    await panel.getByRole('checkbox', { name: 'Codex' }).check();
    await expect(turnOn).toBeEnabled();
    await turnOn.click();
    await expect(panel.locator('[data-auto-dispatch-state]')).toHaveText(
      'On: looking for work every few seconds.',
    );
    await expect(panel.locator('[data-auto-dispatch-waiting]')).toContainText(
      'CA-05 — its files overlap CA-04',
    );

    await panel.getByRole('button', { name: 'Pause' }).click();
    await expect(panel.locator('[data-auto-dispatch-state]')).toHaveText('Off.');
    await expect(panel.getByRole('checkbox', { name: 'Claude Code' })).toBeChecked();

    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    const pl = page.getByRole('region', { name: 'Automatyczne przydzielanie' });
    await expect(pl.getByRole('button', { name: 'Włącz' })).toBeEnabled();
    await expect(pl).toContainText('Nigdy nie scala.');
  });
});
