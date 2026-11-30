import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { createServer } from '@cooperationai/server';

const here = dirname(fileURLToPath(import.meta.url));
const GRAPH = '/p/cooperationai/graph';

/** The on-screen boxes of every task, and the pairs that overlap. */
async function boxes(page: Page) {
  return page.evaluate(() => {
    const rects = [...document.querySelectorAll<SVGGElement>('[data-task]')].map((g) => {
      const r = (g.querySelector('rect') as SVGRectElement).getBoundingClientRect();
      return { id: g.dataset['task'] ?? '', x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const overlaps: string[] = [];
    rects.forEach((a, i) =>
      rects.slice(i + 1).forEach((b) => {
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
          overlaps.push(`${a.id}~${b.id}`);
      }),
    );
    return { count: rects.length, overlaps };
  });
}

const scaleOf = (page: Page) =>
  page
    .getByTestId('graph-content')
    .evaluate((g) => Number(/scale\(([\d.]+)\)/.exec(g.getAttribute('transform') ?? '')?.[1]));

test.describe('Graph view (example data)', () => {
  test('shows every task, coloured by state, with the critical path and epics', async ({
    page,
  }) => {
    await page.goto(GRAPH);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Dependency graph — CooperationAI' }),
    ).toBeVisible();
    await expect(page.getByRole('group', { name: /Dependency graph with 8 tasks/ })).toBeVisible();
    expect((await boxes(page)).overlaps).toEqual([]);
    await expect(page.locator('[data-task="CA-02"]')).toHaveClass(/critical/);
    await expect(page.locator('[data-task="CA-05"]')).toHaveClass(/critical/);
    await expect(page.locator('[data-task="CA-03"]')).not.toHaveClass(/critical/);
    await expect(page.locator('.gedge.critical')).toHaveCount(1);
    await expect(page.getByText('Epic CA-E1').first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'CA-05 Progress view — waiting, on the critical path' }),
    ).toBeVisible();
  });

  test('a click opens the task details; Close hides them', async ({ page }) => {
    await page.goto(GRAPH);
    await page.locator('[data-task="CA-05"]').click();
    const details = page.getByRole('complementary', { name: 'Task details' });
    await expect(details.getByRole('heading', { name: 'CA-05 Progress view' })).toBeVisible();
    await expect(details.getByText('Depends on: CA-02')).toBeVisible();
    await expect(details.getByText('On the critical path.')).toBeVisible();
    await expect(page.locator('.gedge.related')).toHaveCount(1);
    await details.getByRole('button', { name: 'Close' }).click();
    await expect(details).toHaveCount(0);
  });

  test('works with the keyboard: Tab reaches the tasks, Enter opens one', async ({ page }) => {
    await page.goto(GRAPH);
    await page.getByRole('checkbox', { name: 'Show merged tasks' }).focus();
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-task'));
    expect(focused).toMatch(/^CA-\d\d$/);
    await page.keyboard.press('Enter');
    await expect(
      page
        .getByRole('complementary', { name: 'Task details' })
        .getByRole('heading', { name: new RegExp(`^${focused}`) }),
    ).toBeVisible();
  });

  test('zoom in, zoom out and fit change the scale; merged tasks can be hidden', async ({
    page,
  }) => {
    await page.goto(GRAPH);
    const start = await scaleOf(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(await scaleOf(page)).toBeGreaterThan(start);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    expect(await scaleOf(page)).toBeLessThan(start);
    await page.getByRole('button', { name: 'Fit to the screen' }).click();
    expect(await scaleOf(page)).toBeCloseTo(start, 3);

    const merged = await page.locator('.gnode.merged').count();
    expect(merged).toBeGreaterThan(0);
    await page.getByRole('checkbox', { name: 'Show merged tasks' }).uncheck();
    await expect(page.locator('[data-task]')).toHaveCount(8 - merged);
  });

  test('in Polish', async ({ page }) => {
    await page.goto(GRAPH);
    await page.getByRole('combobox', { name: 'Language' }).selectOption('pl');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Graf zależności — CooperationAI' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dopasuj do ekranu' })).toBeVisible();
  });
});

test.describe('the JustMakeAwsomeCv plan from a real server', () => {
  test('renders all 40 tasks without overlap', async ({ page }) => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'coop-e2e-graph-'));
    const projectDir = join(tempRoot, 'jmac');
    const tasksDir = join(projectDir, '.coop', 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    writeFileSync(
      join(projectDir, '.coop', 'config.json'),
      JSON.stringify({ prefix: 'LE' }),
      'utf8',
    );
    const fixtures = join(here, '../../core/test-fixtures/le');
    for (const name of readdirSync(fixtures))
      copyFileSync(join(fixtures, name), join(tasksDir, name));

    const server = createServer({
      port: 0,
      projects: [{ id: 'jmac', name: 'JustMakeAwsomeCv', path: projectDir }],
      registry: {
        homeDir: join(tempRoot, 'home'),
        env: { COOP_CONFIG_DIR: join(tempRoot, 'config') },
      },
      webDistDir: join(here, '../dist-live'),
    });
    const { url } = await server.start();
    try {
      await page.goto(`${url}/p/jmac/graph`);
      await expect(
        page.getByRole('group', { name: /Dependency graph with 40 tasks/ }),
      ).toBeVisible();
      const result = await boxes(page);
      expect(result).toEqual({ count: 40, overlaps: [] });
      await expect(page.locator('.gnode.merged')).toHaveCount(40);
      // Too big to fit at a readable size: it starts readable, and "Fit" shows all of it.
      expect(await scaleOf(page)).toBeCloseTo(0.65, 2);
      await page.getByRole('button', { name: 'Fit to the screen' }).click();
      expect(await scaleOf(page)).toBeLessThan(0.65);
      const fitted = await boxes(page);
      expect(fitted.overlaps).toEqual([]);
      const canvas = await page.locator('.graph-canvas').boundingBox();
      const all = await page
        .locator('[data-task] rect')
        .evaluateAll((rects) =>
          rects
            .map((r) => r.getBoundingClientRect())
            .map((b) => ({ right: b.right, bottom: b.bottom })),
        );
      expect(Math.max(...all.map((b) => b.right))).toBeLessThanOrEqual(
        (canvas?.x ?? 0) + (canvas?.width ?? 0) + 1,
      );
    } finally {
      await server.close();
      rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });
});
