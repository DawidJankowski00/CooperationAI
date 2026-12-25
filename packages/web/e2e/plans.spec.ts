import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { COOP_CONFIG_DIR_ENV, registerProject } from '@cooperationai/core';
import { createCoopMcpServer } from '@cooperationai/mcp';
import { createServer } from '@cooperationai/server';

const here = dirname(fileURLToPath(import.meta.url));
const webDistLiveDir = resolve(here, '../dist-live');
const DISPATCH = '/p/cooperationai/dispatch';

test.describe('Dispatch: tasks from agents and planning (example data)', () => {
  test('lists proposals and new tasks, accepts one, marks the rest seen, saves the setting', async ({
    page,
  }) => {
    // Progress lists the agent's new task under "your move" until the owner has seen it.
    await page.goto('/p/cooperationai/progress');
    const move = page.getByRole('region', { name: 'Your move' });
    await expect(move.getByText(/New from agent CA-04/)).toBeVisible();
    await page.getByRole('link', { name: 'Dispatch' }).click();

    const inbox = page.getByRole('region', { name: 'From agents' });
    await expect(
      inbox.getByRole('heading', { name: 'Proposed, waiting for you (1)' }),
    ).toBeVisible();
    await expect(inbox.locator('[data-inbox-task="CA-06"]')).toContainText('by antigravity');
    await expect(
      inbox.getByRole('heading', { name: /New from agents, not seen yet/ }),
    ).toBeVisible();

    await inbox.getByRole('button', { name: 'Accept CA-06' }).click();
    await expect(inbox.getByRole('status')).toHaveText('Accepted: CA-06.');
    await expect(inbox.locator('[data-inbox-task="CA-06"]')).toHaveCount(0);

    await inbox.getByRole('button', { name: 'Mark all as seen' }).click();
    await expect(inbox.getByText('Nothing new from agents.')).toBeVisible();

    const setting = inbox.getByRole('checkbox', {
      name: 'Tasks created by agents need my approval',
    });
    await expect(setting).not.toBeChecked();
    await setting.check();
    await expect(inbox.getByRole('status')).toHaveText('Setting saved.');
    await expect(setting).toBeChecked();

    // Seen: it leaves "your move" on Progress (same page session, so the example data keeps it).
    await page.getByRole('link', { name: 'Progress' }).click();
    await expect(page.getByRole('region', { name: 'Your move' })).toBeVisible();
    await expect(page.getByText(/New from agent CA-04/)).toHaveCount(0);
  });

  test('gives a planning prompt with the goal, for a feature or the whole project, in Polish too', async ({
    page,
  }) => {
    await page.goto(DISPATCH);
    const plan = page.getByRole('region', { name: 'Plan with an agent' });
    await expect(plan.getByText('Write the goal to get the prompt.')).toBeVisible();
    await plan.getByLabel('The feature').fill('Export the progress as CSV');
    await plan.getByRole('combobox').selectOption('codex');
    const prompt = plan.getByLabel('Prompt for the agent');
    await expect(prompt).toContainText('You work as **codex** (model family **gpt**)');
    await expect(prompt).toContainText('> Export the progress as CSV');
    await expect(prompt).toContainText('Add **one epic** with its subtasks');
    await plan.getByRole('radio', { name: 'The whole project (first plan)' }).check();
    await expect(prompt).toContainText('draft the first plan of this project');

    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    const planPl = page.getByRole('region', { name: 'Zaplanuj z agentem' });
    await expect(planPl.getByLabel('Prompt dla agenta')).toContainText('przygotuj pierwszy plan');
  });
});

test.describe('Checkboxes while saving (live server, CA-50)', () => {
  for (const { region, name, path } of [
    {
      region: 'From agents',
      name: 'Tasks created by agents need my approval',
      path: 'agent-tasks',
    },
    { region: 'Auto-dispatch', name: 'Claude Code', path: 'auto-dispatch' },
  ]) {
    test(`${region}: the new value at once, the saved one again after an error`, async ({
      page,
    }) => {
      const tempRoot = mkdtempSync(join(tmpdir(), 'coop-checkbox-e2e-'));
      const projectDir = join(tempRoot, 'shop');
      mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });
      writeFileSync(
        join(projectDir, '.coop', 'config.json'),
        JSON.stringify({ prefix: 'SH', tasksDir: '.coop/tasks', planFile: '.coop/plan.md' }),
      );
      const registry = {
        homeDir: join(tempRoot, 'home'),
        env: { [COOP_CONFIG_DIR_ENV]: join(tempRoot, 'config') },
      };
      await registerProject({ id: 'shop', name: 'Shop', path: projectDir }, registry);
      const server = createServer({ port: 0, registry, webDistDir: webDistLiveDir });
      try {
        const { url } = await server.start();
        // The answer to a save waits until the test lets it go.
        let answer: (ok: boolean) => void = () => {};
        await page.route(`**/settings/${path}`, async (route) => {
          const ok = await new Promise<boolean>((done) => (answer = done));
          if (ok) return route.continue();
          return route.fulfill({ status: 500, json: { error: 'disk full' } });
        });
        await page.goto(`${url}/p/shop/dispatch`);
        const panel = page.getByRole('region', { name: region });
        const box = panel.getByRole('checkbox', { name });
        await expect(box).not.toBeChecked();

        let sent = page.waitForRequest(`**/settings/${path}`);
        await box.click();
        await sent;
        await expect(box).toBeDisabled();
        await expect(box).toBeChecked();
        answer(false);
        await expect(panel.getByRole('alert')).toBeVisible();
        await expect(box).toBeEnabled();
        await expect(box).not.toBeChecked();

        sent = page.waitForRequest(`**/settings/${path}`);
        await box.click();
        await sent;
        await expect(box).toBeDisabled();
        await expect(box).toBeChecked();
        answer(true);
        await expect(box).toBeEnabled();
        await expect(box).toBeChecked();
        await page.reload();
        await expect(box).toBeChecked();
      } finally {
        await server.close();
        rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      }
    });
  }
});

test.describe('First plan from an agent, accepted on the page (live server)', () => {
  test('the coop-plan example goes through coop_plan as proposals; Accept all makes them todo (DoD)', async ({
    page,
  }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-plans-e2e-'));
    const projectDir = join(tempRoot, 'shop');
    mkdirSync(join(projectDir, '.coop', 'tasks'), { recursive: true });
    writeFileSync(
      join(projectDir, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'SH', tasksDir: '.coop/tasks', planFile: '.coop/plan.md' }),
    );
    writeFileSync(join(projectDir, '.coop', 'plan.md'), '# Shop\n');

    // The agent: the example plan of the coop-plan skill, sent through the real coop_plan tool.
    const skill = readFileSync(resolve(here, '../../../skills/coop-plan/SKILL.md'), 'utf8');
    const plan = JSON.parse(/```json coop_plan\n([\s\S]*?)\n```/.exec(skill)?.[1] ?? '{}');
    const mcp = createCoopMcpServer({ cwd: projectDir });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverSide);
    const agent = new Client({ name: 'e2e', version: '1.0.0' });
    await agent.connect(clientSide);

    const registry = {
      homeDir: join(tempRoot, 'home'),
      env: {
        [COOP_CONFIG_DIR_ENV]: join(tempRoot, 'config'),
        APPDATA: join(tempRoot, 'appdata'),
        XDG_CONFIG_HOME: join(tempRoot, 'xdg'),
      },
    };
    await registerProject({ id: 'shop', name: 'Shop', path: projectDir }, registry);
    const server = createServer({ port: 0, registry, webDistDir: webDistLiveDir });
    try {
      await agent.callTool({ name: 'coop_hello', arguments: { tool: 'claude-code' } });
      const created = (await agent.callTool({ name: 'coop_plan', arguments: plan })) as {
        isError?: boolean;
        content: { text: string }[];
      };
      expect(created.isError, created.content[0]?.text).not.toBe(true);
      expect(created.content[0]?.text).toContain('They are proposed');

      const { url } = await server.start();
      await page.goto(`${url}/p/shop/dispatch`);
      const inbox = page.getByRole('region', { name: 'From agents' });
      await expect(
        inbox.getByRole('heading', { name: 'Proposed, waiting for you (4)' }),
      ).toBeVisible();
      await expect(inbox.locator('[data-inbox-task="SH-E1"]')).toContainText('epic');
      await expect(inbox.locator('[data-inbox-task="SH-01"]')).toContainText('1d · in SH-E1');

      await inbox.getByRole('button', { name: 'Accept all' }).click();
      await expect(inbox.getByRole('status')).toHaveText('Accepted: SH-00, SH-01, SH-02, SH-E1.');
      await expect(inbox.getByText('Nothing new from agents.')).toBeVisible();

      const files = readdirSync(join(projectDir, '.coop', 'tasks'));
      expect(files).toHaveLength(4);
      for (const name of files) {
        const text = readFileSync(join(projectDir, '.coop', 'tasks', name), 'utf8');
        expect(text).toMatch(/^status: todo$/m);
        expect(text).toMatch(/^origin: agent:claude-code$/m);
        if (!name.startsWith('SH-E')) {
          expect(text).toMatch(/^estimate: (0\.5|1|1\.5)d$/m);
          expect(text.match(/^- \[ \] /gm)?.length ?? 0).toBeGreaterThanOrEqual(3);
        }
      }
      expect(readFileSync(join(projectDir, '.coop', 'plan.md'), 'utf8')).toContain(
        'Which columns should the CSV have',
      );
      expect(existsSync(join(projectDir, '.coop', 'seen.json'))).toBe(true);
    } finally {
      await agent.close();
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });
});
