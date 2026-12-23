import { Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

// Multiple calendars with per-calendar read-only (#272), against the
// /calendar-calendars verify view: UTC, Monday start, today pinned to Wed
// 2026-06-17. Production and Maintenance are editable, Holidays is read-only,
// Shifts is visible: false; "Archived" names an unlisted calendar and
// "No calendar" has none. The view's onChange script authorizes through the
// calendarAuth library and logs "<verdict> <action> <id> cal=<id> color=<c>;".

const NOW = new Date('2026-06-17T12:00:00Z');
const HOUR_PX = 42;   // slotMinutes 60

async function openCalendars(page: Page) {
    await page.clock.setFixedTime(NOW);
    const root = await openRoute(page, '/calendar-calendars', '.mustry-calendar');
    await expect(root.locator('.mustry-cal-tg-col')).toHaveCount(7);
    return root;
}
const chip = (page: Page, title: string) => page.locator('.mustry-cal-tg-col .mustry-cal-tg-event', { hasText: title });
const legendCal = (page: Page, id: string) => page.locator(`.mustry-cal-legend-cal[data-calendar="${id}"]`);
const log = (page: Page) => page.locator('#calendars-log');
const hiddenLabel = (page: Page) => page.locator('#calendars-hidden');
const evColor = (page: Page, title: string) => chip(page, title).evaluate((el) => (el as HTMLElement).style.getPropertyValue('--ev'));

/** Send a component event with no UI involved, as a crafted client would. */
async function fire(page: Page, eventName: string, payload: unknown) {
    await page.locator('.mustry-calendar').first().evaluate((el: any, [name, body]: any) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.componentEvents) {
            fiber = fiber.return;
        }
        fiber.memoizedProps.componentEvents.fireComponentEvent(name, body);
    }, [eventName, payload] as const);
}

/** Write a prop from the client, as a binding or a script would set it. */
async function writeProp(page: Page, path: string, value: unknown) {
    await page.locator('.mustry-calendar').first().evaluate((el: any, [p, v]: any) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.store) {
            fiber = fiber.return;
        }
        fiber.memoizedProps.store.props.write(p, v);
    }, [path, value] as const);
}

/** Read a prop from the client's own copy. */
async function readProp(page: Page, path: string): Promise<any> {
    return page.locator('.mustry-calendar').first().evaluate((el: any, p: string) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.store) {
            fiber = fiber.return;
        }
        return JSON.parse(JSON.stringify(fiber.memoizedProps.store.props.read(p)));
    }, path);
}

/** Write a view custom prop from the client. */
async function writeViewCustom(page: Page, name: string, value: unknown) {
    await page.locator('.mustry-calendar').first().evaluate((el: any, [n, v]: any) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.store) {
            fiber = fiber.return;
        }
        fiber.memoizedProps.store.view.custom.write(n, v);
    }, [name, value] as const);
}

/** Empty the script's log, so each verdict is read on its own. */
async function clearLog(page: Page) {
    await page.locator('.mustry-calendar').first().evaluate((el: any) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'))!;
        let fiber = el[key];
        while (fiber && !fiber.memoizedProps?.store) {
            fiber = fiber.return;
        }
        fiber.memoizedProps.store.view.custom.write('log', '');
    });
    await expect(log(page)).toHaveText('');
}

async function dragDown(page: Page, title: string, px: number) {
    const box = (await chip(page, title).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + px, { steps: 8 });
    await page.mouse.up();
}

test('calendars: the legend lists them, colours follow the calendar, visible: false draws nothing (#272)', async ({ page }) => {
    const root = await openCalendars(page);
    await expect(root.locator('.mustry-cal-legend-cal')).toHaveText(['Production', 'Maintenance', 'Holidays']);
    await expect(legendCal(page, 'holidays')).toHaveAccessibleName('Holidays, read-only');
    await expect(legendCal(page, 'holidays').locator('.mustry-cal-legend-lock')).toHaveCount(1);
    await expect(legendCal(page, 'production').locator('.mustry-cal-legend-lock')).toHaveCount(0);
    // The category legend stays, as its own group.
    await expect(root.locator('.mustry-cal-legend-group--cats .mustry-cal-legend-item')).toHaveText(['Maintenance work']);

    await expect(chip(page, 'Night shift')).toHaveCount(0);   // Shifts is visible: false
    expect(await evColor(page, 'Run A')).toBe('#2e86c1');      // calendar colour
    expect(await evColor(page, 'Run B')).toBe('#e67e22');      // the event's own colour wins
    expect(await evColor(page, 'Pump PM')).toBe('#8e44ad');    // calendar beats the category's red
    expect(await evColor(page, 'Archived')).toBe('#6b7280');   // unlisted: no calendar colour

    // The hover popover names the calendar and says it is read-only. Scroll first and
    // let the scroll event land: a time-grid scroll hides the popover.
    await chip(page, 'Holiday prep').scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await chip(page, 'Holiday prep').hover();
    await expect(page.locator('.mustry-cal-popover-calendar')).toHaveText('Calendar Holidays · read-only');
});

test('calendars: the list toggles state.hiddenCalendars, and a script write hides too (#272)', async ({ page }) => {
    const root = await openCalendars(page);
    await expect(chip(page, 'Holiday prep')).toHaveCount(1);
    await legendCal(page, 'holidays').click();
    await expect(hiddenLabel(page)).toHaveText('holidays');
    await expect(legendCal(page, 'holidays')).toHaveAttribute('aria-pressed', 'false');
    await expect(chip(page, 'Holiday prep')).toHaveCount(0);
    await expect(root.locator('.mustry-cal-mbar', { hasText: 'Plant holiday' })).toHaveCount(0);
    // Events on no calendar or an unlisted one can't be hidden and stay.
    await expect(chip(page, 'Archived')).toHaveCount(1);
    await expect(chip(page, 'No calendar')).toHaveCount(1);
    await legendCal(page, 'holidays').click();
    await expect(hiddenLabel(page)).toHaveText('');
    await expect(chip(page, 'Holiday prep')).toHaveCount(1);

    await page.locator('#calendars-hide-holidays').click();
    await expect(legendCal(page, 'holidays')).toHaveAttribute('aria-pressed', 'false');
    await expect(chip(page, 'Holiday prep')).toHaveCount(0);
});

test('calendars: a hidden calendar\'s series leaves the month view and its "+N more" count (#272)', async ({ page }) => {
    const root = await openCalendars(page);
    await page.getByRole('button', { name: 'Month', exact: true }).click();
    const lineCheck = root.locator('.mustry-cal-mbar', { hasText: 'Line check' });
    await expect(lineCheck).not.toHaveCount(0);
    await legendCal(page, 'maintenance').click();
    await expect(lineCheck).toHaveCount(0);
    await expect(root.locator('.mustry-cal-mbar', { hasText: 'Pump PM' })).toHaveCount(0);
    await expect(root.locator('.mustry-cal-more')).toHaveCount(0);
    // The day popover lists what is drawn, not the hidden calendar's events.
    await root.locator('.mustry-cal-day[data-day="2026-06-17"] .mustry-cal-daynum').click();
    await expect(page.locator('.mustry-cal-daypop-title')).toHaveText([]);
});

test('calendars: read-only, unlisted and calendar-less events can\'t be dragged, resized or edited (#272)', async ({ page }) => {
    await openCalendars(page);
    for (const [title, id, cal] of [['Holiday prep', 'hol-prep', 'holidays'], ['Archived', 'ghost', 'archive'], ['No calendar', 'loose', '']]) {
        await expect(chip(page, title)).not.toHaveClass(/mustry-cal-tg-event--draggable/);
        await expect(chip(page, title).locator('.mustry-cal-tg-resize')).toHaveCount(0);
        await dragDown(page, title, HOUR_PX);
        // A press is a click (onEventClick), never an editor and never onChange.
        await expect(log(page)).toContainText(`click ${id} cal=${cal};`);
        await expect(page.locator('.mustry-cal-editor')).toHaveCount(0);
        await page.keyboard.press('Escape');
    }
    // Enter on a read-only event clicks too, instead of opening the editor.
    await chip(page, 'Holiday prep').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mustry-cal-editor')).toHaveCount(0);
    await expect(log(page)).not.toContainText('ok ');
    await expect(log(page)).not.toContainText('refused');
});

test('calendars: an editable calendar\'s event drags, and onChange carries its calendar but not its drawn colour (#272)', async ({ page }) => {
    await openCalendars(page);
    await expect(chip(page, 'Run A')).toHaveClass(/mustry-cal-tg-event--draggable/);
    await expect(chip(page, 'Run A').locator('.mustry-cal-tg-resize')).toHaveCount(2);
    await dragDown(page, 'Run A', HOUR_PX);
    await expect(log(page)).toHaveText('ok move run-a cal=production color=;');
    await expect(chip(page, 'Run A').locator('.mustry-cal-tg-time')).toHaveText('10:00–12:00');
    expect(await evColor(page, 'Run A')).toBe('#2e86c1');   // still drawn in the calendar's colour
});

test('calendars: the editor offers only writable calendars and saves the chosen one (#272)', async ({ page }) => {
    await openCalendars(page);
    // A plain click on empty time opens the editor on that day.
    const tue = page.locator('.mustry-cal-tg-col[data-day="2026-06-16"]');
    const box = (await tue.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + 14.5 * HOUR_PX);
    const editor = page.locator('.mustry-cal-editor');
    await expect(editor).toBeVisible();
    const select = editor.locator('select.mustry-cal-editor-calendar');
    await expect(select.locator('option')).toHaveText(['Production', 'Maintenance']);
    await expect(select).toHaveValue('production');
    await select.selectOption('maintenance');
    await editor.getByPlaceholder('Event title').fill('New PM');
    await editor.getByRole('button', { name: 'Create' }).click();
    await expect(log(page)).toHaveText(/^ok create \S+ cal=maintenance color=;$/);
    expect(await evColor(page, 'New PM')).toBe('#8e44ad');

    // Editing moves an event to another writable calendar.
    await chip(page, 'Pump PM').click();
    await expect(select).toHaveValue('maintenance');
    await select.selectOption('production');
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(log(page)).toContainText('ok edit pump-pm cal=production color=;');
    expect(await evColor(page, 'Pump PM')).toBe('#2e86c1');
});

test('calendars: client writes to data, a row or a field of data.events never reach the stored rows (#272)', async ({ page }) => {
    // Soft checks, so one run reports every write shape that gets through: allow the time.
    test.slow();
    await openCalendars(page);
    const stored = page.locator('#calendars-stored');          // gateway bindings
    const storedCals = page.locator('#calendars-stored-cals');
    const original = 'stored hol-prep=holidays@2026-06-18T13:00:00 plant-hol=holidays@2026-06-19 '
        + 'line-check-x-2026-06-21=holidays@2026-06-21T07:00:00';
    await expect(stored).toHaveText(original);
    await expect(storedCals).toContainText('maintenance=Maintenance');
    const data = await readProp(page, 'data');
    const state = await readProp(page, 'state');
    const at = (id: string) => data.events.findIndex((e: { id: string }) => e.id === id);
    const onProduction = (i: number) => ({ ...data.events[i], calendarId: 'production' });
    const maintenance = data.calendars[1];
    expect(maintenance.id).toBe('maintenance');
    const hol = at('hol-prep');
    const plant = at('plant-hol');
    const cover = at('line-check-x-2026-06-21');

    // Each shape attacks its own Holidays row, so one that lands can't mask the next.
    // Each hostile write is followed by a positive control that writes a client-writable
    // prop the same way and waits until the gateway shows it: the socket handles writes in
    // order, so by then the hostile write was handled too. Then a crafted move of that row
    // asks the script, which reads the rows on the gateway.
    const cases: Array<[string, string, () => Promise<void>, () => Promise<void>, () => Promise<void>]> = [
        ['the parent data object', 'hol-prep',
            () => writeProp(page, 'data', { ...data, events: data.events.map((e: object, i: number) => (i === hol ? onProduction(hol) : e)) }),
            () => writeProp(page, 'state', { ...state, hiddenCalendars: ['parent-control'] }),
            () => expect(hiddenLabel(page)).toHaveText('parent-control')],
        [`one row, data.events[${plant}]`, 'plant-hol',
            () => writeProp(page, `data.events[${plant}]`, onProduction(plant)),
            () => writeProp(page, 'data.calendars[1]', { ...maintenance, name: 'Maint row' }),
            () => expect(storedCals).toContainText('maintenance=Maint row')],
        [`one field, data.events[${cover}].calendarId`, 'line-check-x-2026-06-21',
            () => writeProp(page, `data.events[${cover}].calendarId`, 'production'),
            () => writeProp(page, 'data.calendars[1].name', 'Maint field'),
            () => expect(storedCals).toContainText('maintenance=Maint field')]
    ];
    for (const [shape, id, hostile, control, controlLanded] of cases) {
        await hostile();
        await control();
        await controlLanded();
        await clearLog(page);
        await fire(page, 'onChange', { action: 'move', event: { id, title: 'Moved', start: '2026-06-17T15:00:00+00:00', end: '2026-06-17T16:00:00+00:00', calendarId: 'production' } });
        await expect.soft(log(page), shape).toHaveText(new RegExp(`^refused move ${id} `));
        await expect.soft(stored, shape).toHaveText(original);
    }
});

test('calendars: a drag released after a binding moved its event to a read-only calendar is a click (#272)', async ({ page }) => {
    await openCalendars(page);
    await clearLog(page);
    const box = (await chip(page, 'Run A').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + HOUR_PX / 2, { steps: 4 });
    // The view's test hook moves Run A to Holidays on the gateway, as a data.events
    // binding would, while the button is still down.
    await writeViewCustom(page, 'runAToHolidays', true);
    await expect.poll(async () => (await readProp(page, 'data.events')).find((e: { id: string }) => e.id === 'run-a').calendarId)
        .toBe('holidays');
    await page.mouse.move(x, y + HOUR_PX, { steps: 4 });
    await page.mouse.up();
    // Released on a read-only event: a click, never a move.
    await expect(log(page)).toHaveText(/^click run-a cal=\w*;$/);
    expect(await evColor(page, 'Run A')).toBe('#27ae60');
});

test('calendars: the open editor blocks Save once a binding makes its calendar read-only (#272)', async ({ page }) => {
    await openCalendars(page);
    await chip(page, 'Run A').click();
    const editor = page.locator('.mustry-cal-editor');
    const select = editor.locator('select.mustry-cal-editor-calendar');
    const save = editor.getByRole('button', { name: 'Save' });
    await expect(select).toHaveValue('production');
    await expect(save).toBeEnabled();

    await writeProp(page, 'data.calendars', [
        { id: 'production', name: 'Production', color: '#2e86c1', editable: false },
        { id: 'maintenance', name: 'Maintenance', color: '#8e44ad' }
    ]);
    await expect(editor.locator('.mustry-cal-editor-problem')).toHaveText('This calendar is read-only');
    await expect(save).toBeDisabled();
    await expect(editor.getByRole('button', { name: 'Delete' })).toBeDisabled();
    // The select still shows where the event is, as an option that can't be picked.
    await expect(select).toHaveValue('production');
    await expect(select.locator('option:disabled')).toHaveText('Production');

    await editor.getByRole('button', { name: 'Cancel' }).click();
    await expect(editor).toHaveCount(0);
    await expect(log(page)).toHaveText('');
});

test('calendars: with every calendar read-only, creating is off (#272)', async ({ page }) => {
    await openCalendars(page);
    await expect(page.locator('.mustry-cal-tg-daycreate-plus')).not.toHaveCount(0);
    await writeProp(page, 'data.calendars', [
        { id: 'production', name: 'Production', color: '#2e86c1', editable: false },
        { id: 'maintenance', name: 'Maintenance', color: '#8e44ad', editable: false }
    ]);
    await expect(page.locator('.mustry-cal-tg-daycreate-plus')).toHaveCount(0);
    await expect(chip(page, 'Run A')).not.toHaveClass(/mustry-cal-tg-event--draggable/);
    const tue = page.locator('.mustry-cal-tg-col[data-day="2026-06-16"]');
    const box = (await tue.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + 14.5 * HOUR_PX);
    await page.mouse.move(box.x + box.width / 2, box.y + 14.5 * HOUR_PX);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 16 * HOUR_PX, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.mustry-cal-editor')).toHaveCount(0);
    await expect(page.locator('.mustry-cal-tg-select')).toHaveCount(0);
});

test('calendars: the reference script refuses crafted writes to read-only calendars (#272)', async ({ page }) => {
    // Soft checks, so a broken script reports every payload it lets through: allow the time.
    test.slow();
    await openCalendars(page);
    // Too short to show its time: its inline style (position, colour) tells if it changed.
    const coverStyle = await chip(page, 'Holiday cover').getAttribute('style');
    expect(coverStyle).toContain('top');
    const at = (d: string, h: number) => `${d}T${String(h).padStart(2, '0')}:00:00+00:00`;
    const attacks: Array<[string, unknown]> = [
        // A move of a read-only calendar's event, which the UI never sends.
        ['refused move hol-prep', { action: 'move', event: { id: 'hol-prep', title: 'Holiday prep', start: at('2026-06-18', 9), end: at('2026-06-18', 11), calendarId: 'holidays' } }],
        // Lying about the calendar: the stored row is on Holidays, whatever the payload says.
        ['refused edit hol-prep', { action: 'edit', event: { id: 'hol-prep', title: 'Hijacked', start: at('2026-06-18', 13), end: at('2026-06-18', 15), calendarId: 'production' }, previous: { id: 'hol-prep', calendarId: 'production' } }],
        // Moving a writable event into a read-only calendar.
        ['refused edit run-a', { action: 'edit', event: { id: 'run-a', title: 'Run A', start: at('2026-06-15', 9), end: at('2026-06-15', 11), calendarId: 'holidays' } }],
        ['refused create forged', { action: 'create', event: { id: 'forged', title: 'Forged', start: at('2026-06-16', 9), end: at('2026-06-16', 10), calendarId: 'holidays' } }],
        ['refused delete ghost', { action: 'delete', event: { id: 'ghost' } }],
        ['refused delete loose', { action: 'delete', event: { id: 'loose', calendarId: 'production' } }],
        // scope/seriesId name a writable series, event.id names the read-only row that gets written.
        ['refused edit hol-prep', { action: 'edit', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-16', event: { id: 'hol-prep', title: 'Hijacked A', start: at('2026-06-18', 13), end: at('2026-06-18', 15), calendarId: 'maintenance' } }],
        ['refused edit hol-prep', { action: 'edit', scope: 'series', seriesId: 'line-check', event: { id: 'hol-prep', title: 'Hijacked D', start: at('2026-06-18', 13), end: at('2026-06-18', 15), calendarId: 'maintenance' } }],
        ['refused create hol-prep', { action: 'create', scope: 'series', seriesId: 'nope', event: { id: 'hol-prep', title: 'Hijacked B', start: at('2026-06-18', 13), end: at('2026-06-18', 15), calendarId: 'production' } }],
        ['refused delete hol-prep', { action: 'delete', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-16', event: { id: 'hol-prep' } }],
        ['refused edit hol-prep', { action: 'edit', scope: 'weird', seriesId: 'line-check', event: { id: 'hol-prep', title: 'Hijacked E', calendarId: 'maintenance' } }],
        // The right override id, but that override is already stored on Holidays.
        ['refused move line-check-x-2026-06-21', { action: 'move', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-21', event: { id: 'line-check-x-2026-06-21', title: 'Hijacked C', start: at('2026-06-21', 8), end: at('2026-06-21', 9), calendarId: 'maintenance' } }],
        ['refused delete line-check-x-2026-06-21', { action: 'delete', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-21', event: { id: 'line-check-x-2026-06-21' } }],
        // A create may not take a stored series' override id, on any calendar.
        ['refused create line-check-x-2026-06-30', { action: 'create', event: { id: 'line-check-x-2026-06-30', title: 'Junk', start: at('2026-06-30', 7), end: at('2026-06-30', 8), calendarId: 'production' } }],
        // Ids and dates of the wrong type or shape, even where they would match up as text.
        ['refused move line-check-x-x', { action: 'move', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: 'x', event: { id: 'line-check-x-x', title: 'Junk', start: at('2026-06-16', 8), end: at('2026-06-16', 9), calendarId: 'maintenance' } }],
        ['refused move line-check-x-20260616', { action: 'move', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: 20260616, event: { id: 'line-check-x-20260616', title: 'Junk', start: at('2026-06-16', 8), end: at('2026-06-16', 9), calendarId: 'maintenance' } }],
        // No id at all: refused, and still logged.
        ['refused delete  cal=', { action: 'delete', event: {} }],
        ['refused move line-check-x-2026-99-99', { action: 'move', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-99-99', event: { id: 'line-check-x-2026-99-99', title: 'Junk', start: at('2026-06-16', 8), end: at('2026-06-16', 9), calendarId: 'maintenance' } }],
        ['refused move 5', { action: 'move', event: { id: 5, title: 'Junk', start: at('2026-06-16', 8), end: at('2026-06-16', 9), calendarId: 'production' } }],
        ['refused move run-a', { action: 'move', event: { id: 'run-a', title: 'Run A', start: at('2026-06-15', 9), end: at('2026-06-15', 11), calendarId: ['production'] } }],
        // Positive controls: the same channel and shapes the UI sends, on writable calendars.
        ['ok move run-b', { action: 'move', event: { id: 'run-b', title: 'Run B', start: at('2026-06-16', 11), end: at('2026-06-16', 12), calendarId: 'production', color: '#e67e22' } }],
        ['ok move line-check-x-2026-06-16', { action: 'move', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-16', event: { id: 'line-check-x-2026-06-16', title: 'Line check', start: at('2026-06-16', 8), end: at('2026-06-16', 9), calendarId: 'maintenance' } }],
        ['ok delete line-check-x-2026-06-16', { action: 'delete', scope: 'occurrence', seriesId: 'line-check', occurrenceDate: '2026-06-16', event: { id: 'line-check-x-2026-06-16' } }]
    ];
    for (const [verdict, payload] of attacks) {
        await clearLog(page);
        await fire(page, 'onChange', payload);
        await expect.soft(log(page), JSON.stringify(payload)).toHaveText(new RegExp(`^${verdict} `));
    }
    // Nothing refused was written: the read-only and view-only events are where they were.
    await expect(chip(page, 'Holiday prep').locator('.mustry-cal-tg-time')).toHaveText('13:00–15:00');
    await expect(chip(page, 'Holiday cover')).toHaveAttribute('style', coverStyle!);
    await expect(chip(page, 'Hijacked')).toHaveCount(0);
    await expect(chip(page, 'Forged')).toHaveCount(0);
    await expect(chip(page, 'Junk')).toHaveCount(0);
    await expect(chip(page, 'Archived')).toHaveCount(1);
    await expect(chip(page, 'No calendar')).toHaveCount(1);
    expect(await evColor(page, 'Run A')).toBe('#2e86c1');
    await expect(chip(page, 'Run B').locator('.mustry-cal-tg-time')).toHaveText('11:00–12:00');
    // Line check runs daily except the 21st (Holiday cover); the 16th was moved, then deleted.
    await expect(chip(page, 'Line check')).toHaveCount(5);
});
