import { expect, test, type Page } from '@playwright/test';

const ABOUT = '/p/cooperationai/about';

const settings = (page: Page) => ({
  language: page.getByRole('combobox', { name: /^(Language|Język)$/ }),
  theme: page.getByRole('combobox', { name: /^(Theme|Motyw)$/ }),
  project: page.getByRole('combobox', { name: /^(Project|Projekt)$/ }),
});

test.describe('About', () => {
  test('renders in English with every section', async ({ page }) => {
    await page.goto(ABOUT);
    await expect(
      page.getByRole('heading', { level: 1, name: 'About CooperationAI' }),
    ).toBeVisible();
    for (const name of [
      'Description',
      'Repository',
      'Stack',
      'Agents',
      'Rules in short',
      'Connect another agent',
    ]) {
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    await expect(page.getByText('A local web app and command line tool')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the repository' })).toHaveAttribute(
      'href',
      'https://github.com/example/CooperationAI',
    );
    await expect(page.getByText('Default branch: main')).toBeVisible();
    await expect(page.getByText('Antigravity', { exact: true })).toBeVisible();
    await expect(page.getByText('model family: gemini')).toBeVisible();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'reviewed by a model of another family' }),
    ).toBeVisible();
    await expect(page.getByText('Connect CooperationAI to this project.')).toBeVisible();
    await expect(page.getByText('npx cooperationai connect')).toBeVisible();
    await expect(page).toHaveTitle('About CooperationAI · CooperationAI');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('switches to Polish and keeps it after a reload', async ({ page }) => {
    await page.goto(ABOUT);
    await settings(page).language.selectOption('pl');
    await expect(
      page.getByRole('heading', { level: 1, name: 'O projekcie CooperationAI' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Podłącz kolejnego agenta' }),
    ).toBeVisible();
    await expect(page.getByText('Podłącz CooperationAI do tego projektu.')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');

    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'O projekcie CooperationAI' }),
    ).toBeVisible();
    await expect(settings(page).language).toHaveValue('pl');

    await settings(page).language.selectOption('en');
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'About CooperationAI' }),
    ).toBeVisible();
  });

  test('shows the empty states of a project without data', async ({ page }) => {
    await page.goto('/p/demo-shop/about');
    await expect(page.getByRole('heading', { level: 1, name: 'About Demo shop' })).toBeVisible();
    await expect(page.getByText('No description yet')).toBeVisible();
    await expect(page.getByText('No remote repository')).toBeVisible();
    await expect(page.getByText('No agent has worked on this project yet.')).toBeVisible();
  });
});

test.describe('Polish browser', () => {
  test.use({ locale: 'pl-PL' });

  test('opens in Polish on the first visit', async ({ page }) => {
    await page.goto(ABOUT);
    await expect(
      page.getByRole('heading', { level: 1, name: 'O projekcie CooperationAI' }),
    ).toBeVisible();
  });
});

test.describe('theme', () => {
  test('follows the system, and an override persists', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(ABOUT);
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html).toHaveAttribute('data-theme', 'light');

    await settings(page).theme.selectOption('dark');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(settings(page).theme).toHaveValue('dark');

    await settings(page).theme.selectOption('system');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });
});

test.describe('projects', () => {
  test('/ opens the first project, and the switcher changes project', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/p\/cooperationai$/);
    await settings(page).project.selectOption('demo-shop');
    await expect(page).toHaveURL(/\/p\/demo-shop$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Demo shop: cockpit' })).toBeVisible();
  });

  test('an unknown project says so and links back', async ({ page }) => {
    await page.goto('/p/nope/about');
    await expect(page.getByRole('alert')).toHaveText(
      'There is no project "nope" on this computer.',
    );
    await page.getByRole('link', { name: 'Go to the first project' }).click();
    await expect(page).toHaveURL(/\/p\/cooperationai$/);
  });
});

test.describe('keyboard and names', () => {
  test('the skip link is the first stop and moves focus to the content', async ({ page }) => {
    await page.goto(ABOUT);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
  });

  test('every control can be reached with Tab and has a name', async ({ page }) => {
    await page.goto(ABOUT);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const names: string[] = [];
    // Tab until focus leaves the page's controls (back to <body>), at most 20 stops.
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const label = el.closest('label')?.querySelector('span')?.textContent;
        const name = el.getAttribute('aria-label') ?? label ?? el.textContent ?? '';
        return `${el.tagName.toLowerCase()}:${name.trim()}`;
      });
      if (stop === null) break;
      names.push(stop);
    }
    expect(names).toEqual([
      'a:Skip to content',
      'select:Project',
      'a:Cockpit',
      'a:About',
      'a:Progress',
      'a:Graph',
      'a:Dispatch',
      'a:Issues',
      'a:Skills',
      'a:Runs',
      'a:Settings',
      'a:New version 0.3.0',
      'select:Language',
      'select:Theme',
      'a:Open the repository',
      'button:Copy the sentence',
    ]);
  });

  test('copy puts the sentence on the clipboard and says so', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(ABOUT);
    await page.getByRole('button', { name: 'Copy the sentence' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied.' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'Connect CooperationAI to this project.',
    );
  });
});
