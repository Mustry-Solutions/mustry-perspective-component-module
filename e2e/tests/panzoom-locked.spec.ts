import { Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

// config.locked (wall display): /panzoom-locked embeds the same synoptic as
// /panzoom with the lock on. No user gesture may move the viewport; scripts,
// clicks inside the embedded view and POI edge indicators keep working.

const ROUTE = '/panzoom-locked';

/** The content transform IS the viewport: unchanged transform = nothing moved. */
async function transform(page: Page): Promise<string> {
    return page.locator('.mustry-pz-content').evaluate((el) => (el as HTMLElement).style.transform);
}

/** Press on the element, move 15px (past the 5px pan threshold) and release
 *  on the same element. Unlocked, that is a pan and its click never reaches
 *  the element. */
async function pressMoveRelease(page: Page, selector: ReturnType<Page['locator']>): Promise<void> {
    const box = (await selector.boundingBox())!;
    const x = box.x + box.width / 2 - 8, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y, { steps: 2 });
    await page.mouse.move(x + 15, y, { steps: 2 });
    await page.mouse.up();
}

test('panzoom locked: drag, wheel and double-click do not move the viewport', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    const badge = page.locator('.mustry-pz-zoom-badge');
    // zoomed in first: at fit the content is centered and a drag could not move it anyway
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
    await page.waitForTimeout(500);   // let the flight's write echo back
    const before = await transform(page);
    const zoom = await badge.textContent();
    const vp = (await page.locator('.mustry-pz-viewport').boundingBox())!;
    const cx = vp.x + vp.width / 2, cy = vp.y + vp.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 100, cy + 60, { steps: 6 });
    await page.mouse.move(cx + 200, cy + 120, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel(0, -400);
    await page.mouse.dblclick(cx - 50, cy - 50);
    // give a debounced write or an animation the time it would need to show up
    await page.waitForTimeout(800);
    expect(await transform(page)).toBe(before);
    await expect(badge).toHaveText(zoom!);
    await expect(page.locator('.mustry-pz-viewport')).toHaveCSS('cursor', 'default');
});

test('panzoom locked: the controls are hidden', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText(/%$/);
    await expect(page.locator('.mustry-pz-controls')).toHaveCount(0);
});

test('panzoom locked: scripts still fly the viewport', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    const badge = page.locator('.mustry-pz-zoom-badge');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
    await page.getByRole('button', { name: 'Fly home (fit)' }).click();
    await expect(badge).not.toHaveText('150%', { timeout: 10_000 });
});

test('panzoom locked: clicks inside the embedded view reach it, even with a small drag', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    const content = page.locator('.mustry-pz-content');
    const proof = content.getByText('Click me (interactivity proof)');
    await proof.click();
    await expect(content.getByText('Clicked 1x')).toBeVisible();
    // past the pan threshold: unlocked, this would be a pan and the click would be lost
    await pressMoveRelease(page, proof);
    await expect(content.getByText('Clicked 2x')).toBeVisible();
    // control: the same press-move-release with the lock off pans, and its click
    // does not reach the embedded view. In Chrome the pan's pointer capture
    // already sends that click to the viewport; the swallower behind it is
    // covered in jest (panZoomGestureController.test.ts).
    await page.getByRole('button', { name: 'Toggle lock' }).click();
    await expect(page.getByText('unlocked |', { exact: false })).toBeVisible();
    const before = await transform(page);
    await pressMoveRelease(page, proof);
    await expect.poll(() => transform(page)).not.toBe(before);
    // the counter goes through a gateway script, so give a leaked click time to land
    const leaked = await content.getByText('Clicked 3x').waitFor({ timeout: 3_000 })
        .then(() => true, () => false);
    expect(leaked, 'an unlocked pan must not click the embedded view').toBe(false);
    await expect(content.getByText('Clicked 2x')).toBeVisible();
});

test('panzoom locked: an edge indicator still flies to its POI', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    const badge = page.locator('.mustry-pz-zoom-badge');
    await page.getByRole('button', { name: 'Fly to Tank 101' }).click();
    await expect(badge).toHaveText('120%', { timeout: 10_000 });
    // Pump 3 (flagged) is now off screen: its edge indicator is the way there
    await page.locator('.mustry-pz-indicator[title="Pump 3"]').click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
});

test('panzoom locked: dragging the minimap does not move the viewport', async ({ page }) => {
    await openRoute(page, ROUTE, '.mustry-panzoom');
    const badge = page.locator('.mustry-pz-zoom-badge');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
    const rect = page.locator('.mustry-pz-mini-view');
    const before = (await rect.boundingBox())!;
    const t0 = await transform(page);
    const x = before.x + before.width / 2, y = before.y + before.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 20, y - 10, { steps: 4 });
    await page.mouse.up();
    // a press beside the view rectangle would jump there when unlocked
    const mini = (await page.locator('.mustry-pz-minimap').boundingBox())!;
    await page.mouse.click(mini.x + 6, mini.y + 6);
    await page.waitForTimeout(500);
    expect(await transform(page)).toBe(t0);
    const after = (await rect.boundingBox())!;
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
});
