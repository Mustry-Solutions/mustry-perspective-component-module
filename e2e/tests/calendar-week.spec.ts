import { Locator, Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

// Week numbers, search, working-hours shading and the work week view (#271),
// against the /calendar-week-tools verify view: UTC, Monday start, today pinned
// to Wed 2026-06-17 (ISO week 25), working hours 07:00 to 17:00 Monday to Friday.

const NOW = new Date('2026-06-17T12:00:00Z');
const HOUR_PX = 42;   // slotMinutes 60

async function openTools(page: Page) {
    await page.clock.setFixedTime(NOW);
    const root = await openRoute(page, '/calendar-week-tools', '.mustry-calendar');
    await expect(root.locator('.mustry-cal-tg-col')).toHaveCount(7);
    return root;
}
const viewButton = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search' });
const filterLabel = (page: Page) => page.locator('#weektools-filter');
const titleWeek = (page: Page) => page.locator('.mustry-cal-toolbar .mustry-cal-weeknum');
const timedChips = (page: Page) => page.locator('.mustry-cal-tg-col .mustry-cal-tg-event');
const columnDays = (page: Page) => page.locator('.mustry-cal-tg-col').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.day));

test('week numbers: the ISO week follows the week, day and work week titles (#271)', async ({ page }) => {
    await openTools(page);
    await expect(titleWeek(page)).toHaveText('Week 25');
    // A separate phrase in the title's accessible name, not run into the date.
    await expect(page.locator('.mustry-cal-title--btn')).toHaveAccessibleName('Jun 15 – Jun 21, 2026, Week 25');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(titleWeek(page)).toHaveText('Week 26');
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await viewButton(page, 'Day').click();
    await expect(titleWeek(page)).toHaveText('Week 25');
    await viewButton(page, 'Work week').click();
    await expect(titleWeek(page)).toHaveText('Week 25');
    await viewButton(page, 'List').click();
    await expect(titleWeek(page)).toHaveCount(0);
});

test('week numbers: the month view numbers each row and keeps bars on their days (#271)', async ({ page }) => {
    const root = await openTools(page);
    await viewButton(page, 'Month').click();
    await expect(titleWeek(page)).toHaveCount(0);
    const cells = root.locator('.mustry-cal-weeknum-cell');
    await expect(cells).toHaveText(['23', '24', '25', '26', '27', '28']);
    await expect(cells.nth(2)).toHaveAttribute('title', 'Week 25');

    // The gutter sits left of Monday, and a bar still lies inside its own day cell.
    const gutter = (await cells.nth(2).boundingBox())!;
    const monday = (await root.locator('.mustry-cal-day[data-day="2026-06-15"]').boundingBox())!;
    expect(gutter.x + gutter.width).toBeLessThanOrEqual(monday.x + 1);
    const wed = (await root.locator('.mustry-cal-day[data-day="2026-06-17"]').boundingBox())!;
    const bar = (await root.locator('.mustry-cal-mbar', { hasText: 'Pump overhaul' }).boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(wed.x);
    expect(bar.x + bar.width).toBeLessThanOrEqual(wed.x + wed.width);
});

test('search: typing filters the week, writes state.filter and keeps background bands (#271)', async ({ page }) => {
    const root = await openTools(page);
    await expect(timedChips(page).filter({ hasText: 'Line review' })).toHaveCount(1);
    await expect(root.locator('.mustry-cal-tg-allday .mustry-cal-mbar', { hasText: 'Safety audit' })).toHaveCount(1);

    // Title (Pump overhaul) and description (Filter swap), ignoring case.
    await searchBox(page).fill('PUMP');
    await expect(timedChips(page)).toHaveText([/Pump overhaul/, /Filter swap/]);
    await expect(root.locator('.mustry-cal-tg-allday .mustry-cal-mbar')).toHaveCount(0);
    await expect(root.locator('.mustry-cal-tg-bg')).toHaveCount(1);   // the downtime band stays
    await expect(filterLabel(page)).toHaveText('PUMP');

    // Location.
    await searchBox(page).fill('hall 2');
    await expect(timedChips(page)).toHaveText([/Line review/]);
    await expect(filterLabel(page)).toHaveText('hall 2');

    await searchBox(page).fill('');
    await expect(filterLabel(page)).toHaveText('');
    await expect(timedChips(page).filter({ hasText: 'Standup' })).not.toHaveCount(0);
});

test('search: combines with the legend filter, and a script write fills the box (#271)', async ({ page }) => {
    const root = await openTools(page);
    // "line" matches Line review (Operations) and Pump overhaul by its location (Maintenance).
    await searchBox(page).fill('line');
    await expect(timedChips(page)).toHaveText([/Line review/, /Pump overhaul/]);
    // Let the debounced write land first: a script write inside those 250 ms
    // would be overwritten by the typed text (last writer wins, as in the grid).
    await expect(filterLabel(page)).toHaveText('line');
    await root.locator('.mustry-cal-legend-item', { hasText: 'Maintenance' }).click();
    await expect(timedChips(page)).toHaveText([/Line review/]);
    await root.locator('.mustry-cal-legend-item', { hasText: 'Maintenance' }).click();
    await expect(timedChips(page)).toHaveText([/Line review/, /Pump overhaul/]);

    await page.locator('#weektools-set-filter').click();
    await expect(searchBox(page)).toHaveValue('audit');
    await expect(timedChips(page)).toHaveCount(0);
    await expect(root.locator('.mustry-cal-tg-allday .mustry-cal-mbar')).toHaveText([/Safety audit/]);
});

test('search: the month "+N more", the day popover and the list count matches only (#271)', async ({ page }) => {
    const root = await openTools(page);
    await viewButton(page, 'Month').click();
    const day24 = root.locator('.mustry-cal-day[data-day="2026-06-24"]');
    await expect(root.locator('.mustry-cal-more')).not.toHaveCount(0);   // six events on the 24th overflow

    await searchBox(page).fill('pump check');
    await expect(root.locator('.mustry-cal-more')).toHaveCount(0);
    await expect(root.locator('.mustry-cal-mbar')).toHaveText([/Pump check A/, /Pump check B/]);
    await day24.locator('.mustry-cal-daynum').click();
    await expect(page.locator('.mustry-cal-daypop-title')).toHaveText(['Pump check A', 'Pump check B']);
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);

    // A day whose events the search hid says so; a day with no events at all doesn't.
    await root.locator('.mustry-cal-day[data-day="2026-06-16"] .mustry-cal-daynum').click();   // Standup and Line review
    await expect(page.locator('.mustry-cal-daypop-empty')).toHaveText('No events match the search');
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await expect(page.locator('.mustry-cal-daypop')).toHaveCount(0);
    await root.locator('.mustry-cal-day[data-day="2026-06-10"] .mustry-cal-daynum').click();   // before the daily Standup starts
    await expect(page.locator('.mustry-cal-daypop-empty')).toHaveText('No events');
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);

    // In the list a background band is a titled row, so it is matched like any event.
    await viewButton(page, 'List').click();
    await expect(root.locator('.mustry-cal-list-title')).toHaveCount(0);
    await expect(root.locator('.mustry-cal-list-empty')).toHaveText('No events match the search');
    await searchBox(page).fill('pump');
    await expect(root.locator('.mustry-cal-list-title')).toHaveText(['Pump overhaul', 'Filter swap']);
    await searchBox(page).fill('downtime');
    await expect(root.locator('.mustry-cal-list-title')).toHaveText(['Line 1 downtime']);
});

test('working hours: the time outside them is dimmed per day, days off whole (#271)', async ({ page }) => {
    await openTools(page);
    const bands = async (day: string) => page.locator(`.mustry-cal-tg-col[data-day="${day}"] .mustry-cal-tg-off`)
        .evaluateAll((els) => els.map((e) => [parseFloat((e as HTMLElement).style.top), parseFloat((e as HTMLElement).style.height)]));
    await expect.poll(() => bands('2026-06-17')).toEqual([[0, 7 * HOUR_PX], [17 * HOUR_PX, 7 * HOUR_PX]]);
    expect(await bands('2026-06-20')).toEqual([[0, 24 * HOUR_PX]]);
    expect(await bands('2026-06-21')).toEqual([[0, 24 * HOUR_PX]]);
});

test('working hours: a click on dimmed time still opens the editor (#271)', async ({ page }) => {
    await openTools(page);
    const wed = page.locator('.mustry-cal-tg-col[data-day="2026-06-17"]');
    await wed.click({ position: { x: 30, y: 5.5 * HOUR_PX } });
    await expect(page.locator('.mustry-cal-editor')).toBeVisible();
});

test('work week: shows only the work days, pages by week and writes state.view (#271)', async ({ page }) => {
    await openTools(page);
    await viewButton(page, 'Work week').click();
    await expect(page.locator('#weektools-view')).toHaveText('workweek');
    await expect(page.locator('.mustry-cal-tg-col')).toHaveCount(5);
    await expect.poll(() => columnDays(page)).toEqual(['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18', '2026-06-19']);
    await expect(viewButton(page, 'Work week')).toHaveClass(/mustry-cal-view-btn--active/);

    await page.getByRole('button', { name: 'Next' }).click();
    await expect.poll(() => columnDays(page)).toEqual(['2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26']);

    await viewButton(page, 'Week').click();
    await expect(page.locator('.mustry-cal-tg-col')).toHaveCount(7);
    await expect(page.locator('#weektools-view')).toHaveText('week');
});

// --- review fixes: a short work week, an empty dataset, narrow toolbars ---------

async function openShortWeek(page: Page) {
    await page.clock.setFixedTime(NOW);
    await openRoute(page, '/calendar-short-week', '#shortweek-calendar');
    return page.locator('#shortweek-calendar');
}

test('work week: a four-day workDays list stays four days, and Friday is shaded whole (#271)', async ({ page }) => {
    // workDays holds four names. A schema default with more entries would be merged
    // in per index by Perspective and bring Friday back.
    const cal = await openShortWeek(page);
    const days = () => cal.locator('.mustry-cal-tg-col').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.day));
    await expect.poll(days).toEqual(['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']);

    await cal.getByRole('button', { name: 'Week', exact: true }).click();
    await expect(cal.locator('.mustry-cal-tg-col')).toHaveCount(7);
    const bands = (day: string) => cal.locator(`.mustry-cal-tg-col[data-day="${day}"] .mustry-cal-tg-off`)
        .evaluateAll((els) => els.map((e) => [parseFloat((e as HTMLElement).style.top), parseFloat((e as HTMLElement).style.height)]));
    await expect.poll(() => bands('2026-06-18')).toEqual([[0, 7 * HOUR_PX], [17 * HOUR_PX, 7 * HOUR_PX]]);
    await expect.poll(() => bands('2026-06-19')).toEqual([[0, 24 * HOUR_PX]]);
});

test('search: with no events on the shown days, the list keeps the author\'s empty message (#271)', async ({ page }) => {
    // Its only events are in August and on a Saturday it hides (showWeekends off):
    // the search hid nothing from this week, so "No events match the search" would be wrong.
    await openShortWeek(page);
    const empty = page.locator('#shortweek-empty');
    await expect(empty.locator('.mustry-cal-list-date')).toHaveCount(0);
    await expect(empty.getByRole('searchbox', { name: 'Search' })).toHaveValue('pump');
    await expect(empty.locator('.mustry-cal-list-empty')).toHaveText('Nothing planned');
});

/** Every toolbar control lies inside the calendar's box (nothing pushed off the edge). */
async function expectToolbarInside(cal: Locator) {
    const box = (await cal.boundingBox())!;
    const controls = cal.locator('.mustry-cal-toolbar button, .mustry-cal-toolbar input');
    const n = await controls.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
        const b = (await controls.nth(i).boundingBox())!;
        const name = await controls.nth(i).evaluate((e) => e.getAttribute('aria-label') || e.textContent || e.tagName);
        expect(b.x, `${name} starts inside`).toBeGreaterThanOrEqual(box.x - 0.5);
        expect(b.x + b.width, `${name} ends inside`).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
}

test('toolbar: at 600 px the plain toolbar keeps every button inside the calendar (#271)', async ({ page }) => {
    // The /calendar view places the calendar at a fixed size, so narrow the
    // component itself: an existing calendar laid out 600 px wide.
    const cal = await openRoute(page, '/calendar', '.mustry-calendar');
    await cal.evaluate((el) => { (el as HTMLElement).style.width = '600px'; });
    await expect.poll(async () => (await cal.boundingBox())!.width).toBe(600);
    await expectToolbarInside(cal);
});

test('toolbar: at 480 px the plain toolbar wraps and keeps every button inside the calendar (#367)', async ({ page }) => {
    // The day view's title, and so its layout, depends on the date.
    await page.clock.setFixedTime(NOW);
    const cal = await openRoute(page, '/calendar', '.mustry-calendar');
    const setWidth = async (px: number) => {
        await cal.evaluate((el, w) => { (el as HTMLElement).style.width = `${w}px`; }, px);
        await expect.poll(async () => (await cal.boundingBox())!.width).toBe(px);
    };
    // How far the nav buttons sit below the title: 0 on one shared row.
    const navDrop = async () => {
        const title = (await cal.locator('.mustry-cal-title').boundingBox())!;
        const nav = (await cal.locator('.mustry-cal-nav').boundingBox())!;
        return (nav.y + nav.height / 2) - (title.y + title.height / 2);
    };
    await setWidth(480);
    // Each view's title differs in length.
    for (const name of ['Month', 'Week', 'Day', 'List']) {
        await cal.getByRole('button', { name, exact: true }).click();
        await expect(cal.getByRole('button', { name, exact: true })).toHaveClass(/mustry-cal-view-btn--active/);
        await expect.poll(navDrop).toBeGreaterThan(20);
        await expectToolbarInside(cal);
    }
    // Given the room again, the buttons go back to one row.
    await setWidth(600);
    await expect.poll(navDrop).toBeLessThan(1);
    await expectToolbarInside(cal);
});

test('toolbar: a 600 px calendar with search, work week and week numbers keeps every control inside (#271)', async ({ page }) => {
    const cal = await openShortWeek(page);
    await expectToolbarInside(cal);
    // The search box stays usable, not squeezed to nothing.
    expect((await cal.getByRole('searchbox', { name: 'Search' }).boundingBox())!.width).toBeGreaterThanOrEqual(70);
});

test('toolbar: a 560 px calendar with work week and week numbers but no search keeps every button inside (#271)', async ({ page }) => {
    // The Work week button and the week label alone are enough to push Next off
    // the edge of a toolbar laid out the old way; each view's title differs in length.
    await openShortWeek(page);
    const cal = page.locator('#shortweek-nosearch');
    await expect(cal.locator('.mustry-cal-toolbar .mustry-cal-weeknum')).toHaveText('Week 25');
    await expectToolbarInside(cal);
    for (const name of ['Week', 'Work week']) {
        await cal.getByRole('button', { name, exact: true }).click();
        await expect(cal.getByRole('button', { name, exact: true })).toHaveClass(/mustry-cal-view-btn--active/);
        await expectToolbarInside(cal);
    }
});
