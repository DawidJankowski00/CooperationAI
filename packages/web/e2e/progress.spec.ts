import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createServer } from '@cooperationai/server';

const PROGRESS = '/p/cooperationai/progress';
const here = dirname(fileURLToPath(import.meta.url));

test.describe('Progress view (mock data)', () => {
  test('renders agent cards, progress bar, your move, queue, epics, areas and notes in EN and PL', async ({
    page,
  }) => {
    await page.goto(PROGRESS);

    await expect(
      page.getByRole('heading', { level: 1, name: 'Progress — CooperationAI' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Who is doing what' })).toBeVisible();
    await expect(page.getByText('writing CA-02')).toBeVisible();
    await expect(page.getByText('reviewing CA-03')).toBeVisible();
    await expect(page.getByText('free — can take a ready task')).toBeVisible();
    await expect(page.getByText('stale', { exact: true })).toBeVisible();

    await expect(page.getByRole('progressbar', { name: 'Merged progress: 27%' })).toBeVisible();
    await expect(page.getByText('1.5 of 5.5 days merged · 45% accepted')).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Your move' })).toBeVisible();
    await expect(page.getByText('Answer Q1: default trusted skill sources.')).toBeVisible();
    await expect(page.getByText('Merge CA-04 — Config & registry')).toBeVisible();
    await expect(page.getByText('Blocked CA-07: Owner needs to pick storage format')).toBeVisible();
    await expect(page.getByText(/Proposal CA-06/)).toBeVisible();
    await expect(page.getByText(/New from agent CA-04/)).toBeVisible();
    await expect(
      page.getByText(/Issue #17 of CA-01 is merged but not closed on GitHub: gh: HTTP 502/),
    ).toBeVisible();
    await expect(page.getByText(/Invalid file CA-99-broken\.md:3/)).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Queue' })).toBeVisible();
    await expect(page.getByText('3/5')).toBeVisible();
    await expect(page.getByText(/waits for CA-02/)).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Epics' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Epic CA-E1 progress: 50%' })).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Progress by area' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Area Core progress: 43%' })).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Notes' })).toBeVisible();
    await expect(page.getByText('Default local port 4747 agreed.')).toBeVisible();

    // Switch to Polish and verify localized headings & labels.
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Postęp — CooperationAI' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Kto czym się zajmuje' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Twój ruch' })).toBeVisible();
    await expect(page.getByText('pisze CA-02')).toBeVisible();
  });

  test('shows empty states for a project with no tasks', async ({ page }) => {
    await page.goto('/p/demo-shop/progress');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Progress — Demo shop' }),
    ).toBeVisible();
    await expect(page.getByText('No agent is active on this project yet.')).toBeVisible();
    await expect(page.getByText('No remaining tasks in the queue.')).toBeVisible();
    await expect(page.getByText('No areas with tasks yet.')).toBeVisible();
  });
});

test.describe('live SSE updates from disk', () => {
  test('changing a task file on disk updates the Progress view without reload', async ({
    page,
  }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-e2e-live-'));
    const projectDir = join(tempRoot, 'live-repo');
    const configDir = join(tempRoot, 'config');
    const taskFile = join(projectDir, '.coop', 'tasks', 'CA-02-task.md');

    mkdirSync(dirname(taskFile), { recursive: true });
    writeFileSync(
      join(projectDir, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'CA', areas: ['Core'] }),
      'utf8',
    );
    writeFileSync(
      join(projectDir, '.coop', 'tasks', 'CA-01-done.md'),
      '---\nid: CA-01\ntitle: Setup\narea: Core\nstatus: done\nmerged: abc1234\nestimate: 1d\n---\n\n# CA-01\n',
      'utf8',
    );
    writeFileSync(
      join(projectDir, '.coop', 'PROGRESS.md'),
      '## Notes\n\n<!-- notes:start -->\n- 2026-11-29: Live note from PROGRESS.md\n<!-- notes:end -->\n',
      'utf8',
    );
    writeFileSync(
      taskFile,
      [
        '---',
        'id: CA-02',
        'title: Live task',
        'area: Core',
        'status: in_progress',
        'author: claude-code',
        'author_family: claude',
        'depends_on: [CA-01]',
        'estimate: 1d',
        '---',
        '',
        '# CA-02',
        '',
        '## Scope',
        '',
        '- [x] first',
        '- [ ] second',
        '',
      ].join('\n'),
      'utf8',
    );

    const server = createServer({
      port: 0,
      projects: [{ id: 'live', name: 'Live fixture', path: projectDir }],
      registry: {
        homeDir: join(tempRoot, 'fake-home'),
        env: {
          COOP_CONFIG_DIR: configDir,
          APPDATA: join(tempRoot, 'fake-appdata'),
          XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
        },
      },
      webDistDir: join(here, '../dist-live'),
    });

    const { url } = await server.start();
    try {
      await page.goto(`${url}/p/live/progress`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Progress — Live fixture' }),
      ).toBeVisible();
      await expect(page.getByText('1/2')).toBeVisible();
      await expect(page.getByText('writing CA-02')).toBeVisible();
      await expect(page.getByText('Live note from PROGRESS.md')).toBeVisible();

      // Track navigation count to prove the update happens without reloading the page.
      await page.evaluate(() => {
        (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker = true;
      });

      // Hand-edit the task file on disk: complete second checklist item and move to review.
      const updated = readFileSync(taskFile, 'utf8')
        .replace('status: in_progress', 'status: review')
        .replace('- [ ] second', '- [x] second');
      writeFileSync(taskFile, updated, 'utf8');

      // The page must reflect the disk change live via SSE without reload.
      await expect(page.getByText('2/2')).toBeVisible({ timeout: 5000 });
      await expect(page.locator('.task-row .chip')).toHaveText('to review', { timeout: 5000 });
      const stillSameDocument = await page.evaluate(
        () => (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker === true,
      );
      expect(stillSameDocument).toBe(true);
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });
});
