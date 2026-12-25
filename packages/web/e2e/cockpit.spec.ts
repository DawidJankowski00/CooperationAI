import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { COOP_CONFIG_DIR_ENV, registerProject } from '@cooperationai/core';
import { createServer } from '@cooperationai/server';

const webDistLiveDir = resolve(dirname(fileURLToPath(import.meta.url)), '../dist-live');

test.describe('Cockpit (example data, CA-48)', () => {
  test('is the first page: progress, tasks in progress, next tasks; one task open at a time', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'CooperationAI: cockpit' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cockpit' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('progressbar')).toBeVisible();
    await expect(page.getByRole('list', { name: 'In progress' })).toContainText('CA-02');

    // By keyboard: Enter opens the task in place, a second one closes the first.
    const next = page.getByRole('list', { name: 'Next' });
    const first = next.getByRole('button', { name: /^CA-08/ });
    await first.focus();
    await page.keyboard.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('group', { name: 'CA-08' })).toContainText('Copy prompt');
    await next.getByRole('button', { name: /^CA-09/ }).click();
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.cockpit-panel')).toHaveCount(1);

    await page.getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('link', { name: 'Cockpit' })).not.toHaveAttribute('aria-current');
  });

  test('offers the checks only in modes without tests; in Polish', async ({ page }) => {
    await page.goto('/p/cooperationai');
    await page.getByLabel('Language').selectOption('pl');
    await expect(page.getByRole('heading', { name: 'W toku' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Uruchom sprawdzenia teraz' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Safe' }).click();
    await page.getByRole('radio', { name: 'No tests' }).check();
    await page.getByRole('button', { name: 'Zapisz tryb' }).click();
    await page.getByRole('link', { name: 'Kokpit' }).click();
    await page.getByRole('button', { name: 'Uruchom sprawdzenia teraz' }).click();
    await expect(page.getByText('Wszystkie sprawdzenia przeszły.')).toBeVisible();
  });
});

test.describe('Cockpit (live server)', () => {
  let temp: string;
  let root: string;
  let server: ReturnType<typeof createServer>;
  let url: string;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const taskFile = (id: string) => join(root, '.coop', 'tasks', `${id}-t.md`);
  const read = (id: string) => readFileSync(taskFile(id), 'utf8');
  const addTask = (id: string, fields: Record<string, string>) => {
    const all = { id, title: `Task ${id}`, status: 'todo', estimate: '1d', ...fields };
    writeFileSync(
      taskFile(id),
      `---\n${Object.entries(all)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')}\n---\n\n# ${id}\n`,
    );
  };

  test.beforeEach(async () => {
    temp = mkdtempSync(join(tmpdir(), 'coop-cockpit-e2e-'));
    root = join(temp, 'repo');
    mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 'test@example.com');
    git(root, 'config', 'user.name', 'Test');
    writeFileSync(join(root, '.git', 'info', 'exclude'), '/.coop/\n');
    writeFileSync(join(root, 'check.mjs'), "console.error('CHECK_BOOM'); process.exit(1);\n");
    git(root, 'add', '.');
    git(root, 'commit', '-q', '-m', 'init');
    writeFileSync(
      join(root, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'CA', workMode: 'turbo', checks: ['node check.mjs'] }),
    );
    const agent = join(temp, 'agent.mjs');
    writeFileSync(agent, 'setInterval(() => {}, 1000);\n');
    const registry = {
      homeDir: join(temp, 'home'),
      env: { [COOP_CONFIG_DIR_ENV]: join(temp, 'config'), APPDATA: join(temp, 'appdata') },
    };
    await registerProject({ id: 'demo', name: 'Demo', path: root }, registry);
    server = createServer({
      port: 0,
      registry,
      webDistDir: webDistLiveDir,
      runs: {
        commandOverrides: { 'claude-code': { command: process.execPath, prependArgs: [agent] } },
      },
    });
    ({ url } = await server.start());
  });
  test.afterEach(async () => {
    await server.close();
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });

  test('assigns, starts, stops, blocks, unblocks and sets a status without leaving the page', async ({
    page,
  }) => {
    test.slow();
    for (let n = 1; n <= 7; n++) addTask(`CA-0${n}`, {});
    addTask('CA-08', { status: 'proposed', origin: 'agent:codex' });
    await page.goto(`${url}/p/demo/`);
    const status = page.getByRole('status');
    const next = page.getByRole('list', { name: 'Next' });
    const owner = page.getByRole('list', { name: 'Your move' });
    const panel = (id: string) => page.getByRole('group', { name: id });

    // The first five; the rest on demand.
    await expect(next.getByRole('listitem')).toHaveCount(5);
    await page.getByRole('button', { name: 'Show all (7)' }).click();
    await expect(next.getByRole('listitem')).toHaveCount(7);

    await next.getByRole('button', { name: /^CA-01/ }).click();
    await panel('CA-01').getByLabel('Agent').selectOption('codex');
    await panel('CA-01').getByRole('button', { name: 'Assign' }).click();
    await expect(status).toHaveText('Assigned CA-01 to codex.');
    expect(read('CA-01')).toContain('assignee: codex');

    await panel('CA-01').getByLabel('Agent').selectOption('claude-code');
    await panel('CA-01').getByRole('button', { name: 'Start' }).click();
    await expect(status).toHaveText('Started claude-code on CA-01.');
    await panel('CA-01').getByRole('button', { name: 'Stop' }).click();
    await expect(status).toContainText('Stopped run');

    await panel('CA-01').getByLabel('Block reason').fill('needs a decision');
    await panel('CA-01').getByRole('button', { name: 'Block' }).click();
    await expect(owner.getByRole('button', { name: /^CA-01/ })).toBeVisible();
    // It moved to another list and stayed open.
    await expect(panel('CA-01')).toContainText('needs a decision');
    expect(read('CA-01')).toContain('status: blocked');
    await panel('CA-01').getByRole('button', { name: 'Unblock to todo' }).click();
    await expect(next.getByRole('button', { name: /^CA-01/ })).toBeVisible();

    await owner.getByRole('button', { name: /^CA-08/ }).click();
    await panel('CA-08').getByRole('button', { name: 'Accept proposal' }).click();
    await expect(next.getByRole('button', { name: /^CA-08/ })).toBeVisible();

    await next.getByRole('button', { name: /^CA-02/ }).click();
    await panel('CA-02').getByLabel('New status').selectOption('done');
    await panel('CA-02').getByRole('button', { name: 'Change status' }).click();
    await expect(owner.getByRole('button', { name: /^CA-02/ })).toBeVisible();
    expect(read('CA-02')).toContain('status: done');
  });

  test('reserves a reviewer, merges a task, and shows why a merge was refused', async ({
    page,
  }) => {
    test.slow();
    const wt = join(temp, 'wt');
    git(root, 'worktree', 'add', '-q', '-b', 'feat/one', wt);
    writeFileSync(join(wt, 'shipped.txt'), 'x');
    git(wt, 'add', '.');
    git(wt, 'commit', '-q', '-m', 'feat: one');
    addTask('CA-01', { status: 'done', author: 'claude-code', branch: 'feat/one', worktree: wt });
    addTask('CA-02', { status: 'done', author: 'claude-code' });
    addTask('CA-03', { status: 'review', author: 'claude-code', author_family: 'claude' });
    await page.goto(`${url}/p/demo/`);

    await page.getByRole('button', { name: /^CA-03/ }).click();
    const review = page.getByRole('group', { name: 'CA-03' });
    await expect(review.getByLabel('Role')).toHaveValue('reviewer');
    await review.getByRole('button', { name: 'Reserve reviewer' }).click();
    await expect(page.getByRole('status')).toContainText('as reviewer family for CA-03');
    expect(read('CA-03')).toContain('reviewer_family: gemini');

    await page.getByRole('button', { name: /^CA-02/ }).click();
    await page.getByRole('button', { name: 'Merge', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('CA-02 has no branch');

    await page.getByRole('button', { name: /^CA-01/ }).click();
    await page.getByRole('button', { name: 'Merge', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Merged as');
    await expect(page.getByRole('button', { name: /^CA-01/ })).toHaveCount(0);
    expect(existsSync(join(root, 'shipped.txt'))).toBe(true);
  });

  test('runs the checks with their output, and a change on disk shows by itself', async ({
    page,
  }) => {
    test.slow();
    addTask('CA-01', {});
    await page.goto(`${url}/p/demo/`);
    await page.getByRole('button', { name: 'Run the checks now' }).click();
    await expect(page.getByText('The checks failed.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('CHECK_BOOM')).toBeVisible();

    addTask('CA-01', { status: 'in_progress', author: 'codex' });
    await expect(page.getByRole('list', { name: 'In progress' })).toContainText('codex');
  });
});
