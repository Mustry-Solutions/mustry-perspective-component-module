import { Locator, Page } from '@playwright/test';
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

/** Nothing keeps writing once both views have settled: no feedback loop.
 *  Only a loop that changes the value shows here. Perspective does not count
 *  a write of the value a property already holds, so a follower re-sending
 *  exactly what it received would not show in these counters. */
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
    const bContent = b.locator('.mustry-pz-content');
    await page.mouse.move(bb.x + 260, bb.y + 200);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
        await page.mouse.move(bb.x + 260 + i * 25, bb.y + 200 + i * 10);
    }
    const atRelease = await bContent.evaluate((e) => (e as HTMLElement).style.transform);
    await page.mouse.up();
    // the glide carried B on past where the pointer let go
    expect(await expectSynced(page)).not.toBe(atRelease);
    next = await expectQuiet(page);
    expect(next.bWrites).toBeGreaterThan(c.bWrites);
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

    // a script writing only the shared zoom (0 = home) flies both home
    await page.getByRole('button', { name: 'Shared: home' }).click();
    expect(await expectSynced(page)).toBe(home);
    expect(await expectQuiet(page)).toEqual(c);

    // state.target on A (not bound): A flies and writes, B follows. Twice, with
    // a trip home between: the second only flies if A cleared the target.
    for (let round = 0; round < 2; round++) {
        await page.getByRole('button', { name: 'A: target Mixer 1' }).click();
        await expect(a.locator('.mustry-pz-zoom-badge')).toHaveText('120%');
        await expect(b.locator('.mustry-pz-zoom-badge')).toHaveText('120%');
        await expectSynced(page);
        next = await expectQuiet(page);
        expect(next.aWrites).toBeGreaterThan(c.aWrites);
        expect(next.bWrites).toBe(c.bWrites);
        c = next;
        await page.getByRole('button', { name: 'Shared: home' }).click();
        expect(await expectSynced(page)).toBe(home);
    }
});

test('panzoom sync: both views writing in quick turns stay error-free', async ({ page }) => {
    // B and A zoom in turns, a few milliseconds apart, so each write lands
    // while the binding is still pushing the other view's write in. The page
    // fixture fails the test on any client error.
    await openSync(page);
    for (const gap of [0, 10, 25, 50, 100]) {
        await page.evaluate((gap) => new Promise<void>((resolve) => {
            const zoom = (i: number, label: string): void => (document.querySelectorAll('.mustry-panzoom')[i]
                .querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement).click();
            zoom(1, 'Zoom in');
            setTimeout(() => {
                zoom(0, 'Zoom in');
                setTimeout(() => {
                    zoom(1, 'Zoom out');
                    setTimeout(() => {
                        zoom(0, 'Zoom out');
                        resolve();
                    }, gap);
                }, gap);
            }, gap);
        }), gap);
        await page.waitForTimeout(800);
    }
    // Writes from both views that leave in the same sync message can end with
    // each view on its own value and nothing left to correct it (main does the
    // same; documented under Sync groups). The next write from one view joins
    // them again.
    await page.locator('.mustry-panzoom').nth(0).getByRole('button', { name: 'Zoom in' }).click();
    await expectSynced(page);
    await expectQuiet(page);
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

// --- sync group across sessions (/panzoom-tag-sync): one view per session,
// state.zoom, state.center.x and state.center.y bound to memory tags.

test('panzoom sync across sessions: a tag-backed group follows each other, and a late session joins it', async ({ browser }) => {
    const errors: string[] = [];
    const open = async () => {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
        });
        await openRoute(page, '/panzoom-tag-sync', '.mustry-panzoom');
        return { ctx, page };
    };
    const transform = (page: Page) => page.locator('.mustry-pz-content').evaluate((e) =>
        (e as HTMLElement).style.transform);
    const writes = async (page: Page): Promise<number> =>
        Number(/writes=(\d+)/.exec((await page.getByText(/^writes=/).textContent()) ?? '')![1]);
    const one = await open();
    const two = await open();
    // the tags are gateway-wide: start both from home
    await one.page.getByRole('button', { name: 'Tags: home' }).click();
    const synced = async (): Promise<string> => {
        let t = '';
        await expect.poll(async () => {
            const [x, y] = [await transform(one.page), await transform(two.page)];
            await one.page.waitForTimeout(300);
            const ok = x === y && x === await transform(one.page) && y === await transform(two.page);
            t = ok ? x : '';
            return ok;
        }, { timeout: 10_000 }).toBe(true);
        return t;
    };
    const home = await synced();
    const before = await writes(two.page);

    // session one zooms in three times, 40 ms apart: session two follows, and
    // writes nothing
    await one.page.evaluate(() => new Promise<void>((resolve) => {
        const plus = document.querySelector('button[aria-label="Zoom in"]') as HTMLButtonElement;
        let n = 0;
        const id = setInterval(() => {
            plus.click();
            if (++n === 3) {
                clearInterval(id);
                resolve();
            }
        }, 40);
    }));
    expect(await synced()).not.toBe(home);
    expect(await writes(two.page)).toBe(before);

    // a script writing the tags flies both
    await two.page.getByRole('button', { name: 'Tags: fly to Pump 3' }).click();
    await expect(one.page.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await expect(two.page.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    const flown = await synced();

    // a session that opens later joins at the group's position, and its
    // startup does not send the running group home
    const three = await open();
    await expect(three.page.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await expect.poll(() => transform(three.page), { timeout: 10_000 }).toBe(flown);
    await one.page.waitForTimeout(1000);
    expect(await synced()).toBe(flown);
    await expect(one.page.locator('.mustry-pz-zoom-badge')).toHaveText('150%');
    await three.ctx.close();

    await one.page.getByRole('button', { name: 'Tags: home' }).click();
    expect(await synced()).toBe(home);
    await one.ctx.close();
    await two.ctx.close();
    expect(errors, 'the sessions must not log errors').toEqual([]);
});

// --- per-user restore (/panzoom-restore): the project script pzViewport saves
// each browser change to a memory tag per user and restores it on startup.

// The verify project has no login, so this covers the anonymous user only;
// pzViewport keys the store by user name, which this test cannot vary.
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

// --- alarm marks (/panzoom-alarms): each POI binds flagged/priority to
// view.custom.alarms; the buttons flip it like an alarm would. Colours are the
// default --pz-prio-* palette in panzoom.scss.

const CRITICAL = 'rgb(255, 77, 79)';
const MEDIUM = 'rgb(242, 201, 76)';
const LOW = 'rgb(90, 176, 240)';
const HIGH = 'rgb(255, 138, 61)';

const background = (el: Locator) =>
    el.evaluate((e) => getComputedStyle(e).backgroundColor);
const borderColor = (el: Locator) =>
    el.evaluate((e) => getComputedStyle(e).borderTopStyle + ' ' + getComputedStyle(e).borderTopColor)
        .then((v) => v.replace(/^solid /, ''));   // a ring that lost its border reads 'none …'

test('panzoom alarms: off-screen POIs in one direction share an indicator led by the highest priority', async ({ page }) => {
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    const indicators = page.locator('.mustry-pz-indicator');
    // Pump 3/4/5 share one, Silo 2 and Valve 9 have their own; Warehouse is not flagged
    await expect(indicators).toHaveCount(3);
    const group = page.getByRole('button', { name: '3 flagged, most urgent Pump 4, priority Critical' });
    await expect(group).toBeVisible();
    await expect(group.locator('.mustry-pz-indicator__count')).toHaveText('3');
    expect(await background(group)).toBe(CRITICAL);
    // the on-screen flagged POIs (Tank 101, then Valve 8) pulse in their own priority colour
    const pulse = page.locator('.mustry-pz-pulse');
    await expect(pulse).toHaveCount(2);
    expect(await borderColor(pulse.nth(0))).toBe(MEDIUM);
});

test('panzoom alarms: clicking a grouped indicator flies to the most urgent POI', async ({ page }) => {
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    await page.getByRole('button', { name: /^3 flagged, most urgent Pump 4/ }).click();
    // Pump 4's POI zoom is 1.5; once there it pulses in the middle of the viewport
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText('150%', { timeout: 10_000 });
    const vp = (await page.locator('.mustry-pz-viewport').boundingBox())!;
    const centred = async (): Promise<Locator[]> => {
        const out: Locator[] = [];
        for (const ring of await page.locator('.mustry-pz-pulse').all()) {
            const b = (await ring.boundingBox())!;
            if (Math.abs(b.x + b.width / 2 - (vp.x + vp.width / 2)) < 3
                && Math.abs(b.y + b.height / 2 - (vp.y + vp.height / 2)) < 3) {
                out.push(ring);
            }
        }
        return out;
    };
    await expect.poll(async () => (await centred()).length).toBe(1);
    expect(await borderColor((await centred())[0])).toBe(CRITICAL);
});

test('panzoom alarms: a priority change recolours the indicator live', async ({ page }) => {
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    const low = page.getByRole('button', { name: 'Silo 2, priority Low' });
    await expect(low).toBeVisible();
    expect(await background(low)).toBe(LOW);
    await page.getByRole('button', { name: 'Silo 2: Critical' }).click();
    const critical = page.getByRole('button', { name: 'Silo 2, priority Critical' });
    await expect(critical).toBeVisible();
    expect(await background(critical)).toBe(CRITICAL);
    // the minimap dot follows the same rule
    const dot = page.locator('.mustry-pz-mini-poi[title="Silo 2"]');
    expect(await dot.evaluate((e) => getComputedStyle(e, '::after').backgroundColor)).toBe(CRITICAL);
});

test('panzoom alarms: an unflagged POI shows nothing, and clearing an alarm regroups', async ({ page }) => {
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    // Warehouse has priority Critical but is not flagged: no indicator, a plain minimap dot
    await expect(page.locator('.mustry-pz-indicator', { hasText: 'Warehouse' })).toHaveCount(0);
    await expect(page.locator('.mustry-pz-mini-poi[title="Warehouse"]')).not.toHaveClass(/--flagged/);
    // Pump 4 clears: the group falls back to High Pump 3, two left
    await page.getByRole('button', { name: 'Toggle Pump 4 alarm' }).click();
    const group = page.getByRole('button', { name: '2 flagged, most urgent Pump 3, priority High' });
    await expect(group).toBeVisible();
    expect(await background(group)).toBe(HIGH);
    await expect(page.locator('.mustry-pz-indicator')).toHaveCount(3);
});

test('panzoom alarms: an invalid color never hides an alarm', async ({ page }) => {
    const probed: string[] = [];
    page.on('request', (r) => {
        if (r.url().includes('pz-poi-probe')) probed.push(r.url());
    });
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    // Valve 8: Critical, color 'redd', on screen; its ring keeps the Critical colour
    await expect(page.locator('.mustry-pz-pulse')).toHaveCount(2);
    expect(await borderColor(page.locator('.mustry-pz-pulse').nth(1))).toBe(CRITICAL);
    expect(await page.locator('.mustry-pz-mini-poi[title="Valve 8"]')
        .evaluate((e) => getComputedStyle(e, '::after').backgroundColor)).toBe(CRITICAL);
    // Valve 9: High, color 'url(…)', off screen; a High chip, and nothing fetched
    const chip = page.getByRole('button', { name: 'Valve 9, priority High' });
    await expect(chip).toBeVisible();
    expect(await background(chip)).toBe(HIGH);
    expect(await chip.evaluate((e) => getComputedStyle(e).backgroundImage)).toBe('none');
    expect(await chip.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(17, 24, 39)');
    await page.waitForTimeout(500);
    expect(probed).toEqual([]);
});

test('panzoom alarms: a colour that would not show is ignored, whatever form it takes', async ({ page }) => {
    const probed: string[] = [];
    page.on('request', (r) => {
        if (r.url().includes('pz-poi-probe')) probed.push(r.url());
    });
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    const ring = page.locator('.mustry-pz-pulse').nth(1);            // Valve 8, Critical
    const dot = page.locator('.mustry-pz-mini-poi[title="Valve 8"]');
    const chip = page.getByRole('button', { name: 'Valve 9, priority High' });
    const field = page.locator('input[placeholder="Valve 8/9 color"]');
    const NAVY = 'rgb(30, 58, 138)';
    const setColor = async (value: string) => {
        await field.fill(value);
        await field.press('Enter');
        await expect(page.getByText(`Valve 8/9 color: ${value}`, { exact: true })).toBeVisible();
    };
    const dotColor = () => dot.evaluate((e) => getComputedStyle(e, '::after').backgroundColor);
    // a theme variable that holds currentColor, as a project stylesheet could define it
    await page.evaluate(() => document.documentElement.style.setProperty('--pz-test-cc', 'currentColor'));
    // project rules that reach the probe: a span colour of its own (currentColor
    // would read the same on both surroundings) and a background that beats inline
    await page.addStyleTag({ content: 'span { color: #333; } span { background-color: #fff !important; }' });
    for (const value of [
        'transparent', '#f000', '#ff000000', 'rgba(255,0,0,0)', 'rgb(255 0 0 / 0%)',
        'color-mix(in srgb, red 0%, transparent)', 'rgba(255,0,0,0.02)',
        'var(--nope, redd)', 'var(--nope, 5px)', 'var(--nope)', 'var(--borderRadius)', 'currentColor',
        'var(--nope,) url(/pz-poi-probe.png)', 'var(--nope, url(/pz-poi-probe.png))',
        'inherit', 'var(--nope, inherit)', 'var(--pz-test-cc)'
    ]) {
        // a usable colour first, so every check below runs against the new value
        await setColor('#1e3a8a');
        await expect.poll(() => borderColor(ring)).toBe(NAVY);
        await expect.poll(() => background(chip)).toBe(NAVY);
        expect(await chip.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)');
        await setColor(value);
        await expect.poll(() => borderColor(ring)).not.toBe(NAVY);
        await expect.poll(() => background(chip)).not.toBe(NAVY);
        expect.soft(await borderColor(ring), `ring with ${value}`).toBe(CRITICAL);
        expect.soft(await dotColor(), `dot with ${value}`).toBe(CRITICAL);
        expect.soft(await background(chip), `chip with ${value}`).toBe(HIGH);
        expect.soft(await chip.evaluate((e) => getComputedStyle(e).color), `chip text with ${value}`)
            .toBe('rgb(17, 24, 39)');
        expect.soft(await chip.evaluate((e) => getComputedStyle(e).backgroundImage), `chip image with ${value}`)
            .toBe('none');
    }
    // a theme variable that holds a colour still works
    await setColor('var(--pz-prio-low)');
    await expect.poll(() => background(chip)).toBe(LOW);
    await page.waitForTimeout(500);
    expect(probed).toEqual([]);
});

test('panzoom alarms: a colour from a variable follows a theme change without a redraw', async ({ page }) => {
    await openRoute(page, '/panzoom-alarms', '.mustry-panzoom');
    const ring = page.locator('.mustry-pz-pulse').nth(1);            // Valve 8
    const field = page.locator('input[placeholder="Valve 8/9 color"]');
    const setVar = (v: string) => page.evaluate((x) => document.documentElement.style.setProperty('--pz-test-t', x), v);
    await setVar('#1e3a8a');
    await field.fill('var(--pz-test-t)');
    await field.press('Enter');
    await expect.poll(() => borderColor(ring)).toBe('rgb(30, 58, 138)');
    // only the variable changes, as a theme switch does; nothing writes to the component
    await setVar('#e5e7eb');
    expect(await borderColor(ring)).toBe('rgb(229, 231, 235)');
});

// --- declutter by zoom level (/panzoom-levels): config.zoomLevels [0.5, 1, 2]
// passes zoomLevel 0-3 into the embedded view, whose layers bind meta.visible
// to it. A change script on the param counts the values the view receives.

const levels = (page: Page) => page.locator('.psc-pz-levels');

/** The zoomLevel and the param change count the embedded view shows. */
async function embedded(scope: Locator): Promise<{ level: number; changes: number }> {
    const content = scope.locator('.mustry-pz-content');
    const level = await content.getByText(/^zoomLevel = /).textContent();
    const changes = await content.getByText(/^param changes = /).textContent();
    return {
        level: Number(/= (-?\d+)/.exec(level ?? '')![1]),
        changes: Number(/= (\d+)/.exec(changes ?? '')![1])
    };
}

/** Which of the three detail layers the embedded view shows. */
async function layersShown(scope: Locator): Promise<boolean[]> {
    const content = scope.locator('.mustry-pz-content');
    return Promise.all(['Area: Filling', 'FT-101', 'V-12 valve'].map((t) =>
        content.getByText(t).isVisible()));
}

async function expectLevel(page: Page, level: number): Promise<void> {
    const pz = levels(page);
    await expect.poll(async () => (await embedded(pz)).level, { timeout: 10_000 }).toBe(level);
    await expect.poll(() => layersShown(pz)).toEqual([level >= 1, level >= 2, level >= 3]);
    await expect(page.getByText(`output.zoomLevel = ${level}`, { exact: true })).toBeVisible();
}

test('panzoom levels: zooming in across each threshold shows the next layer', async ({ page }) => {
    await openRoute(page, '/panzoom-levels', '.psc-pz-levels');
    const pz = levels(page);
    const badge = pz.locator('.mustry-pz-zoom-badge');
    await expect(badge).toHaveText('45%');
    await expectLevel(page, 0);
    // the flagged POI is the component's own mark, so it shows at the lowest level
    await expect(pz.locator('.mustry-pz-pulse')).toHaveCount(1);
    // the default 1.25 step from 45%: 56% 70% 88% 110% 137% 172% 215%
    const zoomIn = pz.getByRole('button', { name: 'Zoom in' });
    const expected: Array<[string, number]> = [
        ['56%', 1], ['70%', 1], ['88%', 1], ['110%', 2], ['137%', 2], ['172%', 2], ['215%', 3]
    ];
    for (const [pct, level] of expected) {
        await zoomIn.click();
        await expect(badge).toHaveText(pct);
        await expectLevel(page, level);
    }
});

test('panzoom levels: wheel ticks within one level leave the embedded view alone', async ({ page }) => {
    await openRoute(page, '/panzoom-levels', '.psc-pz-levels');
    const pz = levels(page);
    const badge = pz.locator('.mustry-pz-zoom-badge');
    await page.getByRole('button', { name: 'Fly to 150%' }).click();
    await expect(badge).toHaveText('150%', { timeout: 10_000 });
    await expectLevel(page, 2);
    await page.waitForTimeout(1_000);   // let the counter settle on the gateway
    const before = (await embedded(pz)).changes;
    const vp = (await pz.locator('.mustry-pz-viewport').boundingBox())!;
    await page.mouse.move(vp.x + vp.width / 2, vp.y + vp.height / 2);
    // five ticks between 100% and 200%: level 2 all the way
    for (const [dy, pct] of [[-100, '188%'], [100, '150%'], [100, '120%'], [-100, '150%'], [-100, '188%']] as const) {
        await page.mouse.wheel(0, dy);
        await expect(badge).toHaveText(pct);
    }
    await page.waitForTimeout(1_500);
    expect(await embedded(pz)).toEqual({ level: 2, changes: before });
    // the next tick crosses 200%: exactly one change
    await page.mouse.wheel(0, -100);
    await expect(badge).toHaveText('234%');
    await expectLevel(page, 3);
    await page.waitForTimeout(1_500);
    expect((await embedded(pz)).changes).toBe(before + 1);
});

/** Every value the embedded view received, and every output.zoomLevel the
 *  gateway saw, in order (logged by change scripts in the verify views). */
async function seenLog(scope: Locator): Promise<string[]> {
    const text = await scope.locator('.mustry-pz-content').getByText(/^seen =/).textContent();
    return /^seen =\s*(.*)$/.exec(text ?? '')![1].split(',').filter((v) => v !== '');
}

async function outLog(page: Page): Promise<string[]> {
    const text = await page.getByText(/^output log =/).textContent();
    return /^output log =\s*(.*)$/.exec(text ?? '')![1].split(',').filter((v) => v !== '');
}

test('panzoom levels: scripted flights cross each threshold once, in order', async ({ page }) => {
    await openRoute(page, '/panzoom-levels', '.psc-pz-levels');
    const pz = levels(page);
    const badge = pz.locator('.mustry-pz-zoom-badge');
    await expectLevel(page, 0);
    await page.waitForTimeout(1_500);   // let the logs settle on the gateway
    const seen0 = (await seenLog(pz)).length;
    const out0 = (await outLog(page)).length;
    const since = async () => ({
        seen: (await seenLog(pz)).slice(seen0),
        out: (await outLog(page)).slice(out0)
    });
    // each flight is a script writing state.zoom: the view animates there
    const flights: Array<[string, string, number, string[]]> = [
        ['Fly to 150%', '150%', 2, ['1', '2']],
        ['Fly to 300%', '300%', 3, ['1', '2', '3']],
        ['Fly to 30%', '30%', 0, ['1', '2', '3', '2', '1', '0']]
    ];
    for (const [button, pct, level, expected] of flights) {
        await page.getByRole('button', { name: button }).click();
        await expect(badge).toHaveText(pct, { timeout: 10_000 });
        await expectLevel(page, level);
        await expect.poll(since, { timeout: 5_000 }).toEqual({ seen: expected, out: expected });
    }
    // and nothing trails in after the last landing
    await page.waitForTimeout(1_500);
    expect(await since()).toEqual({ seen: flights[2][3], out: flights[2][3] });
    // the flagged POI is drawn by the component: it shows at step 0 too
    await expect(pz.locator('.mustry-pz-pulse')).toHaveCount(1);
});

test('panzoom levels: at startup with fit and an auto size, only the final step goes out', async ({ page }) => {
    await openRoute(page, '/panzoom-levels-fit', '.psc-pz-fit');
    const pz = page.locator('.psc-pz-fit');
    await expect(pz.locator('.mustry-pz-content').getByText('zoomLevel = 0', { exact: true }))
        .toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(2_000);
    // fit is about 32%: step 0 is the only value the embedded view may receive
    expect(await seenLog(pz)).toEqual(['0']);
    // output.zoomLevel is 0 by default: written at most once, and only as 0
    const out = await outLog(page);
    expect(out.length).toBeLessThanOrEqual(1);
    expect(out.every((v) => v === '0')).toBe(true);
    await expect(page.getByText('output.zoomLevel = 0', { exact: true })).toBeVisible();
});

test('panzoom levels: a swapped-in view starts without a step and gets only its own', async ({ page }) => {
    await openRoute(page, '/panzoom-levels-fit', '.psc-pz-fit');
    const pz = page.locator('.psc-pz-fit');
    const content = pz.locator('.mustry-pz-content');
    await expect(content.getByText('zoomLevel = 0', { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Swap to the wide view' }).click();
    await expect(content.getByText('WIDE VIEW', { exact: false })).toBeVisible({ timeout: 10_000 });
    // the wide view fits at about 40%: step 1 with zoomLevels [0.35, 1]
    await expect(content.getByText('zoomLevel = 1', { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(2_000);
    // created with its own default, not the old view's step 0, and then only 1
    await expect(content.getByText('started with = -1', { exact: true })).toBeVisible();
    expect(await seenLog(pz)).toEqual(['1']);
    expect(await outLog(page)).toEqual(['1']);
});

test('panzoom levels: without zoomLevels the embedded view gets no param', async ({ page }) => {
    await openRoute(page, '/panzoom-levels', '.psc-pz-nolevels');
    const off = page.locator('.psc-pz-nolevels');
    await off.getByRole('button', { name: 'Zoom in' }).click();
    await off.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(1_000);
    // -1 is the embedded view's own default for the param
    expect(await embedded(off)).toEqual({ level: -1, changes: 0 });
    await expect(page.getByText('right: output.zoomLevel = 0', { exact: true })).toBeVisible();
});
