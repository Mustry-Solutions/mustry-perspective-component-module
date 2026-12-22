import { Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

test('panzoom: embeds the synoptic and shows the zoom badge', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText(/%$/);
    // scoped to the content: the minimap preview holds a second copy of the text
    const content = page.locator('.mustry-pz-content');
    await expect(content.getByText('PLANT FLOOR — SYNOPTIC DEMO', { exact: false })).toBeVisible();
});

test('panzoom: embedded view stays interactive', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    // The button lives INSIDE the embedded (scaled) view; the counter label
    // proves events reach the child session content through the transform.
    const content = page.locator('.mustry-pz-content');
    await content.getByText('Click me (interactivity proof)').click();
    await expect(content.getByText('Clicked 1x')).toBeVisible();
});

test('panzoom: scripted fly-to lands on the POI zoom', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    // The fly-to animation eases in log space and settles at 150%.
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
});

test('panzoom: minimap previews the embedded view', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    // an inert clone of the embedded view, scaled behind the view rectangle
    const snapshot = page.locator('.mustry-pz-minimap .mustry-pz-mini-snapshot');
    await expect(snapshot).toContainText('SYNOPTIC DEMO', { timeout: 5_000 });
    await expect(snapshot).toHaveAttribute('inert', '');
});

test('panzoom: dragging the minimap view rectangle keeps the grab point', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    const rect = page.locator('.mustry-pz-mini-view');
    const before = (await rect.boundingBox())!;
    // press near the rectangle's top-left corner (off-center), drag 20px left
    const x = before.x + 4, y = before.y + 4;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 10, y, { steps: 3 });
    await page.mouse.move(x - 20, y, { steps: 3 });
    await page.mouse.up();
    const after = (await rect.boundingBox())!;
    // the rectangle follows the pointer from where it was grabbed: no jump to center it
    expect(Math.abs(after.x - (before.x - 20))).toBeLessThan(2);
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
});

test('panzoom: clicking a minimap POI dot flies there', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    const dot = page.locator('.mustry-pz-mini-poi[title="Tank 101"]');
    await expect(dot).toHaveAttribute('aria-label', 'Tank 101');
    await dot.click();
    // Tank 101's POI zoom is 1.2
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('120%', { timeout: 10_000 });
});

test('panzoom: double-clicking zoom out zooms out twice', async ({ page }) => {
    await openRoute(page, '/panzoom', '.mustry-panzoom');
    const badge = page.locator('.mustry-pz-zoom-badge');
    await page.getByRole('button', { name: 'Fly to Pump 3' }).click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
    // Two steps out at the default 1.25 step: 150% / 1.5625 = 96%. Before the
    // fix the dblclick bubbled to the viewport and zoomed back in to 150%.
    await page.getByRole('button', { name: 'Zoom out' }).dblclick();
    await expect(badge).toHaveText('96%', { timeout: 10_000 });
});

// --- sync group (/panzoom-sync): two views bind state.zoom/center to one
// session property. The view's counters split each view's state changes by
// origin: "writes" come from the component, "in" from the binding.

type Counts = { aWrites: number; bWrites: number };

async function counts(page: Page): Promise<Counts> {
    const n = async (side: string): Promise<number> => {
        const text = await page.getByText(new RegExp(`^${side} writes=`)).textContent();
        return Number(/writes=(\d+)/.exec(text ?? '')![1]);
    };
    return { aWrites: await n('A'), bWrites: await n('B') };
}

/** Both viewports show the same transform, and it has stopped moving. */
async function expectSynced(page: Page): Promise<string> {
    const transforms = () => page.$$eval('.mustry-pz-content', (els) =>
        els.map((e) => (e as HTMLElement).style.transform));
    let settled = '';
    await expect.poll(async () => {
        const first = await transforms();
        await page.waitForTimeout(300);
        const second = await transforms();
        const ok = first[0] === first[1] && second[0] === second[1] && first[0] === second[0];
        settled = ok ? second[0] : '';
        return ok;
    }, { timeout: 10_000 }).toBe(true);
    return settled;
}

/** Nothing keeps writing once both views have settled: no feedback loop. */
async function expectQuiet(page: Page): Promise<Counts> {
    const before = await counts(page);
    await page.waitForTimeout(2_000);
    expect(await counts(page)).toEqual(before);
    return before;
}

async function openSync(page: Page): Promise<Counts> {
    await openRoute(page, '/panzoom-sync', '.mustry-panzoom');
    await expect(page.locator('.mustry-panzoom')).toHaveCount(2);
    await expectSynced(page);
    await page.getByRole('button', { name: 'Reset counters' }).click();
    await expect(page.getByText(/^A writes=0 in=0/)).toBeVisible();
    await expect(page.getByText(/^B writes=0 in=0/)).toBeVisible();
    return counts(page);
}

test('panzoom sync: the follower mirrors every navigation and never writes back', async ({ page }) => {
    let c = await openSync(page);
    const a = page.locator('.mustry-panzoom').nth(0);
    const b = page.locator('.mustry-panzoom').nth(1);
    const home = await expectSynced(page);

    // controls on A: B follows, B writes nothing
    await a.getByRole('button', { name: 'Zoom in' }).click();
    expect(await expectSynced(page)).not.toBe(home);
    let next = await expectQuiet(page);
    expect(next.aWrites).toBeGreaterThan(c.aWrites);
    expect(next.bWrites).toBe(c.bWrites);
    c = next;

    // wheel on B: A follows, A writes nothing
    const bb = (await b.locator('.mustry-pz-viewport').boundingBox())!;
    await page.mouse.move(bb.x + 200, bb.y + 150);
    for (let i = 0; i < 3; i++) {
        await page.mouse.wheel(0, -100);
    }
    await expectSynced(page);
    next = await expectQuiet(page);
    expect(next.bWrites).toBeGreaterThan(c.bWrites);
    expect(next.aWrites).toBe(c.aWrites);
    c = next;

    // a flick on B glides out with inertia; A follows the resting position
    const before = await expectSynced(page);
    await page.mouse.move(bb.x + 260, bb.y + 200);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
        await page.mouse.move(bb.x + 260 + i * 25, bb.y + 200 + i * 10);
    }
    await page.mouse.up();
    expect(await expectSynced(page)).not.toBe(before);
    next = await expectQuiet(page);
    expect(next.aWrites).toBe(c.aWrites);
    c = next;

    // a POI fly-to on A animates both; B writes nothing
    await a.locator('select.mustry-pz-poi-select').selectOption('Warehouse');
    await expect(a.locator('.mustry-pz-zoom-badge')).toHaveText('100%');
    await expect(b.locator('.mustry-pz-zoom-badge')).toHaveText('100%');
    await expectSynced(page);
    next = await expectQuiet(page);
    expect(next.bWrites).toBe(c.bWrites);
    c = next;

    // a script writing the shared property flies both; neither writes back
    await page.getByRole('button', { name: 'Shared: fly to Pump 3' }).click();
    await expect(a.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await expect(b.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await expectSynced(page);
    expect(await expectQuiet(page)).toEqual(c);
});

test('panzoom sync: a view can go back to a position it wrote before', async ({ page }) => {
    await openSync(page);
    const a = page.locator('.mustry-panzoom').nth(0);
    const b = page.locator('.mustry-panzoom').nth(1);
    await a.getByRole('button', { name: 'Zoom in' }).click();
    const first = await expectSynced(page);
    await b.getByRole('button', { name: 'Zoom in' }).click();
    expect(await expectSynced(page)).not.toBe(first);
    // A zooms back out to the zoom it wrote first. That write used to be
    // swallowed as a duplicate, leaving A on its own while B and the shared
    // property stayed zoomed in.
    await a.getByRole('button', { name: 'Zoom out' }).click();
    expect(await expectSynced(page)).toBe(first);
    await expectQuiet(page);
});

// --- per-user restore (/panzoom-restore): the project script pzViewport saves
// each browser change to a memory tag per user and restores it on startup.

test('panzoom restore: a new session opens where the user left it', async ({ browser }) => {
    // two sessions need two contexts, so the page fixture's error check is
    // repeated here
    const errors: string[] = [];
    const open = async () => {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
        });
        await openRoute(page, '/panzoom-restore', '.mustry-panzoom');
        return { ctx, page };
    };
    const transform = (page: Page) => page.locator('.mustry-pz-content').evaluate((e) =>
        (e as HTMLElement).style.transform);
    const first = await open();
    const badge = first.page.locator('.mustry-pz-zoom-badge');
    // start clean (a failed earlier run may have left a saved view)
    await first.page.getByRole('button', { name: 'Forget my view' }).click();
    await expect(first.page.getByText(/forgets=1$/)).toBeVisible();
    await first.page.locator('select.mustry-pz-poi-select').selectOption('Pump 3');
    await expect(badge).toHaveText('150%');
    await expect(first.page.getByText(/^saves=1 /)).toBeVisible();
    const left = await transform(first.page);
    await first.ctx.close();

    const second = await open();
    await expect(second.page.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await expect.poll(() => transform(second.page)).toBe(left);
    // forgetting clears the gateway-wide store: the next session opens at home
    await second.page.getByRole('button', { name: 'Forget my view' }).click();
    await expect(second.page.getByText(/forgets=1$/)).toBeVisible();
    await second.ctx.close();
    const third = await open();
    await expect(third.page.locator('.mustry-pz-zoom-badge')).not.toHaveText('150%');
    await expect.poll(() => transform(third.page)).not.toBe(left);
    await third.ctx.close();
    expect(errors, 'the sessions must not log errors').toEqual([]);
});
