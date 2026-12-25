import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { COOP_CONFIG_DIR_ENV, readWorktreesDir, registerProject } from '@cooperationai/core';
import { createServer } from '@cooperationai/server';

const webDistLiveDir = resolve(dirname(fileURLToPath(import.meta.url)), '../dist-live');

test.describe('Settings: work mode (example data, CA-46)', () => {
  test('saves a mode, which then reaches the prompts on Dispatch', async ({ page }) => {
    await page.goto('/p/cooperationai/dispatch');
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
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
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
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

test.describe('Settings in one place (example data, CA-47)', () => {
  test('a default folder: a project without its own follows it, one with its own does not (DoD)', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/settings');
    const computer = page.getByRole('region', { name: 'Default folder for worktrees' });
    const own = page.getByRole('region', { name: 'Worktrees', exact: true });
    await expect(computer.locator('[data-computer-folder]')).toHaveText(
      'Not set: next to each repository.',
    );
    const input = computer.getByLabel('Default folder');
    await input.fill('worktrees');
    await computer.getByRole('button', { name: 'Save the default folder' }).click();
    await expect(computer.getByRole('alert')).toContainText('Give a full path');

    await input.fill('D:\\all');
    await computer.getByRole('button', { name: 'Save the default folder' }).click();
    await expect(computer.getByRole('status')).toHaveText('Default folder for worktrees: D:\\all.');
    await expect(computer.locator('[data-computer-folder]')).toContainText('800 GB free');
    await expect(own.locator('[data-worktrees-folder]')).toContainText('D:\\all\\CooperationAI-wt');

    await own.getByLabel('Own folder of this project').fill('E:\\mine');
    await own.getByRole('button', { name: 'Save location' }).click();
    await input.fill('D:\\other');
    await computer.getByRole('button', { name: 'Save the default folder' }).click();
    await expect(computer.getByRole('status')).toContainText('D:\\other');
    await expect(own.locator('[data-worktrees-folder]')).toContainText('E:\\mine');

    await own.getByRole('button', { name: 'Use the default' }).click();
    await expect(own.locator('[data-worktrees-folder]')).toContainText('D:\\other');
    await computer.getByRole('button', { name: 'Next to each repository' }).click();
    await expect(own.locator('[data-worktrees-folder]')).toContainText('C:\\dev\\CooperationAI-wt');
  });

  test('Dispatch links to Settings; the run limit and the flags are saved there; in Polish', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/dispatch');
    await expect(page.getByLabel('Parallel run limit')).toHaveCount(0);
    await page.getByRole('link', { name: 'Worktrees, run limit and permission flags' }).click();
    const runs = page.getByRole('region', { name: 'CLI run settings' });
    await runs.getByLabel('Parallel run limit').fill('5');
    await runs.getByLabel('Codex').fill(' --full-auto   --json ');
    await runs.getByRole('button', { name: 'Save CLI settings' }).click();
    await expect(runs.getByRole('status')).toHaveText('CLI run settings saved.');
    await expect(runs.getByLabel('Codex')).toHaveValue('--full-auto --json');

    await page.getByRole('link', { name: 'Dispatch', exact: true }).click();
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(runs.getByLabel('Parallel run limit')).toHaveValue('5');
    await page.getByLabel('Language').selectOption('pl');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Ten komputer',
      'Ten projekt: CooperationAI',
    ]);
  });
});

test.describe('Settings on a live server (CA-47)', () => {
  test('saves the default folder for this computer and keeps typed text over a live reload', async ({
    page,
  }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-settings-e2e-'));
    const projectDir = join(tempRoot, 'shop');
    mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });
    writeFileSync(join(projectDir, '.coop', 'config.json'), JSON.stringify({ prefix: 'SH' }));
    const registry = {
      homeDir: join(tempRoot, 'home'),
      env: { [COOP_CONFIG_DIR_ENV]: join(tempRoot, 'config') },
    };
    await registerProject({ id: 'shop', name: 'Shop', path: projectDir }, registry);
    const server = createServer({ port: 0, registry, webDistDir: webDistLiveDir });
    try {
      const { url } = await server.start();
      await page.goto(`${url}/p/shop/settings`);
      const flags = page.getByRole('region', { name: 'CLI run settings' }).getByLabel('Codex');
      await flags.fill('--not-saved-yet');

      const disk = join(tempRoot, 'disk');
      const computer = page.getByRole('region', { name: 'Default folder for worktrees' });
      await computer.getByLabel('Default folder').fill(disk);
      const reloaded = page.waitForResponse((r) => r.url().includes('/projects/shop/runs'));
      await computer.getByRole('button', { name: 'Save the default folder' }).click();
      await expect(computer.getByRole('status')).toContainText(disk);
      await expect(page.locator('[data-worktrees-folder]')).toContainText(join(disk, 'shop-wt'));
      await reloaded;
      await expect(flags).toHaveValue('--not-saved-yet');
      expect(await readWorktreesDir(projectDir, registry)).toBe(disk);
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });
});
