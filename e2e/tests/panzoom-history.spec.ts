import { Locator, Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

// Back/forward viewport history on /panzoom. Every discrete move (Go-to list,
// POI edge indicator, minimap dot, state.target, home, fit, minimap jump,
// double-click, box zoom) records the position it leaves; plain pans, wheel
// ticks, the +/- buttons and state.zoom writes do not. The page starts at fit
// (about 34%) with the history empty.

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

function same(a: Tf, b: Tf): boolean {
    return Math.abs(a.tx - b.tx) < 2 && Math.abs(a.ty - b.ty) < 2 && Math.abs(a.s / b.s - 1) < 0.002;
}

/** Wait until the viewport leaves `from`, then until it settles. A move that
 *  goes through the gateway (a script writing state) starts a round trip
 *  later, and settled() alone could sample twice before it begins. */
async function movedFrom(page: Page, from: Tf): Promise<Tf> {
    await expect.poll(async () => same(await transform(page), from), { timeout: 10_000 }).toBe(false);
    return settled(page);
}

async function viewport(page: Page): Promise<{ x: number; y: number; w: number; h: number }> {
    const box = (await page.locator('.mustry-pz-viewport').boundingBox())!;
    const inner = await page.locator('.mustry-pz-viewport').evaluate((el) => [el.clientWidth, el.clientHeight]);
    return { x: box.x, y: box.y, w: inner[0], h: inner[1] };
}

const back = (page: Page): Locator => page.getByRole('button', { name: 'Previous view' });
const forward = (page: Page): Locator => page.getByRole('button', { name: 'Next view' });

async function open(page: Page, route = '/panzoom'): Promise<void> {
    await openRoute(page, route, '.mustry-panzoom');
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText(/%$/);
    await settled(page);
}

/** `action` moves the viewport and is recorded: Back returns to where it
 *  started, Forward to where it landed. */
async function goesBack(page: Page, what: string, action: () => Promise<void>): Promise<void> {
    const before = await settled(page);
    await action();
    const after = await movedFrom(page, before);
    await expect(back(page), `${what} recorded a history entry`).toBeEnabled();
    await back(page).click();
    expect(same(await movedFrom(page, after), before), `Back after ${what} returns to the start`).toBe(true);
    await expect(forward(page)).toBeEnabled();
    await forward(page).click();
    expect(same(await movedFrom(page, before), after), `Forward after ${what} returns to where it landed`).toBe(true);
    await expect(forward(page)).toBeDisabled();
}

async function pickPoi(page: Page, name: string): Promise<void> {
    await page.locator('.mustry-pz-poi-select').selectOption(name);
}

test('panzoom history: back and forward start disabled, with their tooltips', async ({ page }) => {
    await open(page);
    await expect(back(page)).toBeDisabled();
    await expect(forward(page)).toBeDisabled();
    await expect(back(page)).toHaveAttribute('title', 'Previous view');
    await expect(forward(page)).toHaveAttribute('title', 'Next view');
});

test('panzoom history: the Go-to list goes back and forward like a browser', async ({ page }) => {
    await open(page);
    await goesBack(page, 'the Go-to list', () => pickPoi(page, 'Tank 101'));
    // two steps back to the start, then nothing further
    await pickPoi(page, 'Mixer 1');
    await settled(page);
    await back(page).click();
    await back(page).click();
    await settled(page);
    await expect(back(page)).toBeDisabled();
    await expect(forward(page)).toBeEnabled();
});

test('panzoom history: a new jump after going back drops the forward entries', async ({ page }) => {
    await open(page);
    const start = await settled(page);
    await pickPoi(page, 'Tank 101');
    await settled(page);
    await back(page).click();
    await settled(page);
    await expect(forward(page)).toBeEnabled();
    await pickPoi(page, 'Mixer 1');
    await settled(page);
    await expect(forward(page)).toBeDisabled();
    await back(page).click();
    expect(same(await settled(page), start)).toBe(true);
});

// Back pressed while a flight runs must record where that flight lands, not the
// point in the air: a press on the controls never freezes a flight.
test('panzoom history: two quick Backs, then Forward, lands on the first jump', async ({ page }) => {
    await open(page);
    const start = await settled(page);
    await pickPoi(page, 'Tank 101');
    const tank = await movedFrom(page, start);
    await pickPoi(page, 'Mixer 1');
    const mixer = await movedFrom(page, tank);
    await back(page).click();
    await back(page).click();   // during the flight back to Tank 101
    expect(same(await movedFrom(page, mixer), start)).toBe(true);
    await expect(back(page)).toBeDisabled();
    await forward(page).click();
    expect(same(await movedFrom(page, start), tank)).toBe(true);
    await forward(page).click();
    expect(same(await movedFrom(page, tank), mixer)).toBe(true);
});

test('panzoom history: Back during a Go-to flight, then Forward, lands on the POI', async ({ page }) => {
    await open(page);
    const start = await settled(page);
    await pickPoi(page, 'Mixer 1');
    const mixer = await movedFrom(page, start);
    await back(page).click();
    await movedFrom(page, mixer);
    await pickPoi(page, 'Mixer 1');
    await back(page).click();   // during the flight to Mixer 1
    expect(same(await settled(page), start)).toBe(true);
    await forward(page).click();
    expect(same(await movedFrom(page, start), mixer)).toBe(true);
});

test('panzoom history: double-click, box zoom and a minimap jump each go back', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    await goesBack(page, 'double-click', () => page.mouse.dblclick(cx, cy));
    await goesBack(page, 'box zoom', async () => {
        await page.keyboard.down('Shift');
        await page.mouse.move(cx - 150, cy - 75);
        await page.mouse.down();
        await page.mouse.move(cx + 150, cy + 75, { steps: 8 });
        await page.mouse.up();
        await page.keyboard.up('Shift');
    });
    // zoomed in, so the minimap shows; press its corner, away from the view rectangle
    const mini = (await page.locator('.mustry-pz-minimap').boundingBox())!;
    await goesBack(page, 'a minimap jump', () => page.mouse.click(mini.x + 6, mini.y + 6));
});

test('panzoom history: home, fit, a POI indicator, a minimap dot and state.target each go back', async ({ page }) => {
    await open(page);
    await pickPoi(page, 'Tank 101');
    await settled(page);
    // Pump 3 is flagged and off screen from Tank 101: its edge indicator shows
    await goesBack(page, 'a POI edge indicator', () => page.locator('.mustry-pz-indicator', { hasText: 'Pump 3' }).click());
    await goesBack(page, 'a minimap POI dot', () => page.locator('.mustry-pz-mini-poi[title="Tank 101"]').click());
    await goesBack(page, 'state.target', () => page.getByRole('button', { name: 'Fly to Pump 3' }).click());
    await goesBack(page, 'Reset view', () => page.getByRole('button', { name: 'Reset view' }).click());
    await pickPoi(page, 'Mixer 1');   // zoomed in (1.2), so Fit moves
    await settled(page);
    await goesBack(page, 'Fit to view', () => page.getByRole('button', { name: 'Fit to view' }).click());
});

test('panzoom history: pans, wheel zoom, +/- and state.zoom writes are not recorded', async ({ page }) => {
    await open(page);
    const v = await viewport(page);
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    // at fit the content can't pan; zoom in first with the + button
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const zoomed = await settled(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 120, cy - 40, { steps: 8 });
    await page.mouse.up();
    await page.mouse.wheel(0, -200);
    const moved = await settled(page);
    expect(same(zoomed, moved)).toBe(false);
    // a binding or script writing state.zoom (0 = home) is not operator navigation
    await page.getByRole('button', { name: 'Fly home (fit)' }).click();
    await movedFrom(page, moved);
    await expect(back(page)).toBeDisabled();
    await expect(forward(page)).toBeDisabled();
});

test('panzoom history: a jump that goes nowhere records nothing', async ({ page }) => {
    await open(page);
    // the page starts at home (fit), so Reset view and Fit to view don't move it
    await page.getByRole('button', { name: 'Reset view' }).click();
    await page.getByRole('button', { name: 'Fit to view' }).click();
    await settled(page);
    await expect(back(page)).toBeDisabled();
});

test('panzoom history: a locked viewport shows no history buttons', async ({ page }) => {
    await open(page, '/panzoom-locked');
    await expect(back(page)).toHaveCount(0);
    await expect(forward(page)).toHaveCount(0);
});
