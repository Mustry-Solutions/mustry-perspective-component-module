import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// One Rich Text Editor showing several stored notes in turn. /rte-notes binds
// it to the note a button picks, with charLimit 30; onSave stores the note as
// A without writing it back to the bound document. The editor must always
// show the note that is bound, or a Save writes one note over another.

const editor = (page: Page): Locator => page.locator('.mustry-rte .ProseMirror');
const unsaved = (page: Page): Locator => page.locator('.mustry-commit-badge:not([aria-hidden="true"])');
const press = (page: Page, name: string): Promise<void> =>
    page.getByRole('button', { name, exact: true }).click();

test.beforeEach(async ({ page }) => {
    await openRoute(page, '/rte-notes', '.mustry-rte .ProseMirror');
    await expect(editor(page)).toHaveText('Pump A is fine');
});

test('richtext notes: a saved note is shown again after another one', async ({ page }) => {
    await editor(page).click();
    await page.keyboard.press('End');
    await editor(page).pressSequentially(' now');
    await page.locator('.mustry-commit-save').click();
    await expect(page.getByText('stored: <p>Pump A is fine now</p>')).toBeVisible();

    await press(page, 'Note B');
    await expect(editor(page)).toHaveText('Pump B leaks');
    await press(page, 'Note A');
    await expect(editor(page)).toHaveText('Pump A is fine now');
    await expect(unsaved(page)).toHaveCount(0);
});

test('richtext notes: a note over charLimit is shown (#365)', async ({ page }) => {
    await press(page, 'Long note');
    await expect(editor(page)).toHaveText('Pump C was stopped at noon because the seal failed again');
    await expect(unsaved(page)).toHaveCount(0);
});

test('richtext notes: switching enabled leaves the note unchanged (#366)', async ({ page }) => {
    const root = page.locator('.mustry-rte');
    await press(page, 'Toggle enabled');
    await expect(root).toHaveClass(/is-disabled/);
    await press(page, 'Toggle enabled');
    await expect(root).not.toHaveClass(/is-disabled/);
    await expect(unsaved(page)).toHaveCount(0);
    await press(page, 'Note B');
    await expect(editor(page)).toHaveText('Pump B leaks');
});

test('richtext notes: undo restores what was deleted from a note over charLimit (#372)', async ({ page }) => {
    const long = 'Pump C was stopped at noon because the seal failed again';
    await press(page, 'Long note');
    await expect(editor(page)).toHaveText(long);
    await editor(page).click();
    // To the end of the note; End would stop at the end of a wrapped line.
    await editor(page).evaluate((el) => {
        const sel = window.getSelection()!;
        sel.selectAllChildren(el.lastElementChild!);
        sel.collapseToEnd();
    });
    await page.keyboard.press('Backspace');
    await expect(editor(page)).toHaveText(long.slice(0, -1));
    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor(page)).toHaveText(long);
    // Typing over the limit is still refused.
    await page.keyboard.type('!');
    await expect(editor(page)).toHaveText(long);
});
