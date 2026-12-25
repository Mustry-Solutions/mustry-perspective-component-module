import { Page } from '@playwright/test';
import { test, expect } from './helpers';

/**
 * Smoke tour of the SALES DEMO project (ops/demo/project — "Mustry Bottling
 * Co."). Each page must mount its component and show its seeded story data;
 * the console-error fixture from helpers applies, so any session error fails.
 *
 * The demo seeds session.custom.demo relative to "today" from the docked Nav
 * view, so asserting on seeded content (e.g. a brew order title) verifies the
 * whole pipeline: session-props resource → seeder transform → bindings.
 */
const SESSION = '/data/perspective/client/demo';

async function openDemo(page: Page, route: string, rootSelector: string) {
    await page.goto(`${SESSION}${route}`);
    const root = page.locator(rootSelector).first();
    const trial = page.getByText('Trial Expired');
    await expect(root.or(trial).first()).toBeVisible({ timeout: 30_000 });
    if (await trial.isVisible().catch(() => false)) {
        throw new Error(
            'Perspective trial expired: run ops/demo.sh --fresh (or ops/e2e.sh --fresh), then re-run.'
        );
    }
    await expect(root).toBeVisible();
    await expect(page.locator('.connection-banner.banner-active')).toHaveCount(0, { timeout: 30_000 });
    return root;
}

test('demo overview: nav bar, KPI cards and the live plant floor', async ({ page }) => {
    await openDemo(page, '/', '.mustry-panzoom');
    // Docked nav (brand + pages) renders on every route.
    await expect(page.getByText('MUSTRY BOTTLING CO.', { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reset demo' })).toBeVisible();
    // KPI row + the embedded PlantLayout view inside the pan & zoom.
    await expect(page.getByText('OEE — PLANT')).toBeVisible();
    await expect(page.getByText('PLANT FLOOR', { exact: false }).first()).toBeVisible();
    await expect(page.locator('.mustry-pz-zoom-badge')).toHaveText(/%$/);
});

test('demo schedule: timeline mounts with seeded production orders', async ({ page }) => {
    await openDemo(page, '/schedule', '.mustry-timeline');
    // Seeded relative to today, so today's day window must show these bars.
    await expect(page.getByText('Brew 4711 - Pils').first()).toBeVisible();
    await expect(page.locator('.mustry-tml-label--group').first()).toBeVisible();
});

test('demo maintenance: calendar mounts with the seeded PM work order', async ({ page }) => {
    await openDemo(page, '/maintenance', '.mustry-calendar');
    // Seeded ON today, so it is in the current month view regardless of date.
    await expect(page.getByText('PM - Filler 2 bearing swap').first()).toBeVisible();
});

test('demo quality: grid shows windowed samples and the live picker', async ({ page }) => {
    await openDemo(page, '/quality', '.mustry-datagrid');
    // Popover display mode renders the trigger field, not the inline panel.
    await expect(page.locator('.mustry-dtrp-trigger-root').first()).toBeVisible();
    // Seeded samples inside the default 24h window.
    await expect(page.getByText('Pils 33cl').first()).toBeVisible();
    // avg aggregate footer over Fill (ml).
    await expect(page.locator('.mustry-dg-foot').first()).toBeVisible();
});

test('demo triage: decision tree renders and node click loads the SOP', async ({ page }) => {
    await openDemo(page, '/triage', '.mustry-branching');
    await expect(page.locator('.mustry-branch-node')).toHaveCount(10);
    await page.getByText('Clear jam', { exact: false }).first().click();
    // Match the SOP body, not just "LOCK-OUT / TAG-OUT": the node's own hover
    // card says "Lock-out / tag-out before reaching in.", so the short text is
    // ambiguous the moment the SOP lands (getByText is case-insensitive here).
    // Whichever arrived first used to decide whether this passed or threw a
    // strict-mode violation — locally the card won and the SOP went unchecked.
    await expect(
        page.getByText('LOCK-OUT / TAG-OUT before reaching into the machine', { exact: false })
    ).toBeVisible();
});

test('demo handover: editor and display instance share the seeded note', async ({ page }) => {
    await openDemo(page, '/handover', '.mustry-rte');
    // The heading exists in BOTH the editor and the display-mode instance.
    await expect(page.getByText('Shift handover - Early to Late')).toHaveCount(2);
    await expect(page.locator('.mustry-kbd--numpad').first()).toBeVisible();
});

test('demo handover: saving a note with a mention keeps it and lists who was notified, once', async ({ page }) => {
    await openDemo(page, '/handover', '.mustry-rte');
    const editRoot = page.locator('.mustry-rte:not(.mustry-rte--display)');
    const editor = editRoot.locator('.ProseMirror');
    const display = page.locator('.mustry-rte--display .ProseMirror');
    const notified = page.locator('.mustry-datagrid .mustry-dg-row');
    const chips = display.locator('span[data-type="mention"]');

    // The seeded note: its one mention is the one person on the list, and its
    // colour, highlight and symbols survive the editor's schema.
    await expect(chips).toHaveText(['@Quality team']);
    await expect(notified).toHaveCount(1);
    await expect(notified).toContainText('QA lab');
    await expect(display.locator('span[style*="color"]')).toHaveText('vibration trending up');
    await expect(display.locator('mark')).toHaveText('PM planned 13:00');
    await expect(display).toContainText('68 °C');

    // Type at the end of the first paragraph: a click right of its last line.
    const addMention = async (text: string, query: string, name: string) => {
        const first = editor.locator('p').first();
        const box = (await first.boundingBox())!;
        await first.click({ position: { x: box.width - 4, y: box.height - 4 } });
        await page.keyboard.press('End');
        await page.keyboard.type(`${text} @${query}`);
        await expect(page.locator('body > .mustry-rte-mention-pop').getByRole('option')).toHaveText([new RegExp(name)]);
        await page.keyboard.press('Enter');
        await editRoot.getByRole('button', { name: 'Save' }).click();
        await expect(editRoot.getByText('Unsaved changes')).toHaveCount(0);
        await expect(display).toContainText(`${text} @${name}`);
    };
    await addMention(' Late shift lead:', 'mia', 'Mia Vermeer');
    await expect(notified).toHaveCount(2);
    await expect(notified.first()).toContainText('Mia Vermeer');
    // The save script stamped the row: a date and a time, not an empty cell.
    await expect(notified.first().locator('.mustry-dg-cell').first()).toHaveText(/\d{1,2}:\d{2}/);

    // The second save still mentions Mia and the Quality team: only Jane is new.
    await addMention(' Maintenance:', 'jane', 'Jane Doe');
    await expect(notified).toHaveCount(3);
    await expect(notified).toContainText(['Jane Doe', 'Mia Vermeer', 'Quality team']);

    // Both live in the session store, so they are still there after a reload.
    await openDemo(page, '/handover', '.mustry-rte');
    await expect(chips).toHaveText(['@Mia Vermeer', '@Jane Doe', '@Quality team']);
    await expect(notified).toHaveCount(3);
});

// The escalate script dates the WO on the gateway's clock, so the board must show
// the gateway's day, whatever the browser's (#259). The browser runs once at
// UTC+14 and once at UTC-11: at any hour, one of them is on another date than a
// UTC gateway, so a board on browser time fails one of the two.
for (const timezoneId of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    test.describe(`demo triage from a ${timezoneId} browser`, () => {
        test.use({ timezoneId });

        test('demo triage: escalate creates a WO on the schedule board (cross-component)', async ({ page }) => {
            await openDemo(page, '/triage', '.mustry-branching');
            await page.getByRole('button', { name: 'Escalate → create work order' }).click();
            await expect(page.getByText('created - now on the Schedule board', { exact: false })).toBeVisible();
            // Same session, other page: the WO must be on the timeline's Maintenance row.
            await openDemo(page, '/schedule', '.mustry-timeline');
            await expect(page.getByText('Downtime escalation', { exact: false }).first()).toBeVisible();
        });

        test('demo maintenance: the calendar opens on the gateway\'s today', async ({ page }) => {
            // The zone binding lands after mount; the cursor must follow it to the
            // gateway's today, so day view shows today's column, not the browser's day.
            const root = await openDemo(page, '/maintenance', '.mustry-calendar');
            await root.getByRole('button', { name: 'Day', exact: true }).click();
            await expect(root.locator('.mustry-cal-tg-dayhead--today')).toHaveCount(1);
        });
    });
}

test('demo nav: language switcher relocalizes the components', async ({ page }) => {
    await openDemo(page, '/maintenance', '.mustry-calendar');
    await expect(page.getByText('Today', { exact: true })).toBeVisible();
    // The Nav dropdown writes session.custom.demo.locale; every component
    // binds config.locale to it.
    await page.locator('.ia_dropdown').first().click();
    await page.getByText('FR', { exact: true }).click();
    // Component chrome flips via config.locale…
    await expect(page.getByText("Aujourd'hui", { exact: true })).toBeVisible();
    // …and the SHELL flips via the swapped i18n dict: page title + nav.
    await expect(page.getByText('Calendrier de maintenance')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Qualité' })).toBeVisible();
});

test('demo nav: theme toggle flips the whole app', async ({ page }) => {
    await openDemo(page, '/', '.mustry-panzoom');
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    // Button label shows the next target once the session theme is light.
    await expect(page.getByRole('button', { name: 'Dark', exact: true })).toBeVisible();
});

test('demo quality: batch toggle switches the grid edit mode', async ({ page }) => {
    await openDemo(page, '/quality', '.mustry-datagrid');
    const toggle = page.getByRole('button', { name: 'Batch edit: OFF' });
    await toggle.click();
    await expect(page.getByRole('button', { name: 'Batch edit: ON' })).toBeVisible();
});

test('demo admin: all four managers plus the Line config tab', async ({ page }) => {
    await openDemo(page, '/admin', '.mustry-schedmgr');
    for (const tab of ['Rosters', 'Users', 'Holidays', 'Line config']) {
        await page.getByText(tab, { exact: true }).first().click();
    }
    // The seeded JSON document must parse: the validity readout is green.
    await expect(page.locator('.mustry-code').first()).toBeVisible();
    await expect(page.getByText('✓ Valid JSON')).toBeVisible();
});

test('demo admin: the reference scripts still write for the login-free demo', async ({ page }) => {
    // The demo has no login, so this relies on DEMO_ANONYMOUS_VIEWS in its adminAuth library.
    const root = await openDemo(page, '/admin', '.mustry-schedmgr');
    const days: Record<string, unknown> = {};
    for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) {
        days[day] = true;
        days[`${day}Time`] = '0:00-24:00';
    }
    // Not zauthz-*: that prefix belongs to authz.spec, whose before/after comparisons would see it.
    const name = 'zdemo-schedule';
    const fire = (eventName: string, payload: unknown) => root.evaluate((el: any, [event, body]: any) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.componentEvents) {
            fiber = fiber.return;
        }
        fiber.memoizedProps.componentEvents.fireComponentEvent(event, body);
    }, [eventName, payload] as const);
    await fire('onScheduleSave', {
        schedule: { name, description: '', observeHolidays: false, allDays: true, ...days }, isNew: true,
    });
    await expect(root.locator('.mustry-sched-item').filter({ hasText: name })).toHaveCount(1, { timeout: 15_000 });
    await fire('onScheduleDelete', { name });
    await expect(root.locator('.mustry-sched-item').filter({ hasText: name })).toHaveCount(0, { timeout: 15_000 });
});

test('demo admin: config.locale still binds under a PROTECTED props.config', async ({ page }) => {
    const root = await openDemo(page, '/admin', '.mustry-schedmgr');
    await page.locator('.ia_dropdown').first().click();
    await page.getByText('FR', { exact: true }).click();
    await expect(root).toContainText('Nouvel horaire');
});
