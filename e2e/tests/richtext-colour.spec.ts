import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// Rich Text Editor text colour and highlight (#287). /rte-colour holds an
// edit instance with the built-in palettes, whose onSave stores the note and
// shows it in a "saved:" label; the same note in display mode; buttons that
// toggle config.features.color and .highlight and switch the session theme;
// and a Dutch editor with its own config.palette, which "Drop Alarm" narrows
// at runtime. The seed holds a palette colour ("leak"), a palette highlight
// ("check seal"), an off-palette colour ("lime"), a crafted style with a
// palette colour ("crafted") and two marks without a palette colour.

const ROUTE = '/rte-colour';
const RED = 'color-mix(in srgb, var(--error, #de1b1b) 60%, var(--neutral-90, #323232))';
const GREEN = 'color-mix(in srgb, var(--success, #038537) 65%, var(--neutral-90, #323232))';
const BLUE = 'color-mix(in srgb, var(--info, #3272d9) 65%, var(--neutral-90, #323232))';
const YELLOW = 'color-mix(in srgb, #ffd400 20%, var(--neutral-10, #fafafa))';
const ORANGE_HL = 'color-mix(in srgb, var(--warning, #ad5f00) 20%, var(--neutral-10, #fafafa))';

const editRoot = (page: Page): Locator => page.locator('.mustry-rte:not(.mustry-rte--display)').first();
const editor = (page: Page): Locator => editRoot(page).locator('.ProseMirror');
const display = (page: Page): Locator => page.locator('.mustry-rte--display .ProseMirror');
const customRoot = (page: Page): Locator => page.locator('.mustry-rte:not(.mustry-rte--display)').nth(1);
/** The open swatch popup: portalled to <body>. */
const popup = (page: Page): Locator => page.locator('body > .mustry-rte-palette-pop');
const saved = (page: Page): Locator => page.getByText('saved:', { exact: false });

async function open(page: Page): Promise<void> {
    await openRoute(page, ROUTE, '.mustry-rte .ProseMirror');
    await expect(editor(page).locator('span[style]')).toHaveCount(2);
}

/** Select `text` inside `root` (a .ProseMirror), as a drag over it would. */
async function select(root: Locator, text: string): Promise<void> {
    await root.click();
    await root.evaluate((el, t) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const i = (n.textContent || '').indexOf(t);
            if (i >= 0) {
                const r = document.createRange();
                r.setStart(n, i);
                r.setEnd(n, i + t.length);
                const sel = window.getSelection()!;
                sel.removeAllRanges();
                sel.addRange(r);
                return;
            }
        }
        throw new Error(`text not found: ${t}`);
    }, text);
    // ProseMirror takes the DOM selection over on selectionchange, and
    // ignores it once the editor has lost focus: wait for the editor's own
    // selection (TipTap keeps the editor on its element) before a toolbar
    // button takes the focus.
    await expect.poll(() => root.evaluate((el) => {
        const ed = (el as unknown as { editor: { state: { selection: { from: number; to: number }; doc: { textBetween(a: number, b: number): string } } } }).editor;
        return ed.state.doc.textBetween(ed.state.selection.from, ed.state.selection.to);
    })).toBe(text);
}

/** How the browser computes `color` written as `css` (no theme variables),
 *  to compare with a palette colour resolved in the session's theme. */
async function probe(page: Page, css: string): Promise<string> {
    return page.evaluate((c) => {
        const el = document.createElement('span');
        el.style.color = c;
        document.body.appendChild(el);
        const out = getComputedStyle(el).color;
        el.remove();
        return out;
    }, css);
}

async function save(page: Page): Promise<void> {
    await editRoot(page).getByRole('button', { name: 'Save' }).click();
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
}

test('richtext colour: bound content keeps palette colours and drops everything else', async ({ page }) => {
    await open(page);
    for (const root of [editor(page), display(page)]) {
        await expect(root.locator('span[style]')).toHaveCount(2);
        // The browser's spelling of the style: a var() value as written.
        await expect(root.getByText('leak')).toHaveAttribute('style', `color: ${RED};`);
        // A crafted style keeps only its palette colour: no position, no url().
        await expect(root.getByText('crafted')).toHaveAttribute('style', `color: ${GREEN};`);
        await expect(root.getByText('crafted')).not.toHaveAttribute('onclick', /.*/);
        // An off-palette colour is dropped, text and all kept.
        await expect(root).toContainText('Pasted: lime, crafted');
        await expect(root.locator('span', { hasText: 'lime' })).toHaveCount(0);
        // Only the mark with a palette colour survives.
        await expect(root.locator('mark')).toHaveCount(1);
        await expect(root.locator('mark')).toHaveText('check seal');
        await expect(root.locator('mark')).toHaveAttribute('data-color', YELLOW);
    }
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __rtePwned?: number }).__rtePwned)).toBeUndefined();
});

test('richtext colour: a swatch colours the selection and Save stores the palette value', async ({ page }) => {
    await open(page);
    await select(editor(page), 'Pump');
    const button = editRoot(page).getByRole('button', { name: 'Text colour' });
    await button.click();
    await expect(popup(page)).toBeVisible();
    await expect(popup(page)).toHaveAttribute('aria-label', 'Text colour');
    await expect(popup(page).getByRole('menuitemradio')).toHaveCount(6);
    await popup(page).getByRole('menuitemradio', { name: 'Blue' }).click();
    await expect(popup(page)).toHaveCount(0);
    await expect(editor(page).getByText('Pump')).toHaveAttribute('style', `color: ${BLUE};`);
    // The button's bar shows the selection's colour.
    await expect(button.locator('.mustry-rte-palette-bar')).toHaveAttribute('style', /background-color/);
    await save(page);
    await expect(saved(page)).toContainText(`<span style="color: ${BLUE};">Pump</span>`);
    await expect(display(page).getByText('Pump')).toHaveAttribute('style', `color: ${BLUE};`);
});

test('richtext colour: the highlight popup works from the keyboard', async ({ page }) => {
    await open(page);
    await select(editor(page), 'restart');
    const button = editRoot(page).getByRole('button', { name: 'Highlight' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(popup(page)).toBeVisible();
    // Focus starts on the first swatch; Right moves to the next.
    await expect(popup(page).getByRole('menuitemradio', { name: 'Yellow' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(popup(page).getByRole('menuitemradio', { name: 'Orange' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(popup(page)).toHaveCount(0);
    // Focus is back in the editor, with the selection.
    await expect(editor(page)).toBeFocused();
    await expect(editor(page).locator('mark', { hasText: 'restart' })).toHaveAttribute('data-color', ORANGE_HL);
    // Escape closes without a pick, focus back in the editor.
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(popup(page).getByRole('menuitemradio', { name: 'Orange' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    await save(page);
    await expect(saved(page)).toContainText(
        `<mark data-color="${ORANGE_HL}" style="background-color: ${ORANGE_HL}; color: inherit;">restart</mark>`
    );
});

test('richtext colour: the remove entry clears the colour and the highlight', async ({ page }) => {
    await open(page);
    await select(editor(page), 'leak');
    await editRoot(page).getByRole('button', { name: 'Text colour' }).click();
    await expect(popup(page).getByRole('menuitemradio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');
    await popup(page).getByRole('menuitem', { name: 'Remove colour' }).click();
    await expect(editor(page).locator('span', { hasText: 'leak' })).toHaveCount(0);
    await select(editor(page), 'check seal');
    await editRoot(page).getByRole('button', { name: 'Highlight' }).click();
    await popup(page).getByRole('menuitem', { name: 'Remove highlight' }).click();
    await expect(editor(page).locator('mark')).toHaveCount(0);
    await save(page);
    await expect(saved(page)).toContainText('Pump P-7: leak found, check seal before restart.');
    await expect(saved(page)).not.toContainText('<mark');
});

test('richtext colour: with the features off the buttons go and the colours are dropped', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Toggle text colour' }).click();
    await expect(page.getByText('color=false highlight=true')).toBeVisible();
    await expect(editRoot(page).getByRole('button', { name: 'Text colour' })).toHaveCount(0);
    await expect(editor(page).locator('span[style]')).toHaveCount(0);
    await expect(editor(page)).toContainText('Pump P-7: leak found');
    await expect(editor(page).locator('mark')).toHaveCount(1);
    await page.getByRole('button', { name: 'Toggle highlight' }).click();
    await expect(page.getByText('color=false highlight=false')).toBeVisible();
    await expect(editRoot(page).getByRole('button', { name: 'Highlight' })).toHaveCount(0);
    await expect(editor(page).locator('mark')).toHaveCount(0);
    await expect(editor(page)).toContainText('check seal before restart.');
    // Back on: the bound note shows its colours again.
    await page.getByRole('button', { name: 'Toggle text colour' }).click();
    await page.getByRole('button', { name: 'Toggle highlight' }).click();
    await expect(editor(page).getByText('leak')).toHaveAttribute('style', `color: ${RED};`);
    await expect(editor(page).locator('mark')).toHaveCount(1);
});

test('richtext colour: config.palette replaces the built-in palette', async ({ page }) => {
    await open(page);
    const root = customRoot(page);
    const pm = root.locator('.ProseMirror');
    // '#C00000' as the browser writes it. A saved note holds that spelling
    // ("saved alarm") and still matches the palette; the built-in red is not
    // in this palette.
    await expect(pm.getByText('alarm', { exact: true })).toHaveAttribute('style', 'color: rgb(192, 0, 0);');
    await expect(pm.getByText('saved alarm')).toHaveAttribute('style', 'color: rgb(192, 0, 0);');
    await expect(pm.locator('span', { hasText: 'built-in red' })).toHaveCount(0);
    await expect(pm.locator('mark')).toHaveAttribute('data-color', 'rgb(255 230 0 / 40%)');
    await root.getByRole('button', { name: 'Tekstkleur' }).click();
    const swatches = popup(page).getByRole('menuitemradio');
    await expect(swatches).toHaveCount(2);
    await expect(swatches.nth(0)).toHaveAccessibleName('Alarm');
    // A built-in value without a name gets its built-in name, in the locale.
    await expect(swatches.nth(1)).toHaveAccessibleName('Blauw');
    await expect(popup(page).getByRole('menuitem', { name: 'Kleur verwijderen' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
});

test('richtext colour: a palette change at runtime drops the colours it took out', async ({ page }) => {
    await open(page);
    const root = customRoot(page);
    const pm = root.locator('.ProseMirror');
    await expect(pm.getByText('alarm', { exact: true })).toHaveAttribute('style', 'color: rgb(192, 0, 0);');
    await expect(pm.getByText('info', { exact: true })).toHaveAttribute('style', `color: ${BLUE};`);
    // The button sets config.palette.color to the built-in blue alone.
    await page.getByRole('button', { name: 'Drop Alarm' }).click();
    await expect(pm.locator('span[style]')).toHaveCount(1);
    await expect(pm.getByText('info', { exact: true })).toHaveAttribute('style', `color: ${BLUE};`);
    await expect(pm).toContainText('alarm, saved alarm and built-in red, info, marker.');
    // The highlight palette did not change.
    await expect(pm.locator('mark')).toHaveAttribute('data-color', 'rgb(255 230 0 / 40%)');
    await root.getByRole('button', { name: 'Tekstkleur' }).click();
    await expect(popup(page).getByRole('menuitemradio')).toHaveCount(1);
    await expect(popup(page).getByRole('menuitemradio')).toHaveAccessibleName('Blauw');
    await page.keyboard.press('Escape');
});

test('richtext colour: a real paste keeps palette colours and drops the rest', async ({ page }) => {
    await open(page);
    await select(editor(page), 'restart');
    // The paste event a browser fires, with the HTML another page would put
    // on the clipboard: an off-palette colour, a palette colour with extra
    // declarations, and a mark with an off-palette background.
    await editor(page).evaluate((el, green) => {
        const dt = new DataTransfer();
        dt.setData('text/html',
            '<span style="color: red">redpaste</span> ' +
            `<span style="position: fixed; color: ${green}; background: url(x)">greenpaste</span> ` +
            '<mark style="background-color: yellow">markpaste</mark>');
        dt.setData('text/plain', 'redpaste greenpaste markpaste');
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, GREEN);
    await expect(editor(page)).toContainText('check seal before redpaste greenpaste markpaste');
    await expect(editor(page).locator('span', { hasText: 'redpaste' })).toHaveCount(0);
    await expect(editor(page).getByText('greenpaste')).toHaveAttribute('style', `color: ${GREEN};`);
    await expect(editor(page).locator('mark', { hasText: 'markpaste' })).toHaveCount(0);
    await save(page);
    await expect(saved(page)).toContainText(`<span style="color: ${GREEN};">greenpaste</span>`);
    await expect(saved(page)).not.toContainText('redpaste</span>');
});

test('richtext colour: the theme variables follow a switch to the dark theme', async ({ page }) => {
    await open(page);
    // The stock light theme's --error mixed toward its text colour.
    await expect(editor(page).getByText('leak')).toHaveCSS('color', await probe(page, 'color-mix(in srgb, #de1b1b 60%, #323232)'));
    await page.getByRole('button', { name: 'Dark theme' }).click();
    // The stock dark theme's --error and --success, mixed toward its (light) text colour.
    await expect(editor(page).getByText('leak')).toHaveCSS('color', await probe(page, 'color-mix(in srgb, #f55353 60%, #f4f4f4)'));
    await expect(display(page).getByText('crafted')).toHaveCSS('color', await probe(page, 'color-mix(in srgb, #0aa648 65%, #f4f4f4)'));
    // The stored value does not change with the theme.
    await expect(editor(page).getByText('leak')).toHaveAttribute('style', `color: ${RED};`);
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
    await page.getByRole('button', { name: 'Light theme' }).click();
    await expect(editor(page).getByText('leak')).toHaveCSS('color', await probe(page, 'color-mix(in srgb, #de1b1b 60%, #323232)'));
});
