import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { COOP_CONFIG_DIR_ENV, registerProject } from '@cooperationai/core';

const bin = resolve(dirname(fileURLToPath(import.meta.url)), '../../cli/dist/bin.js');

test.describe('The program on Settings (example data, CA-49)', () => {
  test('a new version is shown on every page and explained on Settings; the check can be turned off', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/graph');
    await page.getByRole('link', { name: 'New version 0.3.0' }).click();
    const app = page.getByRole('region', { name: 'CooperationAI on this computer' });
    await expect(app.locator('[data-app-version]')).toContainText(
      'Running version: 0.2.0. There is a newer one: 0.3.0.',
    );
    await expect(app).toContainText('npm install -g cooperationai@latest');
    await expect(app.locator('[data-outdated-projects]')).toContainText(
      'coop connect "C:\\dev\\demo-shop"',
    );

    await app.getByRole('checkbox', { name: 'Check for a new version once a day' }).uncheck();
    await expect(app).not.toContainText('There is a newer one');
    await page.getByRole('link', { name: 'Graph' }).click();
    await expect(page.getByRole('link', { name: /New version/ })).toHaveCount(0);
  });

  test('stops after a question; in Polish', async ({ page }) => {
    await page.goto('/p/cooperationai/settings');
    await page.getByLabel('Language').selectOption('pl');
    const stop = page.getByRole('button', { name: 'Zatrzymaj serwer' });
    page.once('dialog', (d) => void d.dismiss());
    await stop.click();
    await expect(stop).toBeEnabled();
    page.once('dialog', (d) => void d.accept());
    await stop.click();
    await expect(page.getByRole('status')).toContainText('Serwer jest zatrzymany.');
    await expect(stop).toHaveCount(0);
  });

  test('/ opens the project opened last', async ({ page }) => {
    await page.goto('/p/demo-shop/about');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/');
    await expect(page).toHaveURL(/\/p\/demo-shop$/);
  });
});

test.describe('coop app (the built command, CA-49)', () => {
  test('starts the server in the background, finds it again, and Settings stops it (DoD)', async ({
    page,
  }) => {
    const temp = mkdtempSync(join(tmpdir(), 'coop-app-e2e-'));
    const config = join(temp, 'config');
    const project = join(temp, 'shop');
    mkdirSync(join(project, '.coop', 'tasks'), { recursive: true });
    writeFileSync(join(project, '.coop', 'config.json'), JSON.stringify({ prefix: 'SH' }));
    // The check for a new version is off, so the test asks nobody on the internet.
    mkdirSync(config);
    writeFileSync(join(config, 'updates.json'), '{"enabled":false}');
    const env = { ...process.env, [COOP_CONFIG_DIR_ENV]: config, HOME: temp, USERPROFILE: temp };
    await registerProject({ id: 'shop', name: 'Shop', path: project }, { env });
    const app = async () => {
      const args = [bin, 'app', '--no-open', '--json'];
      const { stdout } = await promisify(execFile)(process.execPath, args, { env, cwd: temp });
      return JSON.parse(stdout) as { url: string; started: boolean };
    };
    const record = join(config, 'server.json');
    let pid = 0;
    const alive = () => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    try {
      const first = await app();
      expect(first.started).toBe(true);
      pid = (JSON.parse(readFileSync(record, 'utf8')) as { pid: number }).pid;
      expect(await app()).toEqual({ url: first.url, started: false });

      await page.goto(`${first.url}/p/shop/settings`);
      const panel = page.getByRole('region', { name: 'CooperationAI on this computer' });
      await expect(panel.locator('[data-app-version]')).toContainText(/Running version: \d/);
      page.once('dialog', (d) => void d.accept());
      await panel.getByRole('button', { name: 'Stop the server' }).click();
      await expect(panel.getByRole('status')).toContainText('The server is stopped.');
      await expect.poll(alive, { timeout: 10_000 }).toBe(false);
      expect(existsSync(record)).toBe(false);
    } finally {
      if (pid && alive()) process.kill(pid);
      rmSync(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  });
});
