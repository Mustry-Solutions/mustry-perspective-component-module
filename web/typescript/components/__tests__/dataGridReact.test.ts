/**
 * @jest-environment jsdom
 */
// Checkbox cells in the real DataGrid, with real React (jsdom).
// perspective-client is a virtual mock: it ships only a hashed browser bundle.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { Simulate, act } from 'react-dom/test-utils';
import { ComponentProps, PropertyTree } from '@inductiveautomation/perspective-client';
import { DataGrid } from '../grid/DataGrid';
import { GridProps, mapGridProps } from '../grid/gridProps';
import { stubReader } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component
}), { virtual: true });

let container: HTMLDivElement;
let edits: Array<{ rowId: string; field: string; oldValue: unknown; newValue: unknown }>;

const ROWS = [{ id: 1, name: 'abc', on: false }, { id: 2, name: 'def', on: false }];

function show(config: object = {}, rows: object[] = ROWS, state: object = {}): void {
    const tree = stubReader({
        config: {
            editable: true,
            columns: [
                { field: 'name', editable: true },
                { field: 'on', type: 'boolean', editable: true },
                { field: 'locked', type: 'boolean', editable: false }
            ],
            ...config
        },
        data: { rows },
        state
    });
    const props = {
        props: mapGridProps(tree as unknown as PropertyTree),
        eventsEnabled: true,
        store: { props: { write: () => undefined, isDirty: () => false, subscribe: () => () => undefined } },
        componentEvents: {
            fireComponentEvent: (name: string, e: typeof edits[0]) => {
                if (name === 'onCellEdit') {
                    edits.push({ rowId: e.rowId, field: e.field, oldValue: e.oldValue, newValue: e.newValue });
                }
            }
        },
        emit: () => ({})
    } as unknown as ComponentProps<GridProps>;
    act(() => { ReactDOM.render(React.createElement(DataGrid, props), container); });
}

const cell = (row: number, col: number): HTMLElement =>
    container.querySelectorAll('.mustry-dg-row')[row].querySelectorAll('.mustry-dg-cell')[col] as HTMLElement;
const checkbox = (row: number): HTMLInputElement => cell(row, 1).querySelector('input') as HTMLInputElement;
const grid = (): HTMLElement => container.querySelector('.mustry-dg-scroll') as HTMLElement;
const editor = (): Element | null => container.querySelector('.mustry-dg-editor');

/** What a pointer does: the pressed control, or the grid around it, takes the
 *  focus, then the click lands. */
function click(el: HTMLElement): void {
    act(() => { (el.matches('input') ? el : grid()).focus(); });
    act(() => { el.click(); });
}

/** A key press on whatever has the focus; like a browser, an unhandled Space
 *  on a checkbox clicks it. */
function press(key: string, init: { repeat?: boolean } = {}): void {
    const el = document.activeElement as HTMLElement;
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    act(() => { el.dispatchEvent(e); });
    if (key === ' ' && !e.defaultPrevented && el.matches('input[type=checkbox]')) {
        act(() => { el.click(); });
    }
}

const tick = (rowId: string, newValue: boolean): object => ({ rowId, field: 'on', oldValue: !newValue, newValue });

// jsdom has no layout; the grid draws only the rows that fit its height.
beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 300 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 400 });
});

beforeEach(() => {
    edits = [];
    container = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
});

describe('checkbox cells and the keyboard (#395)', () => {
    it('Space and Enter after clicking a checkbox leave the cell clicked before alone', () => {
        show();
        click(cell(0, 0));
        click(checkbox(0));
        expect(edits).toEqual([tick('1', true)]);
        press(' ');
        expect(editor()).toBeNull();
        press('Enter');
        expect(edits).toEqual([tick('1', true), tick('1', false), tick('1', true)]);
    });

    it('clicking a checkbox highlights its cell', () => {
        show();
        click(cell(0, 0));
        click(checkbox(1));
        expect(cell(1, 1).className).toContain('mustry-dg-cell--focus');
        expect(cell(0, 0).className).not.toContain('mustry-dg-cell--focus');
    });

    it('after moving on with the arrows, Space ticks the highlighted cell, not the clicked one', () => {
        show();
        click(checkbox(0));
        press('ArrowDown');
        press(' ');
        expect(edits).toEqual([tick('1', true), tick('2', true)]);
        expect(checkbox(1).checked).toBe(true);
    });

    it.each([' ', 'Enter'])('%j ticks a cell reached with the arrows, without an editor', (key) => {
        show();
        click(cell(0, 0));
        press('ArrowRight');
        press(key);
        expect(editor()).toBeNull();
        expect(edits).toEqual([tick('1', true)]);
    });

    it('a held key ticks once', () => {
        show();
        click(cell(0, 1));
        press(' ');
        press(' ', { repeat: true });
        press('Enter', { repeat: true });
        expect(edits).toEqual([tick('1', true)]);
    });

    it.each(['F2', 'x'])('%s does nothing on a checkbox cell', (key) => {
        show();
        click(cell(0, 1));
        press(key);
        expect(editor()).toBeNull();
        expect(edits).toEqual([]);
    });

    it('a read-only boolean cell stays as it is', () => {
        show();
        click(cell(0, 2));
        press(' ');
        press('Enter');
        expect(editor()).toBeNull();
        expect(edits).toEqual([]);
    });

    it('clicking a checkbox while an editor is open stores both edits', () => {
        show({ editMode: 'batch' });
        click(cell(0, 0));
        press('Enter');
        const input = editor() as HTMLInputElement;
        input.value = 'new';
        act(() => { Simulate.change(input); });
        click(checkbox(0));
        expect(cell(0, 0).textContent).toBe('new');
        expect(checkbox(0).checked).toBe(true);
    });

    it('a click that never moved the focus leaves the open editor alone', () => {
        show({ editMode: 'batch' });
        click(cell(0, 0));
        press('Enter');
        const input = editor() as HTMLInputElement;
        input.value = 'new';
        act(() => { Simulate.change(input); });
        act(() => { checkbox(1).click(); });
        expect(checkbox(1).checked).toBe(true);
        expect(cell(1, 1).className).toContain('mustry-dg-cell--focus');
        expect((editor() as HTMLInputElement).value).toBe('new');
        press('Enter');
        expect(cell(0, 0).textContent).toBe('new');
        expect(checkbox(1).checked).toBe(true);
    });

    it('a checkbox is not a tab stop, and takes the highlight when it gets the focus', () => {
        show();
        expect(checkbox(0).tabIndex).toBe(-1);
        act(() => { checkbox(0).focus(); });
        expect(cell(0, 1).className).toContain('mustry-dg-cell--focus');
    });

    it('a clicked checkbox keeps the focus until the highlight moves on', () => {
        show();
        click(checkbox(0));
        press(' ');
        expect(document.activeElement).toBe(checkbox(0));
        press('ArrowDown');
        expect(document.activeElement).toBe(grid());
    });

    it('text cells still open an editor', () => {
        show();
        click(cell(0, 0));
        press('Enter');
        expect((editor() as HTMLInputElement).value).toBe('abc');
    });
});

describe('the highlight stays with its record (#395)', () => {
    const byOn = { sort: { field: 'on', dir: 'asc' } };

    it('when a tick moves the row in the sort order', () => {
        show({}, ROWS, byOn);
        click(checkbox(0));
        show({}, [{ ...ROWS[0], on: true }, ROWS[1]], byOn);
        expect(cell(1, 0).textContent).toBe('abc');
        expect(cell(1, 1).className).toContain('mustry-dg-cell--focus');
        press(' ');
        expect(edits).toEqual([tick('1', true), tick('1', false)]);
    });

    it('when a row is inserted above', () => {
        show();
        click(cell(0, 1));
        show({}, [{ id: 9, name: 'top', on: false }, ...ROWS]);
        press(' ');
        expect(edits).toEqual([tick('1', true)]);
    });

    it('and does nothing once its row is gone, until an arrow brings it back', () => {
        show();
        click(cell(0, 1));
        show({}, [ROWS[1]]);
        press(' ');
        press('Enter');
        expect(edits).toEqual([]);
        press('ArrowDown');
        press(' ');
        expect(edits).toEqual([tick('2', true)]);
    });

    it('goes by position for rows that share an id', () => {
        show({}, [ROWS[0], { ...ROWS[1], id: 1 }]);
        click(cell(1, 0));
        expect(cell(1, 0).className).toContain('mustry-dg-cell--focus');
        expect(cell(0, 0).className).not.toContain('mustry-dg-cell--focus');
        press('ArrowUp');
        expect(cell(0, 0).className).toContain('mustry-dg-cell--focus');
    });

    it('stays in the highlighted column when two columns show the same field', () => {
        show({ columns: [{ field: 'name' }, { field: 'name' }, { field: 'on', type: 'boolean', editable: true }] });
        click(cell(0, 0));
        press('ArrowRight');
        expect(cell(0, 1).className).toContain('mustry-dg-cell--focus');
        press('ArrowRight');
        press(' ');
        expect(edits).toEqual([tick('1', true)]);
    });
});

const many = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, name: `n${i + 1}`, on: false }));
const scrollTo = (top: number): void => {
    act(() => { grid().scrollTop = top; Simulate.scroll(grid()); });
};

describe('a highlighted checkbox that scrolled out of view (#395)', () => {
    it('is shown first, and ticked by the next press', () => {
        show({}, many);
        click(checkbox(0));
        scrollTo(3200);
        press(' ');
        expect(edits).toEqual([tick('1', true)]);
        expect(grid().scrollTop).toBe(0);
        press(' ');
        expect(edits).toEqual([tick('1', true), tick('1', false)]);
    });

    it('counts as out of view behind the aggregate footer', () => {
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 27 });
        show({
            rowHeight: 24,
            columns: [{ field: 'name', aggregate: 'count' }, { field: 'on', type: 'boolean', editable: true }]
        }, many);
        click(checkbox(10));   // drawn from 240 to 264; the footer covers the view from 245
        press('ArrowDown');    // 264 to 288
        expect(grid().scrollTop).toBe(288 - (300 - 28 - 27));
        scrollTo(0);
        press(' ');
        expect(edits).toEqual([tick('11', true)]);
        expect(grid().scrollTop).toBeGreaterThan(0);
        press(' ');
        expect(edits).toEqual([tick('11', true), tick('12', true)]);
    });

    it('leaves the focus on the grid, so the keys keep working', () => {
        show({}, many);
        click(checkbox(0));
        scrollTo(3200);
        expect(document.activeElement).toBe(grid());
    });
});

describe('a highlighted text cell that scrolled out of view (#400)', () => {
    it('is only shown by Space, which may be meant to page down', () => {
        show({}, many);
        click(cell(0, 0));
        scrollTo(3200);
        press(' ');
        expect(editor()).toBeNull();
        expect(grid().scrollTop).toBe(0);
        press(' ', { repeat: true });   // still held
        expect(editor()).toBeNull();
        press('Enter');
        expect((editor() as HTMLInputElement).value).toBe('n1');
        press('Enter');
        expect(edits).toEqual([]);
    });

    const wide = {
        columns: [
            { field: 'id', width: 100, pinned: true }, { field: 'name', width: 600, editable: true },
            { field: 'on', type: 'boolean', width: 100, editable: true }
        ]
    };

    it('counts a column that is scrolled out sideways too', () => {
        show(wide);
        click(cell(0, 1));
        grid().scrollLeft = 650;   // the column ends at 700, and the pinned one covers up to 750
        press(' ');
        expect(editor()).toBeNull();
        expect(grid().scrollLeft).toBe(0);
        click(cell(0, 2).querySelector('input') as HTMLElement);   // starts at 700, the view ends at 400
        press(' ');
        expect(edits).toEqual([{ ...tick('1', true) }]);
        expect(grid().scrollLeft).toBe(400);
    });

    it('does not move the grid on a double-click', () => {
        show(wide);
        click(cell(0, 1));
        grid().scrollLeft = 240;
        act(() => { Simulate.doubleClick(cell(0, 1)); });
        expect(editor()).not.toBeNull();
        expect(grid().scrollLeft).toBe(240);
    });

    it('counts a cell with only a sliver showing', () => {
        show({}, many);
        click(cell(0, 0));
        scrollTo(30);   // 2 of the 32 px left
        press(' ');
        expect(editor()).toBeNull();
        expect(grid().scrollTop).toBe(0);
        scrollTo(10);   // most of the row shows: edit it, in full view
        press('x');
        expect((editor() as HTMLInputElement).value).toBe('x');
        expect(grid().scrollTop).toBe(0);
    });

    it('still ticks when pinned columns leave no room to show the checkbox', () => {
        show({ columns: [{ field: 'name', width: 500, pinned: true }, { field: 'on', type: 'boolean', width: 100, editable: true }] });
        click(cell(0, 0));
        press('ArrowRight');
        press(' ');
        expect(edits).toEqual([tick('1', true)]);
    });

    it('shows the start of a column wider than the view', () => {
        show({ columns: [{ field: 'on', type: 'boolean', width: 300 }, { field: 'name', width: 600, editable: true }] });
        click(cell(0, 0));
        press('ArrowRight');
        expect(grid().scrollLeft).toBe(300);
    });

    it.each([['x', 'x'], ['Enter', 'n1'], ['F2', 'n1']])('is shown with its editor focused by %s', (key, draft) => {
        show({}, many);
        click(cell(0, 0));
        scrollTo(3200);
        press(key);
        expect(grid().scrollTop).toBe(0);
        expect((editor() as HTMLInputElement).value).toBe(draft);
        expect(document.activeElement).toBe(editor());
    });
});
