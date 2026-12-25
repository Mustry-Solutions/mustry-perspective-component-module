import { Page } from '@playwright/test';
import { test, expect, openRoute } from './helpers';

type Row = Record<string, unknown>;

// A binding refresh, simulated: read or write data.rows through the grid's own
// property store, where a binding update lands. The /grid demo never refreshes
// on its own, and Perspective has no public client API for this, so it walks
// React's internal fiber from the grid's root element to the component.
const GRID_STORE = `(() => {
    const el = document.querySelector('.mustry-datagrid');
    let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))];
    while (f && !(f.stateNode && f.stateNode.props && f.stateNode.props.store)) f = f.return;
    return f.stateNode.props;
})()`;

const gridRows = (page: Page): Promise<Row[]> =>
    page.evaluate(`JSON.parse(JSON.stringify(${GRID_STORE}.props.rows))`);

const rebindRows = (page: Page, rows: Row[]): Promise<void> =>
    page.evaluate(`${GRID_STORE}.store.props.write('data.rows', ${JSON.stringify(rows)})`);

const gridRow = (page: Page, wo: string) => page.locator('.mustry-dg-row', { hasText: wo });

test('grid: renders rows, headers and the aggregate footer', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await expect(page.getByText('WO-10000', { exact: true })).toBeVisible();
    // Headers render uppercase via CSS text-transform; the accessible name is "Order".
    await expect(page.getByRole('button', { name: 'Order', exact: true })).toBeVisible();
    await expect(page.locator('.mustry-dg-foot')).toBeVisible();
});

test('grid: quick filter narrows the view', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await expect(page.getByText('Widget A').first()).toBeVisible();
    await page.getByPlaceholder('Search').fill('Gasket');
    await expect(page.getByText('Gasket 12mm').first()).toBeVisible();
    await expect(page.getByText('Widget A')).toHaveCount(0);
});

// The 50k-row stress fixture exercises virtualization: the view generates the
// dataset client-side on load, so give it a longer runway.
test('grid stress: 50k rows virtualize', async ({ page }) => {
    test.setTimeout(120_000);
    await openRoute(page, '/grid-stress', '.mustry-datagrid');
    // The stress generator numbers rows from WO-100000 (see GridStress/view.json).
    await expect(page.getByText('WO-100000', { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.mustry-dg-foot')).toBeVisible();
});

// #127: dragging Qty onto the pinned Order column makes the configured order
// [qty, wo, ...] while the grid still draws Order first. Editing the drawn Qty
// cell must edit qty, not the (read-only) order number next to it.
test('grid: editing a cell after a reorder past a pinned column edits that column', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qtyHead = page.getByRole('button', { name: 'Qty', exact: true });
    const orderHead = page.getByRole('button', { name: 'Order', exact: true });
    const from = await qtyHead.boundingBox();
    const to = await orderHead.boundingBox();
    if (!from || !to) throw new Error('grid headers not laid out');
    await page.mouse.move(from.x + 10, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x - 20, from.y + from.height / 2, { steps: 4 });
    await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    const heads = page.locator('.mustry-dg-head-cell');
    await expect(heads.nth(0)).toHaveText('Order');
    await expect(heads.nth(1)).toHaveText('Qty');

    const firstRow = page.locator('.mustry-dg-row').first();
    const qtyCell = firstRow.locator('.mustry-dg-cell').nth(1);
    const shown = (await qtyCell.innerText()).trim();
    await qtyCell.dblclick();
    const editor = qtyCell.locator('.mustry-dg-editor');
    await expect(editor).toBeVisible();
    await expect(editor).toHaveValue(shown);
    await editor.fill('123');
    await editor.press('Enter');
    await expect(qtyCell).toHaveText('123');
    await expect(qtyCell).toHaveClass(/mustry-dg-cell--pending/);
    await expect(firstRow.locator('.mustry-dg-cell').nth(0)).toHaveText('WO-10000');
});

// #128: rows were keyed by index, so a rebind that shifted the edited row
// remounted the editor's input and dropped the focus: typing and Enter went
// nowhere. Keyed by id, the input moves with its row.
test('grid: an open editor keeps its record and the focus when a rebind inserts a row above', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qty = gridRow(page, 'WO-10003').locator('.mustry-dg-cell').nth(3);
    await qty.dblclick();
    const editor = qty.locator('.mustry-dg-editor');
    await expect(editor).toBeFocused();

    const rows = await gridRows(page);
    await rebindRows(page, [{ ...rows[0], wo: 'WO-09999' }, ...rows]);
    await expect(page.locator('.mustry-dg-row').first().locator('.mustry-dg-cell').first()).toHaveText('WO-09999');
    await expect(editor).toBeFocused();

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('123');
    await page.keyboard.press('Enter');
    await expect(qty).toHaveText('123');
    await expect(gridRow(page, 'WO-10002').locator('.mustry-dg-cell').nth(3)).not.toHaveText('123');
});

// #130: once another row shares the edited row's id, the id no longer says which
// record the edit is for. The editor closes instead of committing to the first.
test('grid: an open editor closes when a rebind makes its row id a duplicate', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await gridRow(page, 'WO-10005').locator('.mustry-dg-cell').nth(3).dblclick();
    await expect(page.locator('.mustry-dg-editor')).toHaveCount(1);

    const rows = await gridRows(page);
    await rebindRows(page, rows.map((r) => (r.wo === 'WO-10001' ? { ...r, wo: 'WO-10005' } : r)));
    await expect(page.locator('.mustry-dg-editor')).toHaveCount(0);
    await expect(page.locator('.mustry-dg-cell--pending')).toHaveCount(0);
});

// #130: a Shift-range over a duplicate id must not put that id in the selection.
test('grid: a shift-range selection leaves out rows with a duplicate id', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await expect(gridRow(page, 'WO-10002')).toBeVisible();   // the binding has delivered the rows
    const rows = await gridRows(page);
    await rebindRows(page, rows.map((r) => (r.wo === 'WO-10002' ? { ...r, wo: 'WO-10001' } : r)));
    await expect(gridRow(page, 'WO-10001')).toHaveCount(2);

    await gridRow(page, 'WO-10000').locator('.mustry-dg-cell').nth(1).click();
    await gridRow(page, 'WO-10004').locator('.mustry-dg-cell').nth(1).click({ modifiers: ['Shift'] });
    await expect(page.locator('.mustry-dg-selected-badge')).toHaveText('3 selected');
    await expect(page.locator('.mustry-dg-row--selected')).toHaveCount(3);
});

/**
 * Count the grid's onCellEdit events in the client, where they are fired. The
 * DataGrid instance is found through React's fiber on its scroll container,
 * and componentEvents.fireComponentEvent is wrapped where it is defined (own
 * property or prototype), so the count survives re-renders. Counting on the
 * gateway instead would race: two script runs could both read the old counter.
 */
async function spyCellEdits(page: Page): Promise<void> {
    const found = await page.locator('.mustry-dg-scroll').first().evaluate((el) => {
        // React 17+ (Perspective 8.3 ships 18) names the key __reactFiber$; 16 used __reactInternalInstance$.
        const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        let fiber = key ? (el as any)[key] : null;
        while (fiber && !(fiber.stateNode && fiber.stateNode.props && fiber.stateNode.props.componentEvents)) {
            fiber = fiber.return;
        }
        if (!fiber) {
            return false;
        }
        const events = fiber.stateNode.props.componentEvents;
        const host = Object.prototype.hasOwnProperty.call(events, 'fireComponentEvent')
            ? events : Object.getPrototypeOf(events);
        const original = host.fireComponentEvent;
        const w = window as unknown as { cellEdits: unknown[] };
        w.cellEdits = [];
        host.fireComponentEvent = function (this: unknown, name: string, payload: unknown, ...rest: unknown[]) {
            if (name === 'onCellEdit') {
                w.cellEdits.push(payload);
            }
            return original.call(this, name, payload, ...rest);
        };
        return true;
    });
    expect(found, 'the DataGrid instance behind .mustry-dg-scroll').toBe(true);
}

const cellEdits = (page: Page) => page.evaluate(() => (window as unknown as { cellEdits: unknown[] }).cellEdits);

test('grid: cell mode fires onCellEdit exactly once per committed edit', async ({ page }) => {
    // Regression: Enter/Tab committed, then handed focus back to the grid; the
    // editor's blur ran commitEdit again before React had applied editing:null,
    // so the author's write-back script ran twice per edit.
    await openRoute(page, '/grid-cell', '.mustry-datagrid');
    await expect(page.getByText('WO-20000', { exact: true })).toBeVisible();
    await spyCellEdits(page);
    const runs = page.getByText(/^onCellEdit runs: \d+$/);
    await expect(runs).toHaveText('onCellEdit runs: 0');
    const editor = page.locator('.mustry-dg-editor');
    const qtyCell = (wo: string) => page.locator('.mustry-dg-row', { hasText: wo })
        .locator('.mustry-dg-cell', { hasText: /^\d+$/ });

    // Enter
    await qtyCell('WO-20000').dblclick();
    await editor.fill('11');
    await editor.press('Enter');
    await expect(editor).toHaveCount(0);
    await expect(qtyCell('WO-20000')).toHaveText('11');
    await expect(runs).toHaveText('onCellEdit runs: 1');
    expect(await cellEdits(page)).toEqual([
        expect.objectContaining({ rowId: 'WO-20000', field: 'qty', oldValue: 10, newValue: 11 })
    ]);

    // Tab
    await qtyCell('WO-20001').dblclick();
    await editor.fill('21');
    await editor.press('Tab');
    await expect(editor).toHaveCount(0);
    await expect(runs).toHaveText('onCellEdit runs: 2');
    expect(await cellEdits(page)).toHaveLength(2);

    // Clicking away (blur alone) commits once too
    await qtyCell('WO-20002').dblclick();
    await editor.fill('31');
    await page.getByText(/^Data Grid CELL editing/).click();
    await expect(editor).toHaveCount(0);
    await expect(runs).toHaveText('onCellEdit runs: 3');
    expect(await cellEdits(page)).toHaveLength(3);

    // Escape reverts without an event
    await qtyCell('WO-20003').dblclick();
    await editor.fill('41');
    await editor.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(qtyCell('WO-20003')).toHaveText('40');

    // Nothing late: a second event would have fired synchronously with the first.
    await page.waitForTimeout(500);
    expect((await cellEdits(page)).map((e: any) => [e.rowId, e.newValue])).toEqual([
        ['WO-20000', 11], ['WO-20001', 21], ['WO-20002', 31]
    ]);
    await expect(runs).toHaveText('onCellEdit runs: 3');
});

// #395: a clicked checkbox left the highlight on the cell clicked before it, so
// Space and Enter opened an editor there and emptied it. The demo has no editable
// boolean column; the test adds one through the store.
test('grid: Space and Enter tick the clicked checkbox and leave other cells alone (#395)', async ({ page }) => {
    await openRoute(page, '/grid-cell', '.mustry-datagrid');
    await expect(page.getByText('WO-20000', { exact: true })).toBeVisible();
    await page.evaluate(`(() => {
        const tree = ${GRID_STORE}.store.props;
        const cols = JSON.parse(JSON.stringify(tree.readArray('config.columns', [])));
        tree.write('config.columns', [...cols, { field: 'done', header: 'Done', type: 'boolean', editable: true, width: 80 }]);
    })()`);
    await spyCellEdits(page);
    const ticks = async () => (await cellEdits(page)).map((e: any) => [e.rowId, e.field, e.newValue]);
    const box = (wo: string) => gridRow(page, wo).locator('.mustry-dg-bool');
    const qty = gridRow(page, 'WO-20000').locator('.mustry-dg-cell', { hasText: /^\d+$/ });
    const before = await qty.innerText();

    await qty.click();
    await box('WO-20000').click();
    await expect(box('WO-20000')).toBeChecked();
    await page.keyboard.press('Space');
    await expect(page.locator('.mustry-dg-editor')).toHaveCount(0);
    await expect(box('WO-20000')).not.toBeChecked();
    await page.keyboard.press('Enter');
    await expect(box('WO-20000')).toBeChecked();
    await expect(qty).toHaveText(before);

    // The keys follow the highlight, not the checkbox that was clicked.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect(box('WO-20001')).toBeChecked();
    await expect(box('WO-20000')).toBeChecked();
    expect(await ticks()).toEqual([
        ['WO-20000', 'done', true], ['WO-20000', 'done', false], ['WO-20000', 'done', true], ['WO-20001', 'done', true]
    ]);
});

test('grid: the arrow keys keep the highlight clear of the aggregate footer (#395)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await page.locator('.mustry-dg-row').first().locator('.mustry-dg-cell').first().click();
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('PageDown');
    }
    const cell = page.locator('.mustry-dg-cell--focus');
    await expect(cell).toHaveText('WO-10040');
    await expect(async () => {
        const c = (await cell.boundingBox())!;
        const foot = (await page.locator('.mustry-dg-foot').boundingBox())!;
        expect(c.y + c.height).toBeLessThanOrEqual(foot.y + 1);
    }).toPass({ timeout: 5000 });
});

test('grid: a key on a cell scrolled out of view shows it before editing (#400)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qty = gridRow(page, 'WO-10001').locator('.mustry-dg-cell').nth(3);
    const editor = page.locator('.mustry-dg-editor');
    const before = await qty.innerText();
    const scrollAway = async () => {
        await page.locator('.mustry-dg-scroll').hover();
        await page.mouse.wheel(0, 6000);
        await expect(qty).toHaveCount(0);
    };
    await qty.click();

    await scrollAway();
    await page.keyboard.press('Space');
    await expect(qty).toBeInViewport();
    await expect(editor).toHaveCount(0);
    await expect(qty).toHaveText(before);

    await scrollAway();
    await page.keyboard.type('42');
    await expect(editor).toBeInViewport();
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue('42');
    await editor.press('Enter');
    await expect(qty).toHaveText('42');
});

test('grid: an editor opened by a key scrolls into view in a grid taller than the page (#400)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    await page.locator('.mustry-datagrid').evaluate((el: HTMLElement) => {
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0 0 auto 0;height:300px;overflow:auto;z-index:9999';
        el.parentElement!.insertBefore(box, el);
        box.appendChild(el);
        el.style.cssText += ';position:relative;inset:auto;width:100%;height:1400px';
    });
    const row = page.locator('.mustry-dg-row', { hasText: 'WO-10025' });
    await expect(row).toHaveCount(1);
    await expect(row).not.toBeInViewport();
    await gridRow(page, 'WO-10001').locator('.mustry-dg-cell').nth(3).click();
    for (let i = 0; i < 24; i++) {
        await page.keyboard.press('ArrowDown');
    }
    await expect(row).not.toBeInViewport();
    await page.keyboard.press('7');
    const editor = row.locator('.mustry-dg-editor');
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue('7');
    await expect(editor).toBeInViewport();
});

// #91: the resize handle sits beside the header button, as a focusable separator.
const headCell = (page: Page, name: string) =>
    page.locator('.mustry-dg-head-cell').filter({ hasText: new RegExp(`^${name}`) });
const cellWidth = async (page: Page, name: string): Promise<number> =>
    Math.round((await headCell(page, name).boundingBox())!.width);

test('grid: a column resizes from the keyboard (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qty = page.getByRole('button', { name: 'Qty', exact: true });
    await qty.focus();
    await page.keyboard.press('Tab');
    const handle = page.getByRole('separator', { name: 'Resize column Qty' });
    await expect(handle).toBeFocused();
    const w0 = await cellWidth(page, 'Qty');
    await expect(handle).toHaveAttribute('aria-valuenow', String(w0));

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(w0 + 10);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(w0 + 60);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(w0 + 50);
    await expect(handle).toHaveAttribute('aria-valuenow', String(w0 + 50));
    await page.keyboard.press('Home');
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(40);
    // The keys resized the column, not sorted it or moved the body's cell focus.
    await expect(qty).not.toHaveAttribute('aria-sort', /.+/);
    await expect(page.locator('.mustry-dg-cell--focus')).toHaveCount(0);
    await expect(handle).toBeFocused();
});

test('grid: a pointer resize still works and the next header click still sorts (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qty = page.getByRole('button', { name: 'Qty', exact: true });
    const w0 = await cellWidth(page, 'Qty');
    const box = (await headCell(page, 'Qty').locator('.mustry-dg-resize').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => cellWidth(page, 'Qty')).toBeGreaterThan(w0 + 40);
    await expect(qty).not.toHaveAttribute('aria-sort', /.+/);
    // The resize must not leave a flag behind that swallows this click.
    await qty.click();
    await expect(qty).toHaveAttribute('aria-sort', 'ascending');
});

test('grid: clicking the resize handle does not sort (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const qty = page.getByRole('button', { name: 'Qty', exact: true });
    await headCell(page, 'Qty').locator('.mustry-dg-resize').click();
    await expect(qty).not.toHaveAttribute('aria-sort', /.+/);
});

test('grid: quick key presses on a resize handle all count (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const w0 = await cellWidth(page, 'Qty');
    await page.getByRole('separator', { name: 'Resize column Qty' }).focus();
    for (let i = 0; i < 5; i++) {
        await page.keyboard.press('ArrowRight');   // no waiting between presses
    }
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(w0 + 50);
});

test('grid: key presses inside one gateway round trip all count (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const w0 = await cellWidth(page, 'Qty');
    // The first press adds the column to state.columnLayout.widths, so the whole
    // array goes to the gateway. Press again before it confirms: the later presses
    // must not be lost when that confirmation lands.
    await page.getByRole('separator', { name: 'Resize column Qty' }).evaluate((el) => {
        for (let i = 0; i < 5; i++) {
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        }
    });
    await expect.poll(() => cellWidth(page, 'Qty')).toBe(w0 + 50);
    // And it stays there once every write has been confirmed, also when the focus
    // leaves the handle and the preview no longer draws the column: the prop does.
    await page.waitForTimeout(1000);
    expect(await cellWidth(page, 'Qty')).toBe(w0 + 50);
    await page.getByRole('button', { name: 'Qty', exact: true }).focus();
    await page.waitForTimeout(500);
    expect(await cellWidth(page, 'Qty')).toBe(w0 + 50);
});

test('grid: after a body cell has focus, Tab still reaches a resize handle and its keys stay there (#91)', async ({ page }) => {
    await openRoute(page, '/grid', '.mustry-datagrid');
    const firstRow = page.locator('.mustry-dg-row').first();
    await firstRow.locator('.mustry-dg-cell').nth(2).click();
    await expect(page.locator('.mustry-dg-cell--focus')).toHaveCount(1);
    const qty = page.getByRole('button', { name: 'Qty', exact: true });
    await qty.focus();
    await page.keyboard.press('Tab');
    const handle = page.getByRole('separator', { name: 'Resize column Qty' });
    await expect(handle).toBeFocused();
    const before = (await firstRow.textContent()) || '';
    await page.keyboard.press('Enter');   // not a resize key: must not open a body cell editor
    await page.keyboard.press('x');
    await expect(page.locator('.mustry-dg-editor')).toHaveCount(0);
    await expect(firstRow).toHaveText(before);
    // And Enter on a header button sorts, as it does before any cell has focus.
    await qty.focus();
    await page.keyboard.press('Enter');
    await expect(qty).toHaveAttribute('aria-sort', 'ascending');
});

test('grid: pinned columns stay put when the grid scrolls sideways (#296)', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    await openRoute(page, '/grid', '.mustry-datagrid');
    await expect(page.getByText('WO-10000', { exact: true })).toBeVisible();
    const pinnedHead = page.locator('.mustry-dg-head .mustry-dg-cell--pinned').first();
    const pinnedBody = page.locator('.mustry-dg-row .mustry-dg-cell--pinned', { hasText: 'WO-10000' });
    const pinnedFoot = page.locator('.mustry-dg-foot .mustry-dg-cell--pinned').first();
    const scrolling = page.locator('.mustry-dg-head .mustry-dg-head-cell:not(.mustry-dg-cell--pinned)').first();
    const x = async (l: typeof pinnedHead) => (await l.boundingBox())!.x;
    const before = { head: await x(pinnedHead), body: await x(pinnedBody), foot: await x(pinnedFoot), scrolling: await x(scrolling) };

    const scrolled = await page.locator('.mustry-dg-scroll').evaluate((el) => { el.scrollLeft = 300; return el.scrollLeft; });
    expect(scrolled).toBeGreaterThan(100);
    // The scrolling columns move by what was scrolled...
    await expect.poll(() => x(scrolling)).toBeCloseTo(before.scrolling - scrolled, 0);
    // ...the pinned ones don't.
    expect(await x(pinnedHead)).toBeCloseTo(before.head, 0);
    expect(await x(pinnedBody)).toBeCloseTo(before.body, 0);
    expect(await x(pinnedFoot)).toBeCloseTo(before.foot, 0);
    // And it's painted on top: the scrolled cells pass underneath it.
    const onTop = await pinnedBody.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(onTop).toBe(true);
});
