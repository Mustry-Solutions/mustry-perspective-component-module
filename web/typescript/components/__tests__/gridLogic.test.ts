import {
    GridColumn, MIN_COL_PX, OVERSCAN_ROWS, keyResizeWidth, widthsByField, withColumnWidths,
    cellText, columnLayout, gridIsEmpty, visibleRowRange
} from '../grid/gridLogic';
import { mapGridProps } from '../grid/gridProps';
import { stubReader } from './_stubReader';

const col = (field: string, over: Partial<GridColumn> = {}): GridColumn =>
    ({ field, header: '', width: 100, pinned: false, align: 'left', type: 'text', decimals: -1, cellStyles: [], editable: true, required: false, pattern: '', options: [], aggregate: '', ...over });

describe('visibleRowRange (row virtualization window)', () => {
    it('windows the visible rows plus overscan', () => {
        // 32px rows, viewport 320px, scrolled to row 100
        const r = visibleRowRange(3200, 320, 32, 10000);
        expect(r.first).toBe(100 - OVERSCAN_ROWS);
        expect(r.last).toBe(110 + OVERSCAN_ROWS);
    });

    it('clamps at both ends', () => {
        expect(visibleRowRange(0, 320, 32, 10000).first).toBe(0);
        const r = visibleRowRange(10000 * 32, 320, 32, 10000);
        expect(r.last).toBe(9999);
    });

    it('is empty for no rows or an unmeasured viewport', () => {
        expect(visibleRowRange(0, 320, 32, 0).last).toBeLessThan(0);
        expect(visibleRowRange(0, 0, 32, 100).last).toBeLessThan(0);
    });

    it('stale scrollTop beyond a shrunk view renders the tail, never nothing', () => {
        // filtered from 50k to 100 rows while scrolled to row ~25,000
        const r = visibleRowRange(800000, 320, 32, 100);
        expect(r.first).toBeLessThanOrEqual(r.last);
        expect(r.last).toBe(99);
        expect(r.first).toBe(99);   // clamped into the dataset
    });

    it('fractional scroll positions still cover the viewport', () => {
        const r = visibleRowRange(1000, 500, 32, 10000);
        expect(r.first * 32).toBeLessThanOrEqual(1000);
        expect((r.last + 1) * 32).toBeGreaterThanOrEqual(1500);
    });
});

describe('columnLayout (frozen block + scrolling block)', () => {
    it('packs pinned columns left with cumulative sticky offsets', () => {
        const l = columnLayout([col('a', { pinned: true, width: 80 }), col('b'), col('c', { pinned: true, width: 60 })]);
        expect(l.pinned.map((c) => c.col.field)).toEqual(['a', 'c']);
        expect(l.pinned.map((c) => c.left)).toEqual([0, 80]);
        expect(l.pinnedWidth).toBe(140);
        expect(l.scrolling.map((c) => c.col.field)).toEqual(['b']);
        expect(l.totalWidth).toBe(240);
    });

    it('handles the no-pinned and all-pinned cases', () => {
        expect(columnLayout([col('a'), col('b')]).pinnedWidth).toBe(0);
        const all = columnLayout([col('a', { pinned: true }), col('b', { pinned: true })]);
        expect(all.scrolling).toEqual([]);
        expect(all.totalWidth).toBe(all.pinnedWidth);
    });
});

describe('cellText', () => {
    it('renders raw values, blanks null/undefined, stringifies objects', () => {
        expect(cellText('x')).toBe('x');
        expect(cellText(0)).toBe('0');
        expect(cellText(false)).toBe('false');
        expect(cellText(null)).toBe('');
        expect(cellText(undefined)).toBe('');
        expect(cellText({ a: 1 })).toBe('{"a":1}');
    });
});

describe('gridIsEmpty', () => {
    it('empty only when no rows and not loading', () => {
        expect(gridIsEmpty(false, [])).toBe(true);
        expect(gridIsEmpty(true, [])).toBe(false);
        expect(gridIsEmpty(false, [{}])).toBe(false);
    });
});

describe('mapGridProps', () => {
    it('validates columns: drops empty fields, clamps width, defaults align', () => {
        const p = mapGridProps(stubReader({
            config: {
                columns: [
                    { field: 'wo', header: 'Order', width: 90, pinned: true },
                    { field: '', header: 'ghost' },
                    { field: 'qty', width: 10, align: 'right' },
                    { field: 'weird', align: 'diagonal' }
                ]
            }
        }));
        expect(p.columns.map((c) => c.field)).toEqual(['wo', 'qty', 'weird']);
        expect(p.columns[0].pinned).toBe(true);
        expect(p.columns[1].width).toBe(120);        // under-minimum -> default
        expect(p.columns[1].align).toBe('right');
        expect(p.columns[2].align).toBe('left');     // invalid -> left
    });

    it('clamps rowHeight and filters non-object rows', () => {
        const p = mapGridProps(stubReader({
            config: { rowHeight: 500 },
            data: { rows: [{ a: 1 }, null, 'nope', { b: 2 }] }
        }));
        expect(p.rowHeight).toBe(80);
        expect(p.rows.length).toBe(2);
    });

    it('labels follow the locale pack; emptyMessage default localizes downstream', () => {
        const p = mapGridProps(stubReader({ config: { locale: 'fr' } }));
        expect(p.labels.noRows).toBe('Aucune ligne');
        expect(p.emptyMessage).toBe('No rows');
    });
});

import {
    GridSort, compareValues, gridToCsv, nextSelection, nextSort, quickFilterRows, sortRows
} from '../grid/gridLogic';
import { csvCell } from '../../shared/csv';

describe('nextSort (header-click cycle)', () => {
    it('cycles asc -> desc -> off per column, restarts on a new column', () => {
        const off: GridSort = { field: '', dir: '' };
        const asc = nextSort(off, 'qty');
        expect(asc).toEqual({ field: 'qty', dir: 'asc' });
        const desc = nextSort(asc, 'qty');
        expect(desc).toEqual({ field: 'qty', dir: 'desc' });
        expect(nextSort(desc, 'qty')).toEqual({ field: '', dir: '' });
        expect(nextSort(desc, 'wo')).toEqual({ field: 'wo', dir: 'asc' });
    });
});

describe('sortRows / compareValues', () => {
    const rows = [
        { n: 10, s: 'b' }, { n: 2, s: 'A' }, { n: null, s: 'c' }, { n: 30, s: '' }
    ] as Array<Record<string, unknown>>;

    it('sorts numerically (numeric strings too) and textually case-insensitive', () => {
        expect(sortRows(rows, { field: 'n', dir: 'asc' }).map((r) => r.n)).toEqual([2, 10, 30, null]);
        expect(sortRows(rows, { field: 's', dir: 'asc' }).map((r) => r.s)).toEqual(['A', 'b', 'c', '']);
        expect(compareValues('9', '10')).toBeLessThan(0);   // numeric strings compare as numbers
    });

    it('empties sort last in BOTH directions; input order kept on ties; no mutation', () => {
        expect(sortRows(rows, { field: 'n', dir: 'desc' }).map((r) => r.n)).toEqual([30, 10, 2, null]);
        expect(rows[0].n).toBe(10);   // untouched (bound prop)
        expect(sortRows(rows, { field: '', dir: '' })).toBe(rows);
    });

    // #133: numbers before text, text in natural order — one total order, so
    // the result no longer depends on the order rows arrive in.
    const codes = ['10', '9', '1a', '100', '20A', '2', 'B7'];
    const permutations = (xs: string[]): string[][] => xs.length <= 1 ? [xs]
        : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));

    it('mixed number/text sorts to one order regardless of input order', () => {
        const orders = new Set(permutations(codes).map((p) =>
            sortRows(p.map((c) => ({ c })), { field: 'c', dir: 'asc' }).map((r) => r.c).join(',')));
        expect([...orders]).toEqual(['2,9,10,100,1a,20A,B7']);
    });

    it('numbers precede text; text is case-insensitive with natural digit order', () => {
        expect(compareValues(1e9, 'a')).toBeLessThan(0);
        expect(compareValues('a', -5)).toBeGreaterThan(0);
        expect(compareValues('-1.5', '1')).toBeLessThan(0);   // still numeric, sign + decimals
        expect(compareValues('B7', 'b10')).toBeLessThan(0);
        expect(compareValues('lot', 'LOT')).toBe(0);
        const desc = sortRows(['x', 3, null, '12'].map((c) => ({ c })), { field: 'c', dir: 'desc' });
        expect(desc.map((r) => r.c)).toEqual(['x', '12', 3, null]);   // desc reverses groups; empties still last
    });
});

describe('quickFilterRows', () => {
    const cols = [col('a'), col('b')];
    const rows = [{ a: 'Widget', b: 1 }, { a: 'Gasket', b: 22 }] as Array<Record<string, unknown>>;

    it('contains-matches any configured column, case-insensitive; blank = all', () => {
        expect(quickFilterRows(rows, cols, 'widg').length).toBe(1);
        expect(quickFilterRows(rows, cols, '22').length).toBe(1);
        expect(quickFilterRows(rows, cols, '  ')).toBe(rows);
        expect(quickFilterRows(rows, cols, 'zzz').length).toBe(0);
    });
});

describe('nextSelection', () => {
    const ids = ['r1', 'r2', 'r3', 'r4', 'r5'];

    it("mode 'none' never selects; 'single' replaces and click-again clears", () => {
        expect(nextSelection([], 'r1', 'none', { toggle: false, range: false }, ids, '')).toEqual([]);
        expect(nextSelection([], 'r1', 'single', { toggle: false, range: false }, ids, '')).toEqual(['r1']);
        expect(nextSelection(['r1'], 'r1', 'single', { toggle: false, range: false }, ids, '')).toEqual([]);
    });

    it("'multi': plain click replaces, ctrl toggles, shift ranges over the view order", () => {
        expect(nextSelection(['r1', 'r2'], 'r4', 'multi', { toggle: false, range: false }, ids, 'r1')).toEqual(['r4']);
        expect(nextSelection(['r1'], 'r3', 'multi', { toggle: true, range: false }, ids, 'r1')).toEqual(['r1', 'r3']);
        expect(nextSelection(['r1', 'r3'], 'r3', 'multi', { toggle: true, range: false }, ids, 'r1')).toEqual(['r1']);
        expect(nextSelection(['r4'], 'r2', 'multi', { toggle: false, range: true }, ids, 'r4')).toEqual(['r2', 'r3', 'r4']);
    });

    it('shift without a valid anchor falls back to a plain click', () => {
        expect(nextSelection([], 'r2', 'multi', { toggle: false, range: true }, ids, 'gone')).toEqual(['r2']);
    });
});

describe('gridToCsv', () => {
    it('exports headers (falling back to field) + injection-guarded cells, CRLF', () => {
        const cols = [col('wo', { header: 'Order' }), col('note')];
        const csv = gridToCsv(cols, [{ wo: 'WO-1', note: '=SUM(A1)' }], csvCell);
        const lines = csv.split('\r\n');
        expect(lines[0]).toBe('Order,note');
        expect(lines[1]).toContain("'=SUM(A1)");   // formula-injection guard
    });
});

import {
    CellStyleRule, ColumnLayoutState,
    effectiveColumns, formatCell, matchStyle, reorderFields
} from '../grid/gridLogic';

const LAYOUT0: ColumnLayoutState = { widths: {}, order: [], hidden: [] };

describe('effectiveColumns (two-way layout over config)', () => {
    const cols = [col('a', { width: 100 }), col('b', { width: 100 }), col('c', { width: 100 })];

    it('applies hidden, order and width overrides without touching config', () => {
        const out = effectiveColumns(cols, { widths: { c: 55 }, order: ['c', 'a'], hidden: ['b'] });
        expect(out.map((c) => c.field)).toEqual(['c', 'a']);
        expect(out[0].width).toBe(55);
        expect(cols[2].width).toBe(100);   // config untouched
    });

    it('clamps width overrides and keeps unlisted fields in config position', () => {
        const out = effectiveColumns(cols, { widths: { a: 5 }, order: ['b'], hidden: [] });
        expect(out.map((c) => c.field)).toEqual(['b', 'a', 'c']);
        expect(out[1].width).toBe(40);     // MIN_COL_PX
        expect(effectiveColumns(cols, LAYOUT0)).toEqual(cols);
    });

    // #127: cell positions are display indexes, so this order must match the render.
    it('puts pinned columns first, in display order', () => {
        const cfg = [col('name'), col('id', { pinned: true })];
        expect(effectiveColumns(cfg, LAYOUT0).map((c) => c.field)).toEqual(['id', 'name']);
        const grid = [col('wo', { pinned: true }), col('product'), col('qty')];
        const out = effectiveColumns(grid, { widths: {}, order: ['qty', 'wo', 'product'], hidden: [] });
        expect(out.map((c) => c.field)).toEqual(['wo', 'qty', 'product']);
        const laid = columnLayout(out);
        expect([...laid.pinned, ...laid.scrolling].map((lc) => lc.col.field)).toEqual(out.map((c) => c.field));
    });
});

describe('reorderFields', () => {
    it('moves from onto to, over the visible sequence', () => {
        expect(reorderFields(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
        expect(reorderFields(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
        expect(reorderFields(['a', 'b'], 'a', 'missing')).toEqual(['a', 'b']);
    });
});

describe('formatCell (typed display text)', () => {
    it('numbers: locale grouping + fixed decimals; junk falls back to raw', () => {
        expect(formatCell(1234.5, col('n', { type: 'number', decimals: 2 }), 'en')).toBe('1,234.50');
        expect(formatCell('1234.5', col('n', { type: 'number', decimals: -1 }), 'en')).toBe('1,234.5');
        expect(formatCell('n/a', col('n', { type: 'number', decimals: 0 }), 'en')).toBe('n/a');
    });

    it('dates: ISO date-only stays on its wall date (no TZ shift); junk falls back', () => {
        expect(formatCell('2026-07-06', col('d', { type: 'date' }), 'en')).toBe('Jul 6, 2026');
        expect(formatCell('not a date', col('d', { type: 'date' }), 'en')).toBe('not a date');
    });

    it('booleans render check/dash; empties render blank', () => {
        expect(formatCell(true, col('b', { type: 'boolean' }), 'en')).toBe('✓');
        expect(formatCell(false, col('b', { type: 'boolean' }), 'en')).toBe('—');
        expect(formatCell(null, col('b', { type: 'boolean' }), 'en')).toBe('');
    });
});

describe('matchStyle (first matching rule wins)', () => {
    const rules: CellStyleRule[] = [
        { equals: 'urgent', color: 'red' },
        { gt: 900, background: 'gold' },
        { contains: 'hold', color: 'orange' }
    ];

    it('equals / numeric band / contains, in rule order', () => {
        expect(matchStyle('urgent', rules)?.color).toBe('red');
        expect(matchStyle(950, rules)?.background).toBe('gold');
        expect(matchStyle('on hold', rules)?.color).toBe('orange');
        expect(matchStyle('normal', rules)).toBeNull();
    });

    it('gt+lt combine as a band', () => {
        const band: CellStyleRule[] = [{ gt: 10, lt: 20, background: 'x' }];
        expect(matchStyle(15, band)).not.toBeNull();
        expect(matchStyle(25, band)).toBeNull();
    });
});

import { editDraft, nextCell, parseLocaleNumber, validateCell } from '../grid/gridLogic';

describe('validateCell (parse + validate per column type)', () => {
    it('numbers: parses (decimal comma too), enforces min/max, types the commit', () => {
        const qty = col('q', { type: 'number', min: 0, max: 999, required: true });
        expect(validateCell('42', qty)).toEqual({ value: 42, error: null });
        expect(validateCell('4,5', qty, 'de')).toEqual({ value: 4.5, error: null });
        expect(validateCell('abc', qty).error).toBe('number');
        expect(validateCell('-1', qty).error).toBe('min');
        expect(validateCell('1000', qty).error).toBe('max');
        expect(validateCell('', qty).error).toBe('required');
    });

    it('required only blocks empties; optional empties commit as empty', () => {
        expect(validateCell('', col('t')).error).toBeNull();
    });

    it('pattern gates text; a broken authored regex never blocks the operator', () => {
        expect(validateCell('WO-1', col('t', { pattern: '^WO-\\d+$' })).error).toBeNull();
        expect(validateCell('nope', col('t', { pattern: '^WO-\\d+$' })).error).toBe('pattern');
        expect(validateCell('x', col('t', { pattern: '[' })).error).toBeNull();
    });

    it('options restrict the value; booleans always commit a real boolean', () => {
        const sel = col('s', { options: [{ value: 'a', label: 'A' }] });
        expect(validateCell('a', sel).error).toBeNull();
        expect(validateCell('z', sel).error).toBe('option');
        expect(validateCell('true', col('b', { type: 'boolean' }))).toEqual({ value: true, error: null });
    });
});

describe('parseLocaleNumber (#131: thousands separators are not decimal points)', () => {
    it('reads the locale group separator as grouping, never as a decimal', () => {
        expect(parseLocaleNumber('1,234', 'en')).toBe(1234);
        expect(parseLocaleNumber('1,234,567.25', 'en')).toBe(1234567.25);
        expect(parseLocaleNumber('12,34,567', 'en-IN')).toBe(1234567);
        expect(parseLocaleNumber('1.234', 'de')).toBe(1234);
        expect(parseLocaleNumber('1.234.567,5', 'de')).toBe(1234567.5);
        expect(parseLocaleNumber('1 234,5', 'fr')).toBe(1234.5);
        expect(parseLocaleNumber('1 234,5', 'fr')).toBe(1234.5);
        expect(parseLocaleNumber('1’234.5', 'de-CH')).toBe(1234.5);
        expect(parseLocaleNumber("1'234.5", 'de-CH')).toBe(1234.5);
    });

    it('round-trips the grid\'s own formatted output', () => {
        const n = col('n', { type: 'number', decimals: 2 });
        for (const loc of ['en', 'de', 'fr', 'nl', 'de-CH', 'en-IN']) {
            expect(parseLocaleNumber(formatCell(1234567.89, n, loc), loc)).toBe(1234567.89);
        }
    });

    it('accepts the other separator as a decimal only when it cannot be a group', () => {
        expect(parseLocaleNumber('1.5', 'fr')).toBe(1.5);
        expect(parseLocaleNumber('0.25', 'nl')).toBeNaN();     // '.' is nl's group
        expect(parseLocaleNumber('1.234', 'fr')).toBeNaN();    // thousands or decimal?
        expect(parseLocaleNumber('1,5', 'en')).toBeNaN();      // malformed grouping
    });

    it('accepts two-digit (Indian) grouping only in locales that group that way', () => {
        expect(parseLocaleNumber('1,23,456', 'en')).toBeNaN();
        expect(parseLocaleNumber('1.23.456', 'de')).toBeNaN();
        expect(parseLocaleNumber('1,23,456', 'en-IN')).toBe(123456);
        expect(parseLocaleNumber('1,234,567', 'en-IN')).toBe(1234567);
        expect(parseLocaleNumber('123,45,678', 'en-IN')).toBeNaN();
    });

    it('rejects malformed input rather than guessing', () => {
        expect(parseLocaleNumber('1,23,4', 'en')).toBeNaN();
        expect(parseLocaleNumber('1.2.3', 'en')).toBeNaN();
        expect(parseLocaleNumber('1,234.5,6', 'en')).toBeNaN();
        expect(parseLocaleNumber('1,234,5', 'de')).toBeNaN();
        expect(parseLocaleNumber('abc', 'en')).toBeNaN();
        expect(parseLocaleNumber('', 'en')).toBeNaN();
        expect(parseLocaleNumber('-', 'en')).toBeNaN();
    });

    it('keeps signs, bare fractions and exponent notation', () => {
        expect(parseLocaleNumber('-1,234.5', 'en')).toBe(-1234.5);
        expect(parseLocaleNumber('−1.234,5', 'de')).toBe(-1234.5);
        expect(parseLocaleNumber('+7', 'en')).toBe(7);
        expect(parseLocaleNumber('.5', 'en')).toBe(0.5);
        expect(parseLocaleNumber(',5', 'de')).toBe(0.5);
        expect(parseLocaleNumber('1e3', 'de')).toBe(1000);
    });

    it('number options are authored values: matched and committed as written in every locale', () => {
        const opt = col('n', { type: 'number', options: [{ value: '1.5', label: 'A' }, { value: '2.5', label: 'B' }] });
        expect(editDraft(1.5, opt, 'de')).toBe('1.5');
        expect(validateCell(editDraft(1.5, opt, 'de'), opt, 'de')).toEqual({ value: 1.5, error: null });
        expect(validateCell('2.5', opt, 'de')).toEqual({ value: 2.5, error: null });
        expect(validateCell('2,5', opt, 'de').error).toBe('option');
    });

    it('validateCell commits the locale reading, not 1000x too small', () => {
        const n = col('n', { type: 'number' });
        expect(validateCell('1,234', n, 'en')).toEqual({ value: 1234, error: null });
        expect(validateCell('1.234', n, 'fr').error).toBe('number');
    });
});

import { editErrorText, numberExample } from '../grid/gridLogic';
import { EN_GRID_LABELS, gridLabelBase } from '../../shared/labelPacks';

describe('numberExample (#174: the errNumber hint shows the expected format)', () => {
    it('formats like the grid displays: one decimal by default, the column decimals when set', () => {
        expect(numberExample(col('n', { type: 'number' }), 'en')).toBe('1,234.5');
        expect(numberExample(col('n', { type: 'number' }), 'de')).toBe('1.234,5');
        expect(numberExample(col('n', { type: 'number', decimals: 2 }), 'en')).toBe('1,234.50');
        expect(numberExample(col('n', { type: 'number', decimals: 0 }), 'en')).toBe('1,234');
        expect(numberExample(col('n', { type: 'number', decimals: 0 }), 'de')).toBe('1.234');
    });

    it('parses back with the grid\'s own number parser in every bundled locale', () => {
        for (const loc of ['en', 'fr', 'de', 'es', 'nl', 'it', 'pt']) {
            for (const [decimals, expected] of [[-1, 1234.5], [0, 1234], [2, 1234.5], [6, 1234.5]]) {
                const c = col('n', { type: 'number', decimals });
                const example = numberExample(c, loc);
                expect([loc, decimals, parseLocaleNumber(example, loc)]).toEqual([loc, decimals, expected]);
                expect(validateCell(example, c, loc)).toEqual({ value: expected, error: null });
            }
        }
    });
});

describe('editErrorText (localized validation message)', () => {
    const num = col('n', { type: 'number', min: 0, max: 10 });

    it('fills {example} in every bundled errNumber text', () => {
        expect(editErrorText('number', num, gridLabelBase('en'), 'en')).toBe('Must be a number, like 1,234.5');
        expect(editErrorText('number', num, gridLabelBase('de'), 'de')).toBe('Muss eine Zahl sein, z. B. 1.234,5');
        expect(editErrorText('number', col('n', { type: 'number', decimals: 0 }), gridLabelBase('en'), 'en'))
            .toBe('Must be a number, like 1,234');
        for (const loc of ['en', 'fr', 'de', 'es', 'nl', 'it', 'pt']) {
            const text = editErrorText('number', num, gridLabelBase(loc), loc);
            expect(text).not.toContain('{example}');
            expect(text).toContain(numberExample(num, loc));
        }
    });

    it('leaves an author override without {example} unchanged', () => {
        const labels = { ...EN_GRID_LABELS, errNumber: 'Numbers only' };
        expect(editErrorText('number', num, labels, 'en')).toBe('Numbers only');
    });

    it('still fills {min}/{max} and maps the other errors', () => {
        const L = gridLabelBase('en');
        expect(editErrorText('min', num, L, 'en')).toBe('Must be at least 0');
        expect(editErrorText('max', num, L, 'en')).toBe('Must be at most 10');
        expect(editErrorText('required', num, L, 'en')).toBe(L.errRequired);
        expect(editErrorText(null, num, L, 'en')).toBe('');
    });
});

describe('editDraft', () => {
    it('edits the RAW value, not the localized rendering', () => {
        expect(editDraft(1234.5, col('n', { type: 'number' }), 'en')).toBe('1234.5');
        expect(editDraft('2026-07-06', col('d', { type: 'date' }))).toBe('2026-07-06');
        expect(editDraft(null, col('t'))).toBe('');
    });

    it('uses the locale decimal so an unchanged draft reads back to the same value', () => {
        const n = col('n', { type: 'number' });
        expect(editDraft(1234.5, n, 'de')).toBe('1234,5');
        expect(editDraft('1234.5', n, 'de')).toBe('1234,5');
        expect(editDraft('n/a', n, 'de')).toBe('n/a');
        for (const loc of ['en', 'de', 'fr', 'nl', 'de-CH']) {
            for (const v of [1.234, 1234.5, -0.5, 1e21, 42]) {
                expect(validateCell(editDraft(v, n, loc), n, loc).value).toBe(v);
            }
        }
    });
});

describe('nextCell (keyboard grid navigation)', () => {
    it('arrows move and clamp; Tab wraps to the next row', () => {
        expect(nextCell({ row: 0, col: 0 }, 'ArrowUp', 10, 5)).toEqual({ row: 0, col: 0 });
        expect(nextCell({ row: 3, col: 2 }, 'ArrowDown', 10, 5)).toEqual({ row: 4, col: 2 });
        expect(nextCell({ row: 3, col: 4 }, 'Tab', 10, 5)).toEqual({ row: 4, col: 0 });
        expect(nextCell({ row: 4, col: 0 }, 'ShiftTab', 10, 5)).toEqual({ row: 3, col: 4 });
        expect(nextCell({ row: 9, col: 1 }, 'Enter', 10, 5)).toEqual({ row: 9, col: 1 });
        expect(nextCell({ row: 0, col: 3 }, 'Home', 10, 5)).toEqual({ row: 0, col: 0 });
    });
});

import {
    aggregateValue, batchPayload, locateCell, parsePasteMatrix, pastePlan, pendingKey, parsePendingKey,
    rowWithPending, settlePending, unusableIdWarning, unusableRowIds
} from '../grid/gridLogic';

describe('batchPayload (Save in batch mode)', () => {
    const rows = [{ id: 'r1', a: 1, b: 'x' }, { id: 'r2', a: 2, b: 'y' }] as Array<Record<string, unknown>>;

    it('builds per-cell edits and fully-patched changed rows', () => {
        const { edits, rows: changed } = batchPayload(
            { [pendingKey('r1', 'a')]: 9, [pendingKey('r1', 'b')]: 'z', [pendingKey('r2', 'a')]: 5 }, rows, 'id');
        expect(edits).toHaveLength(3);
        expect(edits.find((e) => e.rowId === 'r1' && e.field === 'a')).toEqual(
            { rowId: 'r1', field: 'a', oldValue: 1, newValue: 9 });
        const r1 = changed.find((r) => r.id === 'r1');
        expect(r1).toEqual({ id: 'r1', a: 9, b: 'z' });   // both pendings applied
        expect(changed).toHaveLength(2);
    });

    it('drops pendings whose row left the dataset', () => {
        expect(batchPayload({ [pendingKey('gone', 'a')]: 1 }, rows, 'id').edits).toHaveLength(0);
    });

    it('keeps ids and fields that contain the old :: separator apart (#130)', () => {
        const odd = [{ id: 'Line1::Filler', a: 1 }] as Array<Record<string, unknown>>;
        const { edits } = batchPayload({ [pendingKey('Line1::Filler', 'a')]: 2 }, odd, 'id');
        expect(edits).toEqual([{ rowId: 'Line1::Filler', field: 'a', oldValue: 1, newValue: 2 }]);
        expect(parsePendingKey(pendingKey('a::b', 'c::d'))).toEqual({ rowId: 'a::b', field: 'c::d' });
    });
});

describe('rowWithPending (#129: the onCellEdit row carries every pending edit)', () => {
    it('applies all pending values of that row and none of the others', () => {
        const pending = { [pendingKey('r1', 'a')]: 9, [pendingKey('r1', 'b')]: 'z', [pendingKey('r2', 'a')]: 5 };
        expect(rowWithPending({ id: 'r1', a: 1, b: 'x', c: true }, 'r1', pending))
            .toEqual({ id: 'r1', a: 9, b: 'z', c: true });
        expect(rowWithPending({ id: 'r3', a: 1 }, 'r3', pending)).toEqual({ id: 'r3', a: 1 });
    });
});

describe('unusableRowIds (#130: rows the grid cannot address safely)', () => {
    it('flags a missing id and every duplicated id', () => {
        const rows = [{ id: 'a' }, { ID: 'b' }, { id: 'c' }, { id: 'c' }, { id: null }, { id: 7 }];
        expect(Array.from(unusableRowIds(rows, 'id')).sort()).toEqual(['', 'c']);
    });

    it('is empty when every row has its own id', () => {
        expect(unusableRowIds([{ id: 1 }, { id: 2 }], 'id').size).toBe(0);
    });

    it('flags every row when idField matches no key (case matters)', () => {
        const ids = unusableRowIds([{ ID: 1 }, { ID: 2 }], 'id');
        expect(ids.has('')).toBe(true);
    });
});

describe('locateCell (#128: an open editor follows its row, not its index)', () => {
    const cols = [col('wo'), col('qty')];
    const none = new Set<string>();

    it('finds the cell at its current position', () => {
        expect(locateCell(['n', 'a', 'b'], cols, 'b', 'qty', none)).toEqual({ row: 2, col: 1 });
    });

    it('returns null when the row or the column is gone', () => {
        expect(locateCell(['a'], cols, 'b', 'qty', none)).toBeNull();
        expect(locateCell(['b'], cols, 'b', 'notes', none)).toBeNull();
    });

    it('returns null once a rebind gives another row the same id', () => {
        const ids = ['a', 'b', 'a'];
        expect(locateCell(ids, cols, 'a', 'qty', unusableRowIds(ids.map((id) => ({ id })), 'id'))).toBeNull();
    });
});

describe('unusableIdWarning', () => {
    it('names missing and duplicate ids', () => {
        const msg = unusableIdWarning(new Set(['', 'c']), 'id', true);
        expect(msg).toContain('rows without a "id" value');
        expect(msg).toContain('rows with duplicate ids (c)');
    });

    it('stays quiet when there is nothing wrong or the grid never acts on ids', () => {
        expect(unusableIdWarning(new Set(), 'id', true)).toBe('');
        expect(unusableIdWarning(new Set(['']), 'id', false)).toBe('');
    });
});

describe('settlePending (which pending edits a data.rows update clears)', () => {
    const k = pendingKey('r1', 'a');

    it('clears an edit once the bound value matches it', () => {
        expect(settlePending({ [k]: 9 }, { [k]: '1' }, [{ id: 'r1', a: 9 }], 'id')).toEqual({});
    });

    it('keeps an edit while the bound value is unchanged', () => {
        expect(settlePending({ [k]: 9 }, { [k]: '1' }, [{ id: 'r1', a: 1 }], 'id')).toBeNull();
    });

    // Kept, the entry would attach to a later record reusing the id and ride
    // along in that record's next onCellEdit row (#216).
    it('clears an edit once its row has left data.rows', () => {
        expect(settlePending({ [k]: 9 }, { [k]: '1' }, [{ id: 'r2', a: 1 }], 'id')).toEqual({});
        expect(settlePending({ [k]: 9 }, { [k]: '1' }, [], 'id')).toEqual({});
    });

    it('keeps the other rows\' edits when one row leaves', () => {
        const kb = pendingKey('r2', 'a');
        expect(settlePending({ [k]: 9, [kb]: 5 }, { [k]: '1', [kb]: '2' }, [{ id: 'r2', a: 2 }], 'id'))
            .toEqual({ [kb]: 5 });
    });

    // A rejected or normalized write-back would otherwise leave the stale value
    // pending, shown, and re-sent in the next onCellEdit row.
    it('clears an edit when the author stored something else', () => {
        const next = settlePending({ [k]: 9, [pendingKey('r1', 'b')]: 'z' }, { [k]: '1', [pendingKey('r1', 'b')]: 'x' },
            [{ id: 'r1', a: 3, b: 'x' }], 'id');
        expect(next).toEqual({ [pendingKey('r1', 'b')]: 'z' });
    });
});

describe('parsePasteMatrix / pastePlan (Excel range paste)', () => {
    it('parses TSV with CRLF and a trailing newline', () => {
        expect(parsePasteMatrix('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']]);
        expect(parsePasteMatrix('single')).toEqual([['single']]);
    });

    it('maps from the focused cell, skips non-editable columns, clamps at edges', () => {
        const cols = [col('a'), col('b', { editable: false }), col('c')];
        const plan = pastePlan([['1', '2', '3'], ['4', '5', '6']], { row: 8, col: 0 }, cols, 10);
        // column b dropped; row 9 is the last row (rowCount 10)
        expect(plan).toEqual([
            { row: 8, col: 0, draft: '1' }, { row: 8, col: 2, draft: '3' },
            { row: 9, col: 0, draft: '4' }, { row: 9, col: 2, draft: '6' }
        ]);
        expect(pastePlan([['x']], { row: 9, col: 2 }, cols, 10)).toEqual([{ row: 9, col: 2, draft: 'x' }]);
    });
});

describe('aggregateValue (footer)', () => {
    const rows = [{ q: 10 }, { q: '20' }, { q: 'junk' }, { q: null }] as Array<Record<string, unknown>>;

    it('sum/avg/min/max over numeric cells only; count counts non-empty', () => {
        expect(aggregateValue(rows, col('q', { aggregate: 'sum' }))).toBe(30);
        expect(aggregateValue(rows, col('q', { aggregate: 'avg' }))).toBe(15);
        expect(aggregateValue(rows, col('q', { aggregate: 'min' }))).toBe(10);
        expect(aggregateValue(rows, col('q', { aggregate: 'count' }))).toBe(3);
        expect(aggregateValue(rows, col('q'))).toBeNull();
        expect(aggregateValue([], col('q', { aggregate: 'sum' }))).toBeNull();
    });
});

describe('keyResizeWidth (#91)', () => {
    const none = { shift: false, alt: false, ctrl: false, meta: false };
    it('steps 10 px, or 50 with Shift, and Home goes to the minimum', () => {
        expect(keyResizeWidth(120, 'ArrowRight', none)).toBe(130);
        expect(keyResizeWidth(120, 'ArrowLeft', none)).toBe(110);
        expect(keyResizeWidth(120, 'ArrowRight', { ...none, shift: true })).toBe(170);
        expect(keyResizeWidth(120, 'Home', none)).toBe(MIN_COL_PX);
    });
    it('clamps to the minimum and to the keyboard maximum, without shrinking a wider drag', () => {
        expect(keyResizeWidth(45, 'ArrowLeft', none)).toBe(MIN_COL_PX);
        expect(keyResizeWidth(1995, 'ArrowRight', none)).toBe(2000);
        expect(keyResizeWidth(2500, 'ArrowRight', none)).toBe(2500);
        expect(keyResizeWidth(2500, 'ArrowLeft', none)).toBe(2490);
    });
    it('leaves other and modified keys to the browser', () => {
        expect(keyResizeWidth(120, 'Enter', none)).toBeNull();
        expect(keyResizeWidth(120, 'ArrowLeft', { ...none, alt: true })).toBeNull();
        expect(keyResizeWidth(120, 'ArrowRight', { ...none, ctrl: true })).toBeNull();
        expect(keyResizeWidth(120, 'ArrowRight', { ...none, meta: true })).toBeNull();
    });
});

describe('column widths in state.columnLayout.widths (#91)', () => {
    it('reads the entries by field and drops unusable ones', () => {
        expect(widthsByField([{ field: 'qty', width: 80 }, { field: '', width: 90 }, { field: 'a', width: 0 },
            { field: 'b', width: 'wide' }, null, { field: 'c', width: '120' }])).toEqual({ qty: 80, c: 120 });
        expect(widthsByField(null)).toEqual({});
    });
    it('sets the changed columns, keeping the others in their order', () => {
        expect(withColumnWidths({ a: 100, qty: 80, b: 60 }, { qty: 90 }))
            .toEqual([{ field: 'a', width: 100 }, { field: 'qty', width: 90 }, { field: 'b', width: 60 }]);
        expect(withColumnWidths({ a: 100 }, { qty: 80, b: 50 }))
            .toEqual([{ field: 'a', width: 100 }, { field: 'qty', width: 80 }, { field: 'b', width: 50 }]);
    });
});
