import { Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

// Box zoom (config.zoom.box): shift + mouse drag on /panzoom draws a rectangle
// and the viewport flies to fit it. The page starts at fit (about 34%), with
// the content centered and the minimap hidden, so the middle is free to draw in.

interface Tf { tx: number; ty: number; s: number }

/** The content transform IS the viewport. */
async function transform(page: Page): Promise<Tf> {
    const css = await page.locator('.mustry-pz-content').evaluate((el) => (el as HTMLElement).style.transform);
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(css);
    if (!m) {
        throw new Error(`unexpected transform: ${css}`);
    }
    return { tx: Number(m[1]), ty: Number(m[2]), s: Number(m[3]) };
}

/** The viewport's page position and inner size. */
async function viewport(page: Page): Promise<{ x: number; y: number; w: number; h: number }> {
    const box = (await page.locator('.mustry-pz-viewport').boundingBox())!;
    const inner = await page.locator('.mustry-pz-viewport').evaluate((el) => [el.clientWidth, el.clientHeight]);
    return { x: box.x, y: box.y, w: inner[0], h: inner[1] };
}

/** Wait until the viewport stops moving (a fly or a write echo settled). */
async function settled(page: Page): Promise<Tf> {
    let last = '';
    await expect.poll(async () => {
        const now = JSON.stringify(await transform(page));
        const still = now === last;
        last = now;
        return still;
    }, { intervals: [250] }).toBe(true);
    return transform(page);
}

/** Press at (x1, y1), drag to (x2, y2), release; shift held unless told not to. */
async function drag(page: Page, x1: number, y1: number, x2: number, y2: number,
                    o: { shift?: boolean; escape?: boolean } = {}): Promise<void> {
    const shift = o.shift ?? true;
    if (shift) {
        await page.keyboard.down('Shift');
    }
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 8 });
    if (o.escape) {
        await page.keyboard.press('Escape');
        await expect(page.locator('.mustry-pz-box')).toHaveCount(0);
    }
    await page.mouse.up();
    if (shift) {
        await page.keyboard.up('Shift');
    }
}

async function open(page: Page, route = '/panzoom'): Promise<void> {
    await openRoute(page, route, '.mustry-panzoom');
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText(/%$/);
    await settled(page);
}

test('panzoom box: shift + drag draws a rectangle and flies to fit it', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    const before = await transform(page);
    // a 300x150 box around the middle of the viewport
    const x1 = v.x + v.w / 2 - 150, y1 = v.y + v.h / 2 - 75;
    await page.keyboard.down('Shift');
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x1 + 300, y1 + 150, { steps: 8 });
    const rect = (await page.locator('.mustry-pz-box').boundingBox())!;
    expect(Math.abs(rect.x - x1)).toBeLessThan(1.5);
    expect(Math.abs(rect.y - y1)).toBeLessThan(1.5);
    expect(Math.abs(rect.width - 300)).toBeLessThan(1.5);
    expect(Math.abs(rect.height - 150)).toBeLessThan(1.5);
    expect(await transform(page)).toEqual(before);   // drawing never pans
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(page.locator('.mustry-pz-box')).toHaveCount(0);

    const after = await settled(page);
    // the whole box fits: zoom grows by the smaller of the two ratios
    const factor = Math.min(v.w / 300, v.h / 150);
    expect(after.s / before.s).toBeCloseTo(factor, 1);
    // the content point under the box center is now under the viewport center
    const px = (v.w / 2 - before.tx) / before.s, py = (v.h / 2 - before.ty) / before.s;
    expect(Math.abs(after.tx + px * after.s - v.w / 2)).toBeLessThan(2);
    expect(Math.abs(after.ty + py * after.s - v.h / 2)).toBeLessThan(2);
    // and it was written to the two-way state (the label shows it to 2 decimals)
    const label = page.getByText('box zoom on | zoom', { exact: false });
    await expect.poll(async () => {
        const m = /zoom ([\d.]+)$/.exec((await label.textContent()) || '');
        return m ? Number(m[1]) : 0;
    }).toBeCloseTo(after.s, 1);
});

test('panzoom box: Escape during the drag cancels', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    const before = await transform(page);
    await drag(page, v.x + v.w / 2 - 150, v.y + v.h / 2 - 75, v.x + v.w / 2 + 150, v.y + v.h / 2 + 75, { escape: true });
    await page.waitForTimeout(600);   // the time a fly would need to show up
    expect(await transform(page)).toEqual(before);
});

test('panzoom box: a tiny rectangle cancels', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    const before = await transform(page);
    // past the 5px drag threshold, under the 10px minimum
    await drag(page, v.x + v.w / 2, v.y + v.h / 2, v.x + v.w / 2 + 8, v.y + v.h / 2 + 3);
    await page.waitForTimeout(600);
    expect(await transform(page)).toEqual(before);
});

test('panzoom box: a small box stops at config.zoom.max', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    await drag(page, v.x + v.w / 2, v.y + v.h / 2, v.x + v.w / 2 + 20, v.y + v.h / 2 + 12);
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('800%', { timeout: 10_000 });
});

test('panzoom box: a shift-click reaches the embedded view, a shift-drag from it does not', async ({ page }) => {
    await open(page);
    const content = page.locator('.mustry-pz-content');
    const proof = content.getByText('Click me (interactivity proof)');
    await proof.click({ modifiers: ['Shift'] });
    await expect(content.getByText('Clicked 1x')).toBeVisible();
    const b = (await proof.boundingBox())!;
    const before = await transform(page);
    await drag(page, b.x + b.width / 2, b.y + b.height / 2, b.x + b.width / 2 + 120, b.y + b.height / 2 + 60);
    await expect.poll(async () => (await transform(page)).s).toBeGreaterThan(before.s * 1.5);
    // the counter goes through a gateway script, so give a leaked click time to land
    const leaked = await content.getByText('Clicked 2x').waitFor({ timeout: 3_000 })
        .then(() => true, () => false);
    expect(leaked, 'a box zoom must not click the embedded view').toBe(false);
});

test('panzoom box: a plain drag pans, and with config.zoom.box off so does a shift + drag', async ({ page }) => {
    await open(page);
    // zoomed in first: at fit the content is centered and a pan springs back
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    const v = await viewport(page);
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2;

    let before = await settled(page);
    await drag(page, cx, cy, cx - 120, cy - 60, { shift: false });
    let after = await settled(page);
    expect(after.s).toBeCloseTo(before.s, 6);
    expect(after.tx).not.toBeCloseTo(before.tx, 0);

    await page.getByRole('button', { name: 'Toggle box zoom' }).click();
    await expect(page.getByText('box zoom off |', { exact: false })).toBeVisible();
    before = await settled(page);
    await drag(page, cx, cy, cx + 120, cy + 60);
    await expect(page.locator('.mustry-pz-box')).toHaveCount(0);
    after = await settled(page);
    expect(after.s).toBeCloseTo(before.s, 6);
    expect(after.tx).not.toBeCloseTo(before.tx, 0);
});

test('panzoom box: locked turns box zoom off', async ({ page }) => {
    await open(page, '/panzoom-locked');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    const before = await settled(page);
    const v = await viewport(page);
    await page.keyboard.down('Shift');
    await page.mouse.move(v.x + v.w / 2 - 150, v.y + v.h / 2 - 75);
    await page.mouse.down();
    await page.mouse.move(v.x + v.w / 2 + 150, v.y + v.h / 2 + 75, { steps: 8 });
    await expect(page.locator('.mustry-pz-box')).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.waitForTimeout(600);
    expect(await transform(page)).toEqual(before);
});
