import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { COOP_CONFIG_DIR_ENV, registerProject } from '@cooperationai/core';
import { createServer } from '@cooperationai/server';

const here = dirname(fileURLToPath(import.meta.url));
const webDistLiveDir = resolve(here, '../dist-live');

test.describe('Task page', () => {
  test('renders front matter, body, log, review rounds, history, and supports editing', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/tasks/CA-03');
    await expect(
      page.getByRole('heading', { level: 1, name: /CA-03 Agents & review rule/ }),
    ).toBeVisible();
    await expect(page.getByText('claude-code (claude)')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Author log' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Review rounds' })).toBeVisible();
    await expect(page.getByText('Checking scope and sabotage proofs.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'History' })).toBeVisible();

    // Edit task title by hand.
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Title').fill('Agents & review rule (edited)');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Task saved.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: /Agents & review rule \(edited\)/ }),
    ).toBeVisible();
  });

  test('refuses reserving the author family as reviewer with a clear message (DoD)', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/tasks/CA-03');
    // CA-03 was authored by claude-code (claude).
    await page.getByLabel('Reserve reviewer family').selectOption('claude');
    await page.getByRole('button', { name: 'Reserve reviewer' }).click();
    await expect(page.getByRole('alert')).toContainText('cannot be "claude"');
    await expect(page.getByRole('alert')).toContainText('another model family');
  });
});

test.describe('Dispatch page', () => {
  test('shows ready tasks, file overlap warning, family rule refusal, prompt copy, and manual task creation', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/p/cooperationai/dispatch');
    await expect(page.getByRole('heading', { level: 1, name: 'Dispatch' })).toBeVisible();

    // File overlap warning between CA-08 and CA-09 (both touch packages/web/src/shared/**).
    const card08 = page.locator('[data-dispatch-task="CA-08"]');
    await expect(card08.getByText(/File overlap warning with: CA-09/)).toBeVisible();

    // DoD: assigning a task to the author's family as reviewer is refused with a clear message.
    const card03 = page.locator('[data-dispatch-task="CA-03"]');
    await card03.getByLabel('Model family').selectOption('claude');
    await expect(card03.getByRole('alert')).toContainText('Same model family (claude)');
    await card03.getByRole('button', { name: 'Reserve reviewer' }).click();
    await expect(page.getByRole('alert').first()).toContainText('cannot be "claude"');

    // Copy prompt in EN and verify clipboard content.
    await card08.getByRole('button', { name: 'Copy prompt' }).click();
    await expect(page.getByText('Prompt copied to clipboard.')).toBeVisible();
    const copiedEn = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedEn).toContain('CA-08');

    // Switch to Polish: prompt updates to Polish.
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(page.getByRole('heading', { level: 1, name: 'Przydział' })).toBeVisible();
    await expect(card08.locator('.dispatch-prompt')).toContainText('Pracujesz jako');

    // Create a task by hand.
    await page.getByRole('button', { name: 'Nowe zadanie' }).click();
    await page.getByLabel('Tytuł').fill('Ręczne zadanie');
    await page.getByRole('button', { name: 'Utwórz zadanie' }).click();
    await expect(page).toHaveURL(/\/p\/cooperationai\/tasks\/CA-10$/);
    await expect(page.getByRole('heading', { level: 1, name: /Ręczne zadanie/ })).toBeVisible();
  });

  test('shows Open in app only for agents with a documented desktop link scheme (CA-36)', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/dispatch');
    const card08 = page.locator('[data-dispatch-task="CA-08"]');
    await expect(card08).toBeVisible();

    // Claude Code supports claude-cli://open?q=...&cwd=...
    await card08.getByLabel('Agent').selectOption('claude-code');
    const openLink = card08.getByRole('link', { name: 'Open CA-08 in Claude Code' });
    await expect(openLink).toBeVisible();
    const href = await openLink.getAttribute('href');
    expect(href).toMatch(/^claude-cli:\/\/open\?q=/);
    expect(href).toContain('CA-08');
    expect(href).toContain('&cwd=');
    await expect(card08.getByRole('button', { name: 'Copy prompt' })).toBeVisible();

    // Agents without a documented prompt scheme show only Copy prompt.
    await card08.getByLabel('Agent').selectOption('gemini-cli');
    await expect(card08.locator('a.button-link')).toHaveCount(0);
    await expect(card08.getByRole('button', { name: 'Copy prompt' })).toBeVisible();

    await card08.getByLabel('Agent').selectOption('antigravity');
    await expect(card08.locator('a.button-link')).toHaveCount(0);

    // Polish UI text and accessible name.
    await card08.getByLabel('Agent').selectOption('claude-code');
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(card08.getByRole('link', { name: 'Otwórz CA-08 w Claude Code' })).toHaveText(
      'Otwórz w aplikacji',
    );
  });

  test('offers Start only for agents whose headless command the docs confirm (CA-40)', async ({
    page,
  }) => {
    await page.goto('/p/cooperationai/dispatch');
    const card08 = page.locator('[data-dispatch-task="CA-08"]');
    await expect(card08).toBeVisible();

    for (const agent of ['claude-code', 'gemini-cli', 'codex']) {
      await card08.getByLabel('Agent').selectOption(agent);
      await expect(card08.getByRole('button', { name: 'Start' })).toBeVisible();
    }
    for (const agent of ['antigravity', 'opencode']) {
      await card08.getByLabel('Agent').selectOption(agent);
      await expect(card08.getByRole('button', { name: 'Start' })).toHaveCount(0);
      await expect(card08.locator(`[data-start-unavailable="${agent}"]`)).toContainText(
        'Start is not available for',
      );
    }

    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(card08.locator('[data-start-unavailable="opencode"]')).toContainText(
      'Start nie jest dostępny dla',
    );
  });
});

test.describe('Task page (live server)', () => {
  test('refuses reserving the author family as reviewer on the real server and persists another family', async ({
    page,
  }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-task-e2e-'));
    const projectDir = join(tempRoot, 'demo-repo');
    const configDir = join(tempRoot, 'config');
    mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });

    writeFileSync(
      join(projectDir, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'CA', areas: ['Core'] }, null, 2),
      'utf8',
    );
    const taskFile = join(projectDir, '.coop', 'tasks', 'CA-02-review-check.md');
    writeFileSync(
      taskFile,
      [
        '---',
        'id: CA-02',
        'title: Live review family check',
        'area: Core',
        'kind: task',
        'parent:',
        'origin: owner',
        'status: review',
        'assignee:',
        'author: claude-code',
        'author_family: claude',
        'reviewer:',
        'reviewer_family:',
        'depends_on: []',
        'blocked_by: []',
        'files: [packages/core/src/**]',
        'estimate: 1d',
        'branch: feat/live-check',
        'worktree:',
        'round: 0',
        'merged:',
        'issue:',
        'blocked_reason:',
        '---',
        '',
        '# CA-02 — Live review family check',
        '',
        '## Goal',
        '',
        'Prove the real server enforces the cross-family review rule.',
        '',
      ].join('\n'),
      'utf8',
    );

    const registryOpts = {
      homeDir: join(tempRoot, 'fake-home'),
      env: {
        [COOP_CONFIG_DIR_ENV]: configDir,
        APPDATA: join(tempRoot, 'fake-appdata'),
        XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
      },
    };
    await registerProject({ id: 'demo', name: 'Demo', path: projectDir }, registryOpts);

    const server = createServer({
      port: 0,
      registry: registryOpts,
      webDistDir: webDistLiveDir,
      now: () => new Date('2026-11-29T12:00:00Z'),
    });

    try {
      const { url } = await server.start();
      await page.goto(`${url}/p/demo/tasks/CA-02`);
      await expect(
        page.getByRole('heading', { level: 1, name: /CA-02 Live review family check/ }),
      ).toBeVisible();

      // Same family as author (claude) -> refused by the real server with 409.
      await page.getByLabel('Reserve reviewer family').selectOption('claude');
      await page.getByRole('button', { name: 'Reserve reviewer' }).click();
      await expect(page.getByRole('alert')).toContainText('cannot be "claude"');
      await expect(page.getByRole('alert')).toContainText('another model family');
      expect(readFileSync(taskFile, 'utf8')).not.toContain('reviewer_family: claude');

      // Different family (gemini) -> accepted and written to disk.
      await page.getByLabel('Reserve reviewer family').selectOption('gemini');
      await page.getByRole('button', { name: 'Reserve reviewer' }).click();
      await expect(page.getByText('Reviewer family updated.')).toBeVisible();
      expect(readFileSync(taskFile, 'utf8')).toContain('reviewer_family: gemini');
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });

  test('blocks merge with check output when a check fails, then merges with one click when checks pass (CA-20 DoD)', async ({
    page,
  }) => {
    // Two real git merges with checks: under parallel workers on Windows this can pass 30 s.
    test.slow();
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-merge-e2e-'));
    const projectDir = join(tempRoot, 'demo-repo');
    const wtDir = join(tempRoot, 'wt-CA-02');
    const configDir = join(tempRoot, 'config');
    mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });

    const git = (cwd: string, args: string[]) =>
      execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();

    git(projectDir, ['init', '-b', 'main']);
    git(projectDir, ['config', 'user.email', 'test@example.com']);
    git(projectDir, ['config', 'user.name', 'Test User']);
    writeFileSync(join(projectDir, '.git', 'info', 'exclude'), '/.coop/\n', 'utf8');
    writeFileSync(join(projectDir, 'README.md'), '# Demo\n', 'utf8');
    git(projectDir, ['add', 'README.md']);
    git(projectDir, ['commit', '-m', 'init']);

    git(projectDir, ['worktree', 'add', '-b', 'feat/e2e-merge', wtDir, 'main']);
    writeFileSync(join(wtDir, 'shipped.txt'), 'shipped\n', 'utf8');
    git(wtDir, ['add', 'shipped.txt']);
    git(wtDir, ['commit', '-m', 'feat: add shipped.txt']);

    const configPath = join(projectDir, '.coop', 'config.json');
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          prefix: 'CA',
          areas: ['Core'],
          checks: ['node -e "console.error(\'E2E_CHECK_BOOM\'); process.exit(1)"'],
        },
        null,
        2,
      ),
      'utf8',
    );
    const taskFile = join(projectDir, '.coop', 'tasks', 'CA-02-merge-demo.md');
    writeFileSync(
      taskFile,
      [
        '---',
        'id: CA-02',
        'title: Ready to merge task',
        'area: Core',
        'kind: task',
        'parent:',
        'origin: owner',
        'status: done',
        'assignee:',
        'author: claude-code',
        'author_family: claude',
        'reviewer: antigravity',
        'reviewer_family: gemini',
        'depends_on: []',
        'blocked_by: []',
        'files: [shipped.txt]',
        'estimate: 0.5d',
        'branch: feat/e2e-merge',
        `worktree: ${wtDir}`,
        'round: 0',
        'merged:',
        'issue:',
        'blocked_reason:',
        '---',
        '',
        '# CA-02 — Ready to merge task',
        '',
      ].join('\n'),
      'utf8',
    );

    const registryOpts = {
      homeDir: join(tempRoot, 'fake-home'),
      env: {
        [COOP_CONFIG_DIR_ENV]: configDir,
        APPDATA: join(tempRoot, 'fake-appdata'),
        XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
      },
    };
    await registerProject({ id: 'demo', name: 'Demo', path: projectDir }, registryOpts);

    const server = createServer({
      port: 0,
      registry: registryOpts,
      webDistDir: webDistLiveDir,
      now: () => new Date('2026-11-30T10:00:00Z'),
    });

    try {
      const { url } = await server.start();
      await page.goto(`${url}/p/demo/tasks/CA-02`);
      await expect(
        page.getByRole('heading', { level: 1, name: /CA-02 Ready to merge task/ }),
      ).toBeVisible();

      // Failing check blocks merge and shows clear check output; nothing merged.
      await page.getByRole('button', { name: 'Merge' }).click();
      await expect(page.getByRole('alert')).toContainText('Nothing was merged');
      await expect(page.getByRole('region', { name: 'Check output' })).toContainText(
        'E2E_CHECK_BOOM',
      );
      expect(existsSync(join(projectDir, 'shipped.txt'))).toBe(false);
      expect(existsSync(wtDir)).toBe(true);

      // Passing check allows one-click merge, writes merged sha, and removes worktree.
      writeFileSync(
        configPath,
        JSON.stringify(
          { prefix: 'CA', areas: ['Core'], checks: ['node -e "process.exit(0)"'] },
          null,
          2,
        ),
        'utf8',
      );
      await page.getByRole('button', { name: 'Merge' }).click();
      await expect(page.getByRole('status')).toContainText('Merged as');
      expect(existsSync(join(projectDir, 'shipped.txt'))).toBe(true);
      expect(existsSync(wtDir)).toBe(false);
      const sha = git(projectDir, ['rev-parse', '--short', 'HEAD']);
      expect(readFileSync(taskFile, 'utf8')).toContain(`merged: ${sha}`);
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });

  test('starts a fake CLI agent from Dispatch, streams live output on Task page, and stops it (CA-30)', async ({
    page,
  }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-cli-run-e2e-'));
    const projectDir = join(tempRoot, 'demo-repo');
    const configDir = join(tempRoot, 'config');
    mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });
    writeFileSync(
      join(projectDir, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'CA', areas: ['Core'] }, null, 2),
      'utf8',
    );
    writeFileSync(
      join(projectDir, '.coop', 'tasks', 'CA-01-cli-demo.md'),
      [
        '---',
        'id: CA-01',
        'title: Run CLI agent demo',
        'area: Core',
        'kind: task',
        'parent:',
        'origin: owner',
        'status: todo',
        'assignee:',
        'author:',
        'author_family:',
        'reviewer:',
        'reviewer_family:',
        'depends_on: []',
        'blocked_by: []',
        'files: []',
        'estimate: 0.5d',
        'branch:',
        'worktree:',
        'round: 0',
        'merged:',
        'issue:',
        'blocked_reason:',
        '---',
        '',
        '# CA-01 — Run CLI agent demo',
        '',
      ].join('\n'),
      'utf8',
    );

    const fakeAgent = join(tempRoot, 'fake-e2e-agent.mjs');
    writeFileSync(
      fakeAgent,
      ['console.log("E2E_AGENT_LIVE_OUTPUT");', 'setInterval(() => {}, 1000);'].join('\n'),
      'utf8',
    );

    const registryOpts = {
      homeDir: join(tempRoot, 'fake-home'),
      env: {
        [COOP_CONFIG_DIR_ENV]: configDir,
        APPDATA: join(tempRoot, 'fake-appdata'),
        XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
      },
    };
    await registerProject({ id: 'demo', name: 'Demo', path: projectDir }, registryOpts);

    const server = createServer({
      port: 0,
      registry: registryOpts,
      webDistDir: webDistLiveDir,
      runs: {
        commandOverrides: {
          'claude-code': { command: process.execPath, prependArgs: [fakeAgent] },
        },
      },
    });

    try {
      const { url } = await server.start();
      await page.goto(`${url}/p/demo/dispatch`);
      const card = page.locator('[data-dispatch-task="CA-01"]');
      await expect(card).toBeVisible();

      // Start CLI agent from Dispatch card.
      await card.getByRole('button', { name: 'Start' }).click();
      await expect(page.getByRole('status')).toContainText('Started claude-code on CA-01.');

      // Open Task page and verify live output + Stop button.
      await card.getByRole('link', { name: 'CA-01 Run CLI agent demo' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'CLI runs' })).toBeVisible();
      await expect(page.getByRole('log')).toContainText('E2E_AGENT_LIVE_OUTPUT');

      await page.getByRole('button', { name: 'Stop' }).click();
      await expect(page.getByRole('status')).toContainText('Stopped run');
      await expect(page.locator('.task-runs-section .chip')).toHaveText('stopped');
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
