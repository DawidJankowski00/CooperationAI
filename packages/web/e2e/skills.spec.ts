import { expect, test } from '@playwright/test';

const SKILLS = '/p/cooperationai/skills';

test.describe('Skills page (example data)', () => {
  test('a proposal shows its source, scripts warning, preview and files; Install moves it to installed', async ({
    page,
  }) => {
    await page.goto(SKILLS);
    await expect(page.getByRole('heading', { level: 1, name: 'Skills' })).toBeVisible();
    await expect(page.getByText(/Trusted sources .*anthropics\/skills/)).toBeVisible();
    const proposal = page.locator('[data-skill="vite-turbo"]');
    await expect(proposal).toContainText('from someone/skills at f00dfee');
    await expect(proposal.getByRole('note')).toContainText('This skill contains scripts');
    await expect(proposal.getByLabel('Preview of vite-turbo')).toContainText(
      'Run scripts/setup.sh',
    );
    await expect(proposal).toContainText('Files: scripts/setup.sh, SKILL.md');

    await page.getByRole('button', { name: 'Install vite-turbo' }).click();
    await expect(page.getByRole('status')).toHaveText('Installed vite-turbo.');
    await expect(page.getByText('No proposals.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: /Installed/ }).or(page.locator('#skills-installed')),
    ).toBeVisible();
    await expect(page.locator('li[data-skill="vite-turbo"]')).toContainText('has scripts');
  });

  test('update shows the diff before applying; remove; own skills cannot be removed here', async ({
    page,
  }) => {
    await page.goto(SKILLS);
    await expect(page.getByRole('button', { name: 'Remove coop-plan' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Check react-best-practices for an update' }).click();
    const diff = page.getByRole('region', { name: 'Changes in react-best-practices' });
    await expect(diff).toContainText('- Prefer class components.');
    await expect(diff).toContainText('+ Prefer function components.');
    await diff.getByRole('button', { name: 'Apply the update' }).click();
    await expect(page.getByRole('status')).toHaveText('Updated react-best-practices.');
    await expect(page.locator('li[data-skill="react-best-practices"]')).toContainText('abcdef1');

    await page.getByRole('button', { name: 'Remove react-best-practices' }).click();
    await expect(page.getByRole('status')).toHaveText('Removed react-best-practices.');
    await expect(page.locator('li[data-skill="react-best-practices"]')).toHaveCount(0);
  });

  test('search reports what was installed and proposed; Polish', async ({ page }) => {
    await page.goto(SKILLS);
    await page.getByRole('button', { name: 'Search for skills for this project' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Searched for: react, vite. Installed: —. Proposed: vite-turbo.',
    );
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(page.getByRole('heading', { level: 1, name: 'Skille' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zainstaluj vite-turbo' })).toBeVisible();
  });
});
