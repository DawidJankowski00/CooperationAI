import { expect, test } from '@playwright/test';

const RUNS = '/p/cooperationai/runs';

test.describe('Run history page (example data, CA-32)', () => {
  test('shows totals per agent and per task, and every run with time, result and tokens', async ({
    page,
  }) => {
    await page.goto(RUNS);
    await expect(page.getByRole('heading', { level: 1, name: 'Run history' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Runs' })).toHaveAttribute('aria-current', 'page');

    const byAgent = page.getByRole('table', { name: 'By agent' });
    const claude = byAgent.locator('[data-run-agent="claude-code"]');
    await expect(claude).toContainText('1 succeeded, 1 stopped');
    await expect(claude).toContainText('17 min 30 s'); // 12 min 30 s + 5 min
    await expect(claude).toContainText('8 min 45 s'); // average of the two
    await expect(claude).toContainText('1,200 in / 340 out');
    await expect(byAgent.locator('[data-run-agent="codex"]')).toContainText('1 failed');

    const ca08 = page.getByRole('table', { name: 'By task' }).locator('[data-run-task="CA-08"]');
    await expect(ca08.getByRole('cell').nth(2)).toHaveText('1'); // review rounds
    await expect(ca08).toContainText('14 min');
    await expect(ca08).toContainText('26,200 in / 540 out');
    await expect(
      page.getByRole('table', { name: 'By task' }).locator('[data-run-task="CA-07"]'),
    ).toContainText('—'); // no tokens reported

    const runs = page.getByRole('table', { name: 'All runs' });
    await expect(runs.locator('tbody tr')).toHaveCount(3);
    const review = runs.locator('[data-run-id="ca-08-20261130101500-c3"]');
    await expect(review).toContainText('Reviewer');
    await expect(review).toContainText('failed');
    await expect(review).toContainText('1 min 30 s');
    await review.getByRole('link', { name: 'CA-08' }).click();
    await expect(page).toHaveURL(/\/p\/cooperationai\/tasks\/CA-08$/);
  });

  test('in Polish, and an empty project says how to start a run', async ({ page }) => {
    await page.goto(RUNS);
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Historia uruchomień' }),
    ).toBeVisible();
    const claude = page
      .getByRole('table', { name: 'Według agenta' })
      .locator('[data-run-agent="claude-code"]');
    await expect(claude).toContainText('udane: 1, zatrzymane: 1');
    // Polish groups digits only from five up, so 1200 stays as it is.
    await expect(claude).toContainText('1200 wej. / 340 wyj.');

    await page.goto('/p/demo-shop/runs');
    await expect(page.getByText('Brak uruchomień. Uruchom agenta z Dispatch.')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });
});
