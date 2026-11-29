import { expect, test } from '@playwright/test';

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
});
