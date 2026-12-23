import { test, expect, openRoute } from './helpers';
import type { Locator, Page } from '@playwright/test';

// Rich Text Editor @mentions (#283). /rte-mentions holds an edit instance
// whose data.mentionables lists five people (Jan Peeters, Mia Vermeer, José
// Álvarez, Maintenance team, Kiran Patel) and whose onSave runs the reference
// notify script; labels for output.mentions and the last save; a button that
// toggles config.features.mention; the note in display mode (onMentionClick
// writes a label); and an edit instance with no mentionables. The seeded note
// mentions Mia Vermeer, an id no longer listed ("Former Lead"), a crafted
// span (id jpeeters, label "Mia Vermeer", handlers, style) and a mention
// span without an id. Both instances bind the same mentionables. The note lives in
// session.custom, so it survives a reload.

const ROUTE = '/rte-mentions';

const editRoot = (page: Page): Locator => page.locator('.mustry-rte:not(.mustry-rte--display)').first();
const editor = (page: Page): Locator => editRoot(page).locator('.ProseMirror');
const display = (page: Page): Locator => page.locator('.mustry-rte--display .ProseMirror');
const noList = (page: Page): Locator => page.locator('.mustry-rte:not(.mustry-rte--display)').nth(1).locator('.ProseMirror');
/** The popup: portalled to <body>, so a later sibling cannot cover it. */
const popup = (page: Page): Locator => page.locator('body > .mustry-rte-mention-pop');
const options = (page: Page): Locator => popup(page).getByRole('option');
const chips = (root: Locator): Locator => root.locator('span[data-type="mention"]');
const label = (page: Page, prefix: string): Locator => page.getByText(prefix, { exact: false }).filter({ hasNotText: '#283' });
/** output.plainText of the edit instance, paragraphs joined by ' / '. */
const plain = (page: Page): Locator => label(page, 'output.plainText=');
const SEED_TEXT = 'output.plainText=Shift note for @Mia Vermeer: line 3 filler restarted at 06:40. / '
    + 'Handover to @Former Lead, and a pasted fake: @Jan Peeters and one without an id: @Ghost.';

async function open(page: Page): Promise<void> {
    await openRoute(page, ROUTE, '.mustry-rte .ProseMirror');
    await expect(chips(editor(page))).toHaveCount(3);
}

/** Cursor at the end of the note, ready to type: a click in the empty
 *  space right of its last line (not on a chip in the middle of it). */
async function typeAtEnd(page: Page, text: string, tap = false): Promise<void> {
    const last = editor(page).locator('p').last();
    const box = (await last.boundingBox())!;
    const position = { x: box.width - 4, y: box.height / 2 };
    await (tap ? last.tap({ position }) : last.click({ position }));
    await page.keyboard.press('End');
    await page.keyboard.type(text);
}

test('richtext mentions: the seeded note renders chips, stored labels and nothing unsafe', async ({ page }) => {
    await open(page);
    for (const root of [editor(page), display(page)]) {
        await expect(chips(root)).toHaveText(['@Mia Vermeer', '@Former Lead', '@Jan Peeters']);
        // An id no longer in data.mentionables keeps the label it was saved with.
        await expect(chips(root).nth(1)).toHaveAttribute('data-id', 'former');
        // A chip is one non-editable unit.
        await expect(chips(root).first()).toHaveAttribute('contenteditable', 'false');
        // The crafted span keeps only its id; a listed id shows its current
        // label, not the one the markup claims.
        const fake = chips(root).nth(2);
        await expect(fake).toHaveAttribute('data-label', 'Jan Peeters');
        for (const attr of ['onclick', 'onmouseover', 'style', 'class', 'data-mention-suggestion-char']) {
            await expect(fake).not.toHaveAttribute(attr, /.*/);
        }
        // A span without a data-id is not a mention: its text stays as text.
        await expect(root).toContainText('one without an id: @Ghost.');
    }
    await chips(display(page)).nth(2).hover();
    await chips(display(page)).nth(2).click();
    expect(await page.evaluate(() => (window as unknown as { __rtePwned?: number }).__rtePwned)).toBeUndefined();
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters');
    // Correcting the labels of bound content is not an edit.
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
});

test('richtext mentions: a renamed entry in data.mentionables shows on its chips at once', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Rename Mia', exact: true }).click();
    for (const root of [editor(page), display(page)]) {
        await expect(chips(root).first()).toHaveText('@Mia Vermeer-Smit');
    }
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
    // Undo has nothing to take back: the relabel is not an edit.
    await expect(editRoot(page).getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('richtext mentions: output.plainText reads each chip as it shows, also after a rename', async ({ page }) => {
    await open(page);
    // The crafted span reads as its chip (@Jan Peeters), not its own text.
    await expect(plain(page)).toHaveText(SEED_TEXT);
    await page.getByRole('button', { name: 'Rename Mia', exact: true }).click();
    await expect(plain(page)).toHaveText(SEED_TEXT.replace('@Mia Vermeer', '@Mia Vermeer-Smit'));
});

test('richtext mentions: a rename landing with the save\'s write-back leaves the editor clean', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Save: rename Mia first' }).click();
    await typeAtEnd(page, ' Done.');
    await expect(editRoot(page).getByText('Unsaved changes')).toBeVisible();
    await editRoot(page).getByRole('button', { name: 'Save' }).click();
    await expect(label(page, 'onSave mentions=')).toBeVisible();
    await expect(chips(editor(page)).first()).toHaveText('@Mia Vermeer-Smit');
    await expect(chips(display(page)).first()).toHaveText('@Mia Vermeer-Smit');
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
    // Clean, so the next bound note replaces the draft (a dirty one is kept).
    await page.getByRole('button', { name: 'Load next note' }).click();
    await expect(editor(page)).toHaveText('next note');
    await expect(plain(page)).toHaveText('output.plainText=next note');
});

test('richtext mentions: a list change re-derives plainText from the note on screen, not an older save', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Save: keep no copy' }).click();
    await typeAtEnd(page, ' draft A');
    await editRoot(page).getByRole('button', { name: 'Save' }).click();
    await expect(label(page, 'onSave mentions=')).toBeVisible();
    await expect(plain(page)).toContainText('draft A');
    await page.getByRole('button', { name: 'Load next note' }).click();
    await expect(editor(page)).toHaveText('next note');
    await expect(plain(page)).toHaveText('output.plainText=next note');
    await page.getByRole('button', { name: 'Add a person' }).click();
    // The list change has landed once the popup offers the new person. The
    // popup queries the list on each keystroke only, so retype the last one
    // until it does.
    await typeAtEnd(page, ' @new');
    await expect(async () => {
        await page.keyboard.press('Backspace');
        await page.keyboard.type('w');
        await expect(options(page)).toHaveText([/New Hire/], { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(plain(page)).toHaveText('output.plainText=next note');
});

test('richtext mentions: no popup opens without anyone typing in the editor', async ({ page }) => {
    await open(page);
    // The seeded note ends in '@Ghost.', and loading it leaves the cursor
    // there: the suggestion must not start in an editor nobody focused.
    await page.waitForTimeout(500);
    await expect(editor(page).locator('.mustry-rte-mention-query')).toHaveCount(0);
    await expect(popup(page)).toHaveCount(0);
});

test('richtext mentions: typing @ lists everyone and filters as you type', async ({ page }) => {
    await open(page);
    await typeAtEnd(page, ' cc @');
    await expect(options(page)).toHaveCount(5);
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.type('m');
    await expect(options(page)).toHaveCount(2);
    await expect(options(page).nth(0)).toContainText('Mia Vermeer');
    await expect(options(page).nth(1)).toContainText('Maintenance team');
    await page.keyboard.press('Backspace');
    // Accents and case are ignored, a later word matches.
    await page.keyboard.type('ALV');
    await expect(options(page)).toHaveCount(1);
    await expect(options(page).first()).toContainText('José Álvarez');
    await page.keyboard.type('zz');
    await expect(popup(page)).toHaveText('No matches');
    // Nothing listed: Enter keeps its meaning and starts a new paragraph,
    // which ends the query and closes the popup.
    await page.keyboard.press('Enter');
    await expect(popup(page)).toHaveCount(0);
    await expect(editor(page).locator('p')).toHaveCount(3);
});

test('richtext mentions: keyboard pick inserts a chip and updates output.mentions', async ({ page }) => {
    await open(page);
    await typeAtEnd(page, ' cc @');
    await expect(options(page)).toHaveCount(5);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(2)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(popup(page)).toHaveCount(0);
    await expect(chips(editor(page))).toHaveCount(4);
    await expect(chips(editor(page)).last()).toHaveText('@Mia Vermeer');
    // Mia was already mentioned: the list stays distinct.
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters');
    // A space follows the chip, so typing goes on after it.
    await page.keyboard.type('and @kir');
    await page.keyboard.press('Tab');
    await expect(chips(editor(page)).last()).toHaveText('@Kiran Patel');
    await expect(editor(page)).toContainText('@Mia Vermeer and @Kiran Patel');
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters,kpatel');
    // Escape closes the popup and leaves the typed text.
    // (the pick put a space after the chip)
    await page.keyboard.type('@ja');
    await expect(options(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await expect(editor(page)).toContainText('@Kiran Patel @ja');
    // Backspace right after a chip turns it back into '@' to pick again.
    for (let i = 0; i < 5; i++) {
        await page.keyboard.press('Backspace');
    }
    await expect(chips(editor(page))).toHaveCount(4);
    await expect(popup(page)).toBeVisible();
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters');
});

test('richtext mentions: focus leaving the editor closes the popup', async ({ page }) => {
    await open(page);
    await typeAtEnd(page, ' @zz');
    await expect(popup(page)).toHaveText('No matches');
    // Nothing to pick: Tab moves focus on.
    await page.keyboard.press('Tab');
    await expect(popup(page)).toHaveCount(0);
    await typeAtEnd(page, ' @m');
    await expect(options(page)).toHaveCount(2);
    await page.getByText('Display mode (the saved note):').click();
    await expect(popup(page)).toHaveCount(0);
});

test('richtext mentions: disabling the editor closes the popup, and nothing lands in it', async ({ page }) => {
    await open(page);
    // The button's script turns config.enabled off 2 s later, while the popup is open.
    await page.getByRole('button', { name: 'Disable editor in 2 s' }).click();
    await typeAtEnd(page, ' cc @m');
    await expect(options(page)).toHaveCount(2);
    await expect(editRoot(page)).toHaveClass(/is-disabled/, { timeout: 10_000 });
    // Were it still open, a pick would put a chip into the disabled editor.
    if (await popup(page).count()) {
        await options(page).first().click();
    }
    await expect(popup(page)).toHaveCount(0);
    await expect(chips(editor(page))).toHaveCount(3);
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters');
});

test('richtext mentions: Save hands the mention list to the script, and it survives a reload', async ({ page }) => {
    await open(page);
    await typeAtEnd(page, ' cc @kir');
    await page.keyboard.press('Enter');
    await editRoot(page).getByRole('button', { name: 'Save' }).click();
    // The reference script got event.mentions, notified the listed people
    // and ignored the id data.mentionables no longer has.
    await expect(label(page, 'onSave mentions=')).toHaveText(
        'onSave mentions=mvermeer,former,jpeeters,kpatel | notify=mvermeer,jpeeters,kpatel | unknown=former'
    );
    await expect(chips(display(page))).toHaveText(['@Mia Vermeer', '@Former Lead', '@Jan Peeters', '@Kiran Patel']);
    await page.reload();
    await openRoute(page, ROUTE, '.mustry-rte .ProseMirror');
    for (const root of [editor(page), display(page)]) {
        await expect(chips(root)).toHaveText(['@Mia Vermeer', '@Former Lead', '@Jan Peeters', '@Kiran Patel']);
        await expect(chips(root).last()).toHaveAttribute('data-id', 'kpatel');
    }
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters,kpatel');
    await expect(editRoot(page).getByText('Unsaved changes')).toHaveCount(0);
});

test('richtext mentions: a chip in display mode fires onMentionClick', async ({ page }) => {
    await open(page);
    await chips(display(page)).nth(1).click();
    await expect(label(page, 'onMentionClick id=')).toHaveText('onMentionClick id=former label=Former Lead');
    await chips(display(page)).first().click();
    await expect(label(page, 'onMentionClick id=')).toHaveText('onMentionClick id=mvermeer label=Mia Vermeer');
    // In the editor a click on a chip puts the cursor right after it.
    await chips(editor(page)).nth(1).click();
    await page.keyboard.type('!');
    await expect(editor(page)).toContainText('@Former Lead!, and a pasted fake');
    await expect(label(page, 'onMentionClick id=')).toHaveText('onMentionClick id=mvermeer label=Mia Vermeer');
});

test('richtext mentions: config.features.mention off drops the chips and the popup', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Toggle mentions' }).click();
    await expect(page.getByText('features.mention=off')).toBeVisible();
    // No mention node in the schema: the mentions are plain text now.
    await expect(chips(editor(page))).toHaveCount(0);
    await expect(editor(page)).toContainText('Shift note for @Mia Vermeer: line 3');
    await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=');
    // plainText reads the spans as the editor now shows them: as their text.
    await expect(plain(page)).toContainText('a pasted fake: anything and');
    await typeAtEnd(page, ' @m');
    await page.waitForTimeout(300);
    await expect(popup(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Toggle mentions' }).click();
    await expect(page.getByText('features.mention=on')).toBeVisible();
    await typeAtEnd(page, ' @m');
    await expect(options(page)).toHaveCount(2);
});

test('richtext mentions: without data.mentionables, @ opens nothing', async ({ page }) => {
    await open(page);
    await noList(page).click();
    await page.keyboard.type('Ask @m');
    await page.waitForTimeout(300);
    await expect(popup(page)).toHaveCount(0);
    await expect(noList(page)).toHaveText('Ask @m');
});

test.describe('touch', () => {
    test.use({ hasTouch: true });

    test('richtext mentions: tap a suggestion', async ({ page }) => {
        await open(page);
        await typeAtEnd(page, ' cc @', true);
        await expect(options(page)).toHaveCount(5);
        await options(page).filter({ hasText: 'Maintenance team' }).tap();
        await expect(popup(page)).toHaveCount(0);
        await expect(chips(editor(page)).last()).toHaveText('@Maintenance team');
        await expect(label(page, 'output.mentions=')).toHaveText('output.mentions=mvermeer,former,jpeeters,maint');
        // The editor kept focus through the tap: typing goes on after the chip.
        await page.keyboard.type('please');
        await expect(editor(page)).toContainText('@Maintenance team please');
    });
});
