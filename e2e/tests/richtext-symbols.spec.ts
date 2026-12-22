import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// The Rich Text Editor's engineering symbols menu (#285). /rte holds an edit
// instance (with a custom "Site" group added to the built-in ones) above a
// display instance; /rte-symbols holds a French panel-sized editor whose
// config.symbols replaces the groups, a banner below it, and an editor with
// the menu switched off.

const EDIT = '.mustry-rte:not(.mustry-rte--display)';

/** The open menu: portalled to <body>, so a later sibling cannot cover it (#254). */
const popup = (page: Page): Locator => page.locator('body > .mustry-rte-symbols-pop');

/** Put the cursor at the end of the first list item ("Isolate the pump"). */
async function cursorAfterIsolate(page: Page): Promise<Locator> {
    const editor = page.locator(`${EDIT} .ProseMirror`);
    await editor.getByText('Isolate the pump').click();
    await page.keyboard.press('End');
    await settled(page, 'Bulleted list');
    return editor;
}

/** ProseMirror reads a click's selection a moment later; until the toolbar
 *  shows it, keys still act on the old one (the document's last task item,
 *  where Shift+Tab would lift it out of its list). */
async function settled(page: Page, pressed: string): Promise<void> {
    await expect(page.locator(`${EDIT} .mustry-rte-btn[aria-label="${pressed}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`${EDIT} .mustry-rte-btn[aria-label="Checklist"]`)).toHaveAttribute('aria-pressed', 'false');
}

/** Reach the Symbols button the way a keyboard user does: Shift+Tab back
 *  from the editor through the toolbar. (Playwright's locator.focus() is not
 *  that: after it, keys typed back in the editor go nowhere, for every
 *  toolbar button, Bold included.) */
async function shiftTabTo(page: Page, btn: Locator): Promise<void> {
    for (let i = 0; i < 8 && !(await btn.evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press('Shift+Tab');
    }
    await expect(btn).toBeFocused();
}

/** The element painted at the centre of `loc`, as seen by a tap there. */
async function hitsItself(loc: Locator): Promise<boolean> {
    return loc.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && el.contains(hit);
    });
}

test('richtext symbols: pick by pointer inserts at the cursor, above the instance below', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    const editor = await cursorAfterIsolate(page);

    await page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`).click();
    await expect(popup(page)).toBeVisible();

    // The custom group comes after the built-in ones, low enough to lie over
    // the display instance: it must still be the element a click lands on.
    const site = popup(page).getByRole('menuitem', { name: 'Site' });
    await expect(site).toBeVisible();
    const displayBox = await page.locator('.mustry-rte--display').boundingBox();
    const siteBox = await site.boundingBox();
    expect(siteBox!.y).toBeGreaterThan(displayBox!.y);
    expect(await hitsItself(site)).toBe(true);
    await site.click();

    await popup(page).getByRole('menuitem', { name: 'P-101' }).click();
    await expect(popup(page)).toHaveCount(0);
    await expect(editor).toContainText('Isolate the pumpP-101');
    await expect(page.locator('.mustry-commit-badge')).toBeVisible();

    // Focus is back in the editor, right after the symbol.
    await page.keyboard.type('X');
    await expect(editor).toContainText('Isolate the pumpP-101X');
});

test('richtext symbols: built-in groups are submenus of units', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    const editor = await cursorAfterIsolate(page);
    await page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`).click();

    const groups = popup(page).locator('.mustry-rte-symbols-group');
    await expect(groups.first()).toHaveText(/Degree/);
    await popup(page).getByRole('menuitem', { name: 'Resistance' }).hover();
    await expect(popup(page).getByRole('menuitem', { name: 'Resistance' })).toHaveAttribute('aria-expanded', 'true');
    await popup(page).getByRole('menuitem', { name: 'kΩ', exact: true }).click();
    await expect(editor).toContainText('Isolate the pumpkΩ');
});

test('richtext symbols: the whole flow works from the keyboard', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    // A plain paragraph: in a list item, Shift+Tab would lift the item.
    const editor = page.locator(`${EDIT} .ProseMirror`);
    await editor.getByText('Sample procedure').click();
    await page.keyboard.press('End');
    await settled(page, 'Paragraph');
    const paragraphs = await editor.locator('p').count();

    const btn = page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`);
    await shiftTabTo(page, btn);
    await page.keyboard.press('Enter');
    await expect(popup(page)).toBeVisible();
    // Focus moved into the menu, on the first group.
    await expect(popup(page).getByRole('menuitem', { name: 'Degree' })).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(popup(page).getByRole('menuitem', { name: 'Temperature' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(popup(page).getByRole('menuitem', { name: '°C', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(popup(page).getByRole('menuitem', { name: '°F', exact: true })).toBeFocused();
    // Left on the first column goes back to the group it came from.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(popup(page).getByRole('menuitem', { name: 'Temperature' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');

    // Inserted at the cursor, menu closed, focus back in the editor, and the
    // Enter that picked did not also split the paragraph.
    await expect(popup(page)).toHaveCount(0);
    await expect(editor).toContainText('starting.°F');
    await expect(editor.locator('p')).toHaveCount(paragraphs);
    await page.keyboard.type('!');
    await expect(editor).toContainText('starting.°F!');

    // Escape closes without inserting and returns to the editor at the cursor.
    await shiftTabTo(page, btn);
    await page.keyboard.press('Enter');
    await expect(popup(page).getByRole('menuitem', { name: 'Degree' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await page.keyboard.type('?');
    await expect(editor).toContainText('starting.°F!?');
    // Shift+Tab only moved focus: both checklist items are still in their list.
    await expect(editor.locator('li[data-checked]')).toHaveCount(2);
});

test('richtext symbols: Escape and an outside click close a pointer-opened menu', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    const editor = await cursorAfterIsolate(page);
    const btn = page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`);

    await btn.click();
    await expect(popup(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    // Focus never left the editor.
    await page.keyboard.type('Y');
    await expect(editor).toContainText('Isolate the pumpY');

    await btn.click();
    await expect(popup(page)).toBeVisible();
    await page.locator('.mustry-rte--display').click({ position: { x: 5, y: 5 } });
    await expect(popup(page)).toHaveCount(0);
});

test('richtext symbols: config.symbols replace, locale names, and the feature switch', async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const panel = page.locator('.mustry-rte').first();
    // The other editor has config.features.symbols = false.
    await expect(page.locator('.mustry-rte')).toHaveCount(2);
    await expect(page.locator('.mustry-rte-symbols-btn')).toHaveCount(1);

    const editor = panel.locator('.ProseMirror');
    await editor.getByText('Motor M-12').click();
    await page.keyboard.press('End');
    await panel.locator('.mustry-rte-btn[aria-label="Symboles"]').click();
    await expect(popup(page).locator('.mustry-rte-symbols-group')).toHaveText(['Résistance›', 'Ligne 3›']);

    await popup(page).getByRole('menuitem', { name: 'Ligne 3' }).click();
    await expect(popup(page).locator('.mustry-rte-symbols-item')).toHaveText(['L3-A', 'L3-B', '✓']);
    // The banner is a later sibling under the menu: the pick must still land.
    const check = popup(page).getByRole('menuitem', { name: '✓' });
    expect(await hitsItself(check)).toBe(true);
    await check.click();
    await expect(editor).toContainText('Motor M-12: running at 98✓');
});

test.describe('touch', () => {
    test.use({ hasTouch: true });

    test('richtext symbols: tap the button, a group and a symbol', async ({ page }) => {
        await openRoute(page, '/rte', '.mustry-rte');
        const editor = page.locator(`${EDIT} .ProseMirror`);
        await editor.getByText('Isolate the pump').tap();
        await page.keyboard.press('End');

        await page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`).tap();
        await popup(page).getByRole('menuitem', { name: 'Fractions' }).tap();
        await popup(page).getByRole('menuitem', { name: '¼', exact: true }).tap();
        await expect(popup(page)).toHaveCount(0);
        await expect(editor).toContainText('Isolate the pump¼');
    });
});
