import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// Rich Text Editor emoji by :shortcode: (#288), on the views of the other
// rich text specs. /rte-mentions has an empty editor to type in, and one with
// people to @mention; /rte-notes has charLimit 30 and shows the stored HTML;
// /rte adds the shortcode "pump" through config.emoji; the second editor on
// /rte-symbols has config.features.emoji off.

const empty = (page: Page): Locator => page.locator('.mustry-rte:not(.mustry-rte--display)').nth(1).locator('.ProseMirror');
/** The popup: portalled to <body>, shared with the @mentions. */
const popup = (page: Page): Locator => page.locator('body > .mustry-rte-mention-pop');
const options = (page: Page): Locator => popup(page).getByRole('option');

async function openEmpty(page: Page): Promise<void> {
    await openRoute(page, '/rte-mentions', '.mustry-rte .ProseMirror');
    await empty(page).click();
}

test('richtext emoji: a complete shortcode becomes the emoji, other colons stay', async ({ page }) => {
    await openEmpty(page);
    await page.keyboard.type('Leak :warning: at 12:30, mix 1:50, C:\\temp, Note:fire: :nosuch: https://example.com ok');
    await expect(empty(page)).toHaveText('Leak ⚠️ at 12:30, mix 1:50, C:\\temp, Note:fire: :nosuch: https://example.com ok');
    await expect(empty(page).locator('a')).toHaveText('https://example.com');
    await expect(popup(page)).toHaveCount(0);
});

test('richtext emoji: the popup filters, picks by keyboard, and undo gives the text back', async ({ page }) => {
    await openEmpty(page);
    await page.keyboard.type('Lamp :c');
    await page.waitForTimeout(300);
    await expect(popup(page)).toHaveCount(0);
    await page.keyboard.type('ir');
    await expect(options(page)).toHaveText([/red_circle/, /yellow_circle/, /green_circle/]);
    await expect(popup(page)).toHaveAttribute('aria-label', 'Emoji suggestions');
    await expect(popup(page).getByRole('option', { selected: true })).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(empty(page)).toHaveText('Lamp 🟡');
    await expect(popup(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(empty(page)).toHaveText('Lamp :cir');
    await expect(popup(page)).toHaveCount(0);
    // Escape closes the popup, and Enter is a new paragraph again.
    await page.keyboard.type('c');
    await expect(options(page)).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(empty(page).locator('p')).toHaveCount(2);
});

test('richtext emoji: Enter with no row selected is a new line, Tab takes the first row', async ({ page }) => {
    await openEmpty(page);
    await page.keyboard.type('Valve open :no');
    await expect(options(page)).toHaveText([/no_entry/]);
    await expect(options(page)).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('Enter');
    await expect(popup(page)).toHaveCount(0);
    await expect(empty(page).locator('p')).toHaveText(['Valve open :no', '']);
    await page.keyboard.type(':no');
    await expect(options(page)).toHaveText([/no_entry/]);
    await page.keyboard.press('Tab');
    await expect(empty(page).locator('p')).toHaveText(['Valve open :no', '⛔']);
});

test('richtext emoji: a mouse pick keeps the focus, next to an @mention', async ({ page }) => {
    await openRoute(page, '/rte-mentions', '.mustry-rte .ProseMirror');
    const editor = page.locator('.mustry-rte .ProseMirror').first();
    const last = editor.locator('p').last();
    const box = (await last.boundingBox())!;
    await last.click({ position: { x: box.width - 4, y: box.height / 2 } });
    await page.keyboard.press('End');
    await page.keyboard.type(' @kir');
    await expect(options(page)).toHaveText([/Kiran Patel/]);
    await page.keyboard.press('Enter');
    await page.keyboard.type(':wre');
    await expect(options(page)).toHaveText([/🔧\s*wrench/, /hammer_and_wrench/]);
    await options(page).first().click();
    await page.keyboard.type(' done');
    await expect(editor).toContainText('@Kiran Patel 🔧 done');
});

test('richtext emoji: stored as plain text, and one character for charLimit', async ({ page }) => {
    await openRoute(page, '/rte-notes', '.mustry-rte .ProseMirror');
    const editor = page.locator('.mustry-rte .ProseMirror');
    await expect(editor).toHaveText('Pump A is fine');
    await editor.click();
    await page.keyboard.press('End');
    // 14 + 1 + 1 characters, which leaves room for 14 more.
    await page.keyboard.type(' :warning:');
    await expect(editor).toHaveText('Pump A is fine ⚠️');
    await page.keyboard.type('12345678901234X');
    await expect(editor).toHaveText('Pump A is fine ⚠️12345678901234');
    await page.locator('.mustry-commit-save').click();
    await expect(page.getByText('stored: <p>Pump A is fine ⚠️12345678901234</p>')).toBeVisible();
});

test('richtext emoji: config.emoji adds a shortcode', async ({ page }) => {
    await openRoute(page, '/rte', '.mustry-rte');
    const root = page.locator('.mustry-rte:not(.mustry-rte--display)');
    await root.locator('.ProseMirror').getByText('Isolate the pump').click();
    await page.keyboard.press('End');
    // The click's selection has landed once the toolbar shows it.
    await expect(root.locator('.mustry-rte-btn[aria-label="Bulleted list"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type(' :pump: :fire:');
    await expect(root.locator('.ProseMirror')).toContainText('Isolate the pump ⛽ 🔥');
});

test('richtext emoji: config.features.emoji off leaves every shortcode as typed', async ({ page }) => {
    await openRoute(page, '/rte-symbols', '.mustry-rte');
    const editor = page.locator('.mustry-rte').nth(1).locator('.ProseMirror');
    await editor.locator('p').last().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' :fire: :war');
    await expect(editor).toContainText(':fire: :war');
    await page.waitForTimeout(300);
    await expect(popup(page)).toHaveCount(0);
});

test.describe('touch', () => {
    test.use({ hasTouch: true });

    test('richtext emoji: tap a suggestion', async ({ page }) => {
        await openRoute(page, '/rte-mentions', '.mustry-rte .ProseMirror');
        await empty(page).tap();
        await page.keyboard.type('Stop :sto');
        await expect(options(page)).toHaveText([/stop_sign/]);
        await options(page).first().tap();
        await expect(popup(page)).toHaveCount(0);
        await page.keyboard.type(' now');
        await expect(empty(page)).toHaveText('Stop 🛑 now');
    });
});
