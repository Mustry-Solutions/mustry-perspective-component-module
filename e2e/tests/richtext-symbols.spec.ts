import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// The Rich Text Editor's engineering symbols menu (#285). /rte holds an edit
// instance (with a custom "Site" group added to the built-in ones) above a
// display instance. /rte-symbols holds a French panel-sized editor whose
// config.symbols replaces the groups, with a banner below it; an English
// editor with the menu switched off and a button that toggles it; and a
// Dutch editor inside a scrolling container.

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

/** The /rte-symbols editor whose toolbar has a button with this label. */
const editorWith = (page: Page, label: string): Locator =>
    page.locator('.mustry-rte', { has: page.locator(`.mustry-rte-btn[aria-label="${label}"]`) });

/** The popup's box lies inside the window, with placePopup's 8px margin. */
async function insideWindow(page: Page, loc: Locator): Promise<void> {
    const box = (await loc.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.y).toBeGreaterThanOrEqual(8);
    expect(Math.round(box.x + box.width)).toBeLessThanOrEqual(vp.width - 8);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(vp.height - 8);
}

/** Scroll the nearest scrolling container around `loc` to `top`; returns
 *  how the container's view and `loc` overlap afterwards. */
async function scrollAround(loc: Locator, top: number): Promise<{ clipped: 'none' | 'partly' | 'fully' }> {
    return loc.evaluate((el, t) => {
        let n = el.parentElement;
        while (n && !(n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY))) {
            n = n.parentElement;
        }
        n!.scrollTop = t;
        const v = n!.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const clipped = r.bottom <= v.top ? 'fully' : r.top < v.top ? 'partly' : 'none';
        return { clipped } as { clipped: 'none' | 'partly' | 'fully' };
    }, top);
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
    const resistance = popup(page).getByRole('menuitem', { name: 'Resistance' });
    await resistance.click();
    await expect(resistance).toHaveAttribute('aria-expanded', 'true');
    // Groups open on click, not hover: on the way to the symbols the pointer
    // crosses the groups above, and they must not switch the grid.
    await popup(page).getByRole('menuitem', { name: 'Degree' }).hover();
    await expect(resistance).toHaveAttribute('aria-expanded', 'true');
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

test('richtext symbols: config.symbols replace and locale names, in an 800x480 panel', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 480 });
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const panel = editorWith(page, 'Symboles');
    // The English editor has config.features.symbols = false.
    await expect(page.locator('.mustry-rte')).toHaveCount(3);
    await expect(page.locator('.mustry-rte-symbols-btn')).toHaveCount(2);
    await expect(editorWith(page, 'Bold').locator('.mustry-rte-symbols-btn')).toHaveCount(0);

    const editor = panel.locator('.ProseMirror');
    await editor.getByText('Motor M-12').click();
    await page.keyboard.press('End');
    await panel.locator('.mustry-rte-btn[aria-label="Symboles"]').click();
    await expect(popup(page).locator('.mustry-rte-symbols-group')).toHaveText(['Résistance›', 'Ligne 3›']);

    await popup(page).getByRole('menuitem', { name: 'Ligne 3' }).click();
    const items = popup(page).locator('.mustry-rte-symbols-item');
    await expect(items).toHaveText(['L3-A', 'L3-B', '✓', /^Joint d'étanchéité/]);
    // A long entry is clipped to its cell (full text in its title) and the
    // popup stays inside the panel's screen.
    const long = items.nth(3);
    await expect(long).toHaveAttribute('title', "Joint d'étanchéité remplacé (réf. 4471-B)");
    expect(await long.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await insideWindow(page, popup(page));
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
        await settled(page, 'Bulleted list');

        await page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`).tap();
        await popup(page).getByRole('menuitem', { name: 'Fractions' }).tap();
        await popup(page).getByRole('menuitem', { name: '¼', exact: true }).tap();
        await expect(popup(page)).toHaveCount(0);
        await expect(editor).toContainText('Isolate the pump¼');
    });
});

test('richtext symbols: a pick scrolls the cursor back into view', async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const panel = editorWith(page, 'Symboles');
    const editor = panel.locator('.ProseMirror');
    const content = panel.locator('.mustry-rte-content');
    await editor.getByText('Motor M-12').click();
    await page.keyboard.press('End');
    for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Enter');
    }
    await page.keyboard.type('fin');
    // The operator scrolls the notes back up, then picks a symbol: it goes in
    // at the cursor, at the bottom, and the editor shows it there.
    await content.evaluate((el) => { el.scrollTop = 0; });
    await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
    await panel.locator('.mustry-rte-btn[aria-label="Symboles"]').click();
    await popup(page).getByRole('menuitem', { name: 'Ligne 3' }).click();
    await popup(page).getByRole('menuitem', { name: 'L3-A' }).click();
    await expect(editor).toContainText('finL3-A');
    await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test('richtext symbols: toggling the menu at runtime keeps the editor, its draft and its undo', async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const rte = editorWith(page, 'Bold');
    const editor = rte.locator('.ProseMirror');
    await expect(rte.locator('.mustry-rte-symbols-btn')).toHaveCount(0);
    await editor.getByText('Motor M-12').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' checked');
    await expect(rte.locator('.mustry-commit-badge')).toBeVisible();
    // Tag the live editor element: a rebuild would replace it.
    await editor.evaluate((el) => { (el as unknown as { probe: number }).probe = 1; });

    await page.getByRole('button', { name: 'Toggle the symbols menu (right editor)' }).click();
    await expect(rte.locator('.mustry-rte-symbols-btn')).toHaveCount(1);
    expect(await editor.evaluate((el) => (el as unknown as { probe?: number }).probe)).toBe(1);
    await expect(editor).toContainText('running at 98 checked');
    await expect(rte.locator('.mustry-rte-btn[aria-label="Undo"]')).toBeEnabled();
});

test('richtext symbols: the menu closes when a scrolling container hides its button', async ({ page }) => {
    // Tall enough that the popup hangs freely under the button (not pinned to
    // the window's bottom edge), so a scroll visibly moves it.
    await page.setViewportSize({ width: 1280, height: 1100 });
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const btn = editorWith(page, 'Symbolen').locator('.mustry-rte-btn[aria-label="Symbolen"]');

    await btn.click();
    await expect(popup(page)).toBeVisible();
    const top0 = (await popup(page).boundingBox())!.y;
    // A small scroll: the button is still whole, the popup follows it.
    expect(await scrollAround(btn, 20)).toEqual({ clipped: 'none' });
    await expect.poll(async () => Math.round(top0 - (await popup(page).boundingBox())!.y)).toBe(20);
    // The button starts going under the container's edge, though it is still
    // inside the window: the menu must not hang on over the neighbours.
    expect(await scrollAround(btn, 50)).toEqual({ clipped: 'partly' });
    const box = (await btn.boundingBox())!;
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height);
    await expect(popup(page)).toHaveCount(0);
});

test('richtext symbols: the menu follows a window resize and stays inside it', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    await cursorAfterIsolate(page);
    await page.locator(`${EDIT} .mustry-rte-btn[aria-label="Symbols"]`).click();
    await expect(popup(page)).toBeVisible();
    await page.setViewportSize({ width: 760, height: 520 });
    await expect(popup(page)).toBeVisible();
    await expect.poll(async () => {
        const b = (await popup(page).boundingBox())!;
        return Math.round(b.x + b.width) <= 760 - 8 && Math.round(b.y + b.height) <= 520 - 8 && b.y >= 8;
    }).toBe(true);
});

test('richtext symbols: a keyboard-opened menu closed by a scroll hands focus back to the editor', async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const rte = editorWith(page, 'Symbolen');
    const editor = rte.locator('.ProseMirror');
    const btn = rte.locator('.mustry-rte-btn[aria-label="Symbolen"]');
    await editor.click();
    await shiftTabTo(page, btn);
    await page.keyboard.press('Enter');
    await expect(popup(page).getByRole('menuitem', { name: 'Graden' })).toBeFocused();

    // Hiding the button closes the menu the user did not close: focus must
    // not be left on <body>, where the next keys would go nowhere.
    expect(await scrollAround(btn, 120)).toEqual({ clipped: 'fully' });
    await expect(popup(page)).toHaveCount(0);
    await expect(editor).toBeFocused();
    await page.keyboard.type('Z');
    await expect(editor).toContainText('Z');
});

test("richtext symbols: the popup's clicks and keys do not reach the author's scripts on the editor", async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    // The French editor has onClick and onKeyDown DOM scripts counting into a label.
    const count = page.getByText(/^root events:/);
    await expect(count).toHaveText('root events: 0');
    const btn = editorWith(page, 'Symboles').locator('.mustry-rte-btn[aria-label="Symboles"]');
    await btn.click();
    // Control: the button sits inside the editor, so its click does count.
    await expect(count).toHaveText('root events: 1');

    const group = popup(page).getByRole('menuitem', { name: 'Ligne 3' });
    await group.click();
    await group.press('x');
    // Close with the button again: the second count arrives after anything
    // the popup might have sent, so exactly 2 means the popup sent nothing.
    await btn.click();
    await expect(popup(page)).toHaveCount(0);
    await expect(count).toHaveText('root events: 2');
});
