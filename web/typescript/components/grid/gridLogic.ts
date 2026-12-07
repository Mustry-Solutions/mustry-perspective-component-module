// Pure geometry/layout logic for the Data Grid — no DOM, no React, fully unit-tested.
// Fixed row height is the contract that keeps virtualization exact (see the schema).

import { GridLabels } from '../../shared/labelPacks';

export type ColumnType = 'text' | 'number' | 'date' | 'datetime' | 'boolean';

/** One conditional-styling rule; the first matching rule wins. */
export interface CellStyleRule {
    equals?: unknown;
    gt?: number;
    lt?: number;
    contains?: string;
    color?: string;
    background?: string;
}

/** One configured column, already validated by gridProps. */
export interface SelectOption {
    value: string;
    label: string;
}

export interface GridColumn {
    field: string;
    header: string;       // '' = fall back to the field name
    width: number;        // px, >= MIN_COL_PX
    pinned: boolean;
    align: 'left' | 'center' | 'right';
    type: ColumnType;
    decimals: number;     // number columns: fixed fraction digits (-1 = as-is)
    cellStyles: CellStyleRule[];
    editable: boolean;    // effective only when config.editable is on
    required: boolean;
    min?: number;         // number columns
    max?: number;
    pattern: string;      // text columns: regex the value must match
    options: SelectOption[];   // non-empty -> dropdown editor restricted to these
    aggregate: '' | 'sum' | 'avg' | 'min' | 'max' | 'count';   // footer aggregate over the view
}

export const MIN_COL_PX = 40;
/** The widest a column gets from the keyboard; a pointer drag has no limit. */
export const MAX_KEY_COL_PX = 2000;

/** The width a key on a column's resize handle asks for, or null when the key
 *  isn't a resize key. Left/Right step 10 px (50 with Shift); Home goes to the
 *  minimum. Modified keys (Alt, Ctrl, Cmd) are left to the browser. */
export function keyResizeWidth(
    width: number, key: string, mods: { shift: boolean; alt: boolean; ctrl: boolean; meta: boolean }
): number | null {
    if (mods.alt || mods.ctrl || mods.meta) {
        return null;
    }
    const step = mods.shift ? 50 : 10;
    const next = key === 'ArrowRight' ? width + step
        : key === 'ArrowLeft' ? width - step
            : key === 'Home' ? MIN_COL_PX
                : null;
    if (next === null) {
        return null;
    }
    return Math.min(Math.max(width, MAX_KEY_COL_PX), Math.max(MIN_COL_PX, next));
}

/** state.columnLayout.widths ([{field, width}]) as field -> px; drops unusable entries. */
export function widthsByField(entries: unknown[] | null | undefined): Record<string, number> {
    const out: Record<string, number> = {};
    (entries || []).forEach((e: any) => {
        const f = String((e && e.field) || '');
        const n = Number(e && e.width);
        if (f && Number.isFinite(n) && n > 0) {
            out[f] = n;
        }
    });
    return out;
}

/** The state.columnLayout.widths value with the `changed` columns' widths applied. */
export function withColumnWidths(
    widths: Record<string, number>, changed: Record<string, number>
): Array<{ field: string; width: number }> {
    const next = { ...widths, ...changed };
    return Object.keys(next).map((f) => ({ field: f, width: next[f] }));
}

export const ROW_H_MIN = 20;
export const ROW_H_MAX = 80;

/** Rows drawn above/below the viewport so scrolling never shows a blank edge. */
export const OVERSCAN_ROWS = 6;

export interface RowRange {
    first: number;   // inclusive
    last: number;    // inclusive; first > last when there are no rows
}

/** The row indexes to render for the current scroll position (with overscan). */
export function visibleRowRange(scrollTop: number, viewportHeight: number, rowHeight: number, rowCount: number): RowRange {
    if (rowCount <= 0 || viewportHeight <= 0) {
        return { first: 0, last: -1 };
    }
    // Clamp BOTH ends into the dataset: scrollTop can be stale-beyond-the-end for
    // a frame when filtering shrinks the view (the browser clamps scrollTop and
    // fires the scroll event asynchronously) — render the tail rather than nothing.
    const first = Math.max(0, Math.min(Math.floor(scrollTop / rowHeight) - OVERSCAN_ROWS, rowCount - 1));
    const last = Math.min(rowCount - 1, Math.ceil((scrollTop + viewportHeight) / rowHeight) + OVERSCAN_ROWS);
    return { first, last: Math.max(first, last) };
}

/** A column with its resolved geometry. Pinned columns carry the sticky `left`
 *  offset (cumulative pinned widths); scrolling columns carry left = -1. */
export interface LaidColumn {
    col: GridColumn;
    width: number;
    left: number;
}

export interface ColumnLayout {
    pinned: LaidColumn[];
    scrolling: LaidColumn[];
    pinnedWidth: number;   // total width of the frozen block
    totalWidth: number;    // full content width (pinned + scrolling)
}

/** Split columns into the frozen block (in config order, packed left) and the
 *  scrolling block, with cumulative sticky offsets for the frozen ones. */
export function columnLayout(columns: GridColumn[]): ColumnLayout {
    const pinned: LaidColumn[] = [];
    const scrolling: LaidColumn[] = [];
    let left = 0;
    for (const col of columns) {
        if (col.pinned) {
            pinned.push({ col, width: col.width, left });
            left += col.width;
        }
    }
    for (const col of columns) {
        if (!col.pinned) {
            scrolling.push({ col, width: col.width, left: -1 });
        }
    }
    const pinnedWidth = left;
    const totalWidth = pinnedWidth + scrolling.reduce((w, c) => w + c.width, 0);
    return { pinned, scrolling, pinnedWidth, totalWidth };
}

/** Cell display text for a raw row value. M0 renders raw values; typed
 *  formatting (number/date/locale) is an M1 concern layered on top of this. */
export function cellText(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }
    if (typeof value === 'object') {
        return JSON.stringify(value);
    }
    return String(value);
}

/** Configured-but-empty (drives the toolbar-less empty badge): no rows and not
 *  mid-fetch (config.loading suppresses it — stale-while-revalidate). */
export function gridIsEmpty(loading: boolean, rows: unknown[]): boolean {
    return !loading && (rows || []).length === 0;
}

// --- M1: sort / quick filter / selection / CSV -----------------------------------

export type SortDir = 'asc' | 'desc' | '';

export interface GridSort {
    field: string;
    dir: SortDir;
}

/** The next sort after clicking a header: asc -> desc -> off (per column). */
export function nextSort(current: GridSort, field: string): GridSort {
    if (current.field !== field || current.dir === '') {
        return { field, dir: 'asc' };
    }
    return current.dir === 'asc' ? { field, dir: 'desc' } : { field: '', dir: '' };
}

// One shared collator: case-insensitive, and digit runs compare by value so part
// / lot codes sort naturally ('B7' < 'B10'). Reused because building one per
// compare is slow on large grids.
const TEXT_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Type-aware compare: numbers (numeric strings too) numerically and ahead of
 *  all text; text case-insensitively with natural digit order; null/undefined/''
 *  sort last in both dirs. Numbers and text are separate groups so the order is
 *  transitive — mixing them pairwise ('10' > '9' > '1a' > '10') made the result
 *  depend on input order (#133). */
export function compareValues(a: unknown, b: unknown): number {
    const aEmpty = a === null || a === undefined || a === '';
    const bEmpty = b === null || b === undefined || b === '';
    if (aEmpty || bEmpty) {
        return aEmpty && bEmpty ? 0 : aEmpty ? 1 : -1;
    }
    const an = typeof a === 'number' ? a : Number(a);
    const bn = typeof b === 'number' ? b : Number(b);
    const aNum = Number.isFinite(an);
    const bNum = Number.isFinite(bn);
    if (aNum && bNum) {
        return an - bn;
    }
    if (aNum !== bNum) {
        return aNum ? -1 : 1;
    }
    return TEXT_COLLATOR.compare(cellText(a), cellText(b));
}

/** A sorted copy (stable; the input is never mutated — rows are a bound prop). */
export function sortRows<T extends Record<string, unknown>>(rows: T[], sort: GridSort): T[] {
    if (!sort.field || !sort.dir) {
        return rows;
    }
    const sign = sort.dir === 'desc' ? -1 : 1;
    return rows
        .map((row, i) => ({ row, i }))
        .sort((x, y) => {
            const c = compareValues(x.row[sort.field], y.row[sort.field]);
            // empties stay last regardless of direction; ties keep input order
            const xe = x.row[sort.field] === null || x.row[sort.field] === undefined || x.row[sort.field] === '';
            const ye = y.row[sort.field] === null || y.row[sort.field] === undefined || y.row[sort.field] === '';
            if (xe !== ye) {
                return c;
            }
            return c !== 0 ? sign * c : x.i - y.i;
        })
        .map((x) => x.row);
}

/** Case-insensitive contains across the visible columns, matching the DISPLAYED
 *  text (formatted per column type/locale) — what you see is what you search. */
export function quickFilterRows<T extends Record<string, unknown>>(rows: T[], columns: GridColumn[], query: string, locale: string = ''): T[] {
    const q = query.trim().toLowerCase();
    if (!q) {
        return rows;
    }
    return rows.filter((row) => columns.some((c) => formatCell(row[c.field], c, locale).toLowerCase().indexOf(q) >= 0));
}

export type RowSelectMode = 'none' | 'single' | 'multi';

/** The next selection after clicking a row. `orderedIds` is the CURRENT view
 *  order (filtered + sorted), so shift-ranges match what the user sees; the
 *  anchor is the previously clicked id (kept by the component). */
export function nextSelection(
    current: string[], clickedId: string, mode: RowSelectMode,
    modifiers: { toggle: boolean; range: boolean }, orderedIds: string[], anchorId: string
): string[] {
    if (mode === 'none' || !clickedId) {
        return current;
    }
    if (mode === 'single') {
        return current.length === 1 && current[0] === clickedId ? [] : [clickedId];
    }
    if (modifiers.range && anchorId) {
        const a = orderedIds.indexOf(anchorId);
        const b = orderedIds.indexOf(clickedId);
        if (a >= 0 && b >= 0) {
            return orderedIds.slice(Math.min(a, b), Math.max(a, b) + 1);
        }
    }
    if (modifiers.toggle) {
        return current.indexOf(clickedId) >= 0 ? current.filter((id) => id !== clickedId) : [...current, clickedId];
    }
    return current.length === 1 && current[0] === clickedId ? [] : [clickedId];
}

/** CSV of the current view (filtered + sorted, visible columns, displayed text). */
export function gridToCsv<T extends Record<string, unknown>>(columns: GridColumn[], rows: T[], csvCell: (v: string) => string, locale: string = ''): string {
    const head = columns.map((c) => csvCell(c.header || c.field)).join(',');
    const lines = rows.map((r) => columns.map((c) => csvCell(formatCell(r[c.field], c, locale))).join(','));
    return [head, ...lines].join('\r\n') + '\r\n';
}

// --- M1b: column layout state / typed formatting / conditional styling -----------

/** User adjustments over config.columns, two-way in state.columnLayout. */
export interface ColumnLayoutState {
    widths: Record<string, number>;
    order: string[];
    hidden: string[];
}

/** config.columns with the user's layout applied: hidden filtered out, order
 *  permuted (fields in `order` first, in that order; the rest keep config
 *  position), widths overridden (clamped). config stays the authoring truth.
 *  Pinned columns come first, as they are drawn: cell positions index this
 *  list, so it must match the display order (#127). */
export function effectiveColumns(columns: GridColumn[], layout: ColumnLayoutState): GridColumn[] {
    const hidden = new Set(layout.hidden);
    const visible = columns.filter((c) => !hidden.has(c.field));
    const pos = (c: GridColumn): number => {
        const i = layout.order.indexOf(c.field);
        return i >= 0 ? i : layout.order.length + visible.indexOf(c);
    };
    return visible
        .slice()
        .sort((a, b) => (a.pinned === b.pinned ? pos(a) - pos(b) : a.pinned ? -1 : 1))
        .map((c) => {
            const w = layout.widths[c.field];
            return Number.isFinite(w) ? { ...c, width: Math.max(MIN_COL_PX, w) } : c;
        });
}

/** The order array after dropping `from` at `to`'s position (over the given
 *  visible field sequence — persists the FULL sequence so it's unambiguous). */
export function reorderFields(visibleFields: string[], from: string, to: string): string[] {
    const seq = visibleFields.slice();
    const i = seq.indexOf(from);
    const j = seq.indexOf(to);
    if (i < 0 || j < 0 || i === j) {
        return seq;
    }
    seq.splice(i, 1);
    seq.splice(j, 0, from);
    return seq;
}

// Formatter caches — creating Intl formatters per cell is wasteful.
const numFmts = new Map<string, Intl.NumberFormat>();
const dateFmts = new Map<string, Intl.DateTimeFormat>();

function numFmt(locale: string, decimals: number): Intl.NumberFormat {
    const k = `${locale}|${decimals}`;
    let f = numFmts.get(k);
    if (!f) {
        f = new Intl.NumberFormat(locale || undefined,
            decimals >= 0 ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : {});
        numFmts.set(k, f);
    }
    return f;
}

function dateFmt(locale: string, withTime: boolean): Intl.DateTimeFormat {
    const k = `${locale}|${withTime}`;
    let f = dateFmts.get(k);
    if (!f) {
        f = new Intl.DateTimeFormat(locale || undefined,
            withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
        dateFmts.set(k, f);
    }
    return f;
}

/** Parse a cell date: ISO date-only as LOCAL wall date (no TZ shift), anything
 *  else through Date. Returns null when unparseable. */
function parseCellDate(value: unknown): Date | null {
    if (value instanceof Date) {
        return value;
    }
    const s = String(value);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) {
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
}

/** Display text for a cell, honouring the column type + locale. Falls back to
 *  the raw text whenever the value doesn't fit the type (never hides data). */
export function formatCell(value: unknown, col: GridColumn, locale: string): string {
    if (value === null || value === undefined || value === '') {
        return '';
    }
    switch (col.type) {
        case 'number': {
            const n = typeof value === 'number' ? value : Number(value);
            return Number.isFinite(n) ? numFmt(locale, col.decimals).format(n) : cellText(value);
        }
        case 'date':
        case 'datetime': {
            const d = parseCellDate(value);
            return d ? dateFmt(locale, col.type === 'datetime').format(d) : cellText(value);
        }
        case 'boolean':
            return value === true || value === 'true' ? '\u2713' : '\u2014';
        default:
            return cellText(value);
    }
}

/** The first matching conditional-style rule for a value (null = none). */
export function matchStyle(value: unknown, rules: CellStyleRule[]): CellStyleRule | null {
    for (const r of rules) {
        if (r.equals !== undefined) {
            if (cellText(value) === cellText(r.equals)) {
                return r;
            }
            continue;
        }
        const n = typeof value === 'number' ? value : Number(value);
        if (r.gt !== undefined || r.lt !== undefined) {
            if (Number.isFinite(n) && (r.gt === undefined || n > r.gt) && (r.lt === undefined || n < r.lt)) {
                return r;
            }
            continue;
        }
        if (r.contains !== undefined && cellText(value).toLowerCase().indexOf(String(r.contains).toLowerCase()) >= 0) {
            return r;
        }
    }
    return null;
}

// --- M2: cell editing --------------------------------------------------------------

interface NumSeps { decimal: string; group: string; indian: boolean }
const numSeps = new Map<string, NumSeps>();

/** The locale's decimal + group separators. Whitespace-like groups (fr's
 *  narrow no-break space) are normalized to a plain space. `indian` marks
 *  locales that group in twos above the thousands (en-IN: 12,34,567). */
function localeSeps(locale: string): NumSeps {
    let s = numSeps.get(locale);
    if (!s) {
        const parts = new Intl.NumberFormat(locale || undefined).formatToParts(1234567.5);
        const decimal = parts.find((p) => p.type === 'decimal')?.value ?? '.';
        const group = (parts.find((p) => p.type === 'group')?.value ?? ',').replace(/[\s\u00a0\u202f]/g, ' ');
        const ints = parts.filter((p) => p.type === 'integer').map((p) => p.value);
        s = { decimal, group, indian: ints.slice(1, -1).some((v) => v.length === 2) };
        numSeps.set(locale, s);
    }
    return s;
}

/** Parse typed/pasted number text using the locale's separators, so "1,234"
 *  is 1234 in en and "1.234,5" is 1234.5 in de. The separator the locale
 *  doesn't use ('.' or ',') is still accepted as a decimal point, but only when
 *  it can't be a thousands group: in fr "1.5" is 1.5 while "1.234" is
 *  ambiguous and rejected. Grouping must be well formed. NaN = not a number. */
export function parseLocaleNumber(text: string, locale: string): number {
    const { decimal, group, indian } = localeSeps(locale);
    let s = text.trim().replace(/\u2212/g, '-');
    if (/^[+-]?(\d+\.?\d*|\.\d+)[eE][+-]?\d+$/.test(s)) {
        return Number(s);                       // exponent notation is JS syntax
    }
    if (group === ' ') {
        s = s.replace(/[\s\u00a0\u202f]/g, ' ');
    } else if (group === '\u2019' || group === '\'') {
        s = s.replace(/[\u2019']/g, group);    // de-CH: accept both apostrophes
    }
    const m = /^([+-]?)(.*)$/.exec(s) as RegExpExecArray;
    let body = m[2];
    let dec = decimal;
    if (body.indexOf(decimal) < 0) {
        const alts = ['.', ','].filter((c) => c !== decimal && c !== group && body.indexOf(c) >= 0);
        if (alts.length > 1) {
            return NaN;
        }
        if (alts.length === 1) {
            const parts = body.split(alts[0]);
            if (parts.length !== 2 || parts[1].length === 3) {
                return NaN;                     // "1.234" could be a thousands group
            }
            dec = alts[0];
        }
    }
    const halves = body.split(dec);
    if (halves.length > 2) {
        return NaN;
    }
    let int = halves[0];
    const frac = halves.length === 2 ? halves[1] : '';
    if (int.indexOf(group) >= 0) {
        // 1,234,567 everywhere; en-IN's 12,34,567 only where the locale groups that way
        const g = group.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const western = new RegExp(`^\\d{1,3}(${g}\\d{3})+$`);
        const twos = new RegExp(`^\\d{1,2}(${g}\\d{2})*${g}\\d{3}$`);
        if (!western.test(int) && !(indian && twos.test(int))) {
            return NaN;
        }
        int = int.split(group).join('');
    }
    if (!/^\d*$/.test(int) || !/^\d*$/.test(frac) || (!int && !frac)) {
        return NaN;
    }
    body = frac ? `${int || '0'}.${frac}` : int;
    return Number(m[1] + body);
}

/** A sample number in the column's display format, for the errNumber hint
 *  (#174). Built with the display formatter, so it shows exactly what the grid
 *  shows and parseLocaleNumber accepts. Whole number when decimals is 0;
 *  1234 rather than 1234.5, which would round up to 1,235. */
export function numberExample(col: GridColumn, locale: string): string {
    return col.decimals === 0
        ? numFmt(locale, 0).format(1234)
        : numFmt(locale, col.decimals >= 0 ? col.decimals : 1).format(1234.5);
}

export type EditError = 'required' | 'number' | 'min' | 'max' | 'pattern' | 'option' | null;

/** The localized message for a validation error, placeholders filled. A label
 *  without the placeholder (an author override) passes through unchanged. */
export function editErrorText(error: EditError, col: GridColumn, labels: GridLabels, locale: string): string {
    switch (error) {
        case 'required': return labels.errRequired;
        case 'number': return labels.errNumber.replace('{example}', numberExample(col, locale));
        case 'min': return labels.errMin.replace('{min}', String(col.min));
        case 'max': return labels.errMax.replace('{max}', String(col.max));
        case 'pattern': return labels.errPattern;
        case 'option': return labels.errOption;
        default: return '';
    }
}

/** Parse + validate an editor draft against its column. Returns the typed value
 *  to commit and the (localizable) error key — commit only when error is null.
 *  Number text is read with `locale`'s separators (see parseLocaleNumber). */
export function validateCell(draft: string | boolean, col: GridColumn, locale: string = ''): { value: unknown; error: EditError } {
    if (col.type === 'boolean') {
        return { value: draft === true || draft === 'true', error: null };
    }
    const text = String(draft).trim();
    if (!text) {
        return col.required ? { value: '', error: 'required' } : { value: '', error: null };
    }
    if (col.options.length && col.options.every((o) => o.value !== text)) {
        return { value: text, error: 'option' };
    }
    if (col.type === 'number') {
        // an option value is authored data (JS syntax), not operator input
        const n = col.options.length ? Number(text) : parseLocaleNumber(text, locale);
        if (!Number.isFinite(n)) {
            return { value: text, error: 'number' };
        }
        if (col.min !== undefined && n < col.min) {
            return { value: n, error: 'min' };
        }
        if (col.max !== undefined && n > col.max) {
            return { value: n, error: 'max' };
        }
        return { value: n, error: null };
    }
    if (col.pattern) {
        try {
            if (!new RegExp(col.pattern).test(text)) {
                return { value: text, error: 'pattern' };
            }
        } catch {
            // an invalid authored regex never blocks the operator
        }
    }
    return { value: text, error: null };
}

/** The editor's initial draft for a cell value (raw, not display-formatted —
 *  you edit the value, not its localized rendering). Dates keep ISO. Numbers
 *  keep full precision and no grouping but use the locale's decimal
 *  separator, so the draft reads back unchanged through validateCell. Option
 *  columns keep the raw value so the draft matches an option value. */
export function editDraft(value: unknown, col: GridColumn, locale: string = ''): string {
    if (value === null || value === undefined) {
        return '';
    }
    const n = typeof value === 'number' ? value
        : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    if (col.type === 'number' && !col.options.length && Number.isFinite(n)) {
        const s = String(n);
        return /e/i.test(s) ? s : s.replace('.', localeSeps(locale).decimal);
    }
    if (col.type === 'number' || col.type === 'date' || col.type === 'datetime') {
        return String(value);
    }
    return cellText(value);
}

export interface CellPos {
    row: number;    // view-order index
    col: number;    // effective-columns index
}

/** Where a row/field pair is now drawn, or null when either has left the view
 *  or the id no longer names one row (`unusable`, see unusableRowIds).
 *  `viewIds` are the row ids in view order. */
export function locateCell(
    viewIds: string[], columns: GridColumn[], rowId: string, field: string, unusable: Set<string>
): CellPos | null {
    if (unusable.has(rowId)) {
        return null;
    }
    const row = viewIds.indexOf(rowId);
    const col = columns.findIndex((c) => c.field === field);
    return row >= 0 && col >= 0 ? { row, col } : null;
}

/** Row ids the grid can't act on safely: '' (the row has no idField value) and
 *  any id shared by two rows. Selecting, editing or deleting by such an id
 *  would hit other rows too, so those rows are read-only (#130). */
export function unusableRowIds(rows: Array<Record<string, unknown>>, idField: string): Set<string> {
    const seen = new Set<string>();
    const bad = new Set<string>();
    for (const r of rows) {
        const id = cellText(r[idField]);
        if (!id || seen.has(id)) {
            bad.add(id);
        }
        seen.add(id);
    }
    return bad;
}

/** The console warning for unusable row ids, or '' when there is nothing to
 *  say. A grid that can't select, edit or delete never addresses rows by id,
 *  so missing ids are harmless there and stay quiet. */
export function unusableIdWarning(bad: Set<string>, idField: string, interactive: boolean): string {
    if (!interactive || !bad.size) {
        return '';
    }
    const ids = Array.from(bad);
    const dupes = ids.filter((id) => id);
    const what: string[] = [];
    if (bad.has('')) {
        what.push(`rows without a "${idField}" value`);
    }
    if (dupes.length) {
        what.push(`rows with duplicate ids (${dupes.slice(0, 5).join(', ')}${dupes.length > 5 ? ', ...' : ''})`);
    }
    return `Data Grid: ${what.join(' and ')} cannot be selected, edited or deleted. Check config.idField.`;
}

/** The next focused cell for an arrow/Tab/Enter step, clamped to the grid. */
export function nextCell(pos: CellPos, key: string, rowCount: number, colCount: number): CellPos {
    let { row, col } = pos;
    switch (key) {
        case 'ArrowUp': row -= 1; break;
        case 'ArrowDown':
        case 'Enter': row += 1; break;
        case 'ArrowLeft': col -= 1; break;
        case 'ArrowRight': col += 1; break;
        case 'Tab': col += 1; if (col >= colCount) { col = 0; row += 1; } break;
        case 'ShiftTab': col -= 1; if (col < 0) { col = colCount - 1; row -= 1; } break;
        case 'PageDown': row += 10; break;
        case 'PageUp': row -= 10; break;
        case 'Home': col = 0; break;
        case 'End': col = colCount - 1; break;
        default: break;
    }
    return {
        row: Math.max(0, Math.min(rowCount - 1, row)),
        col: Math.max(0, Math.min(colCount - 1, col))
    };
}

// --- M3: batch save / range paste / aggregates --------------------------------------

export interface PendingEdit {
    rowId: string;
    field: string;
    oldValue: unknown;
    newValue: unknown;
}

/** Key of a pending edit. Structured, because ids and fields may contain any
 *  separator a plain join would use (#130: `Line1::Filler`). */
export function pendingKey(rowId: string, field: string): string {
    return JSON.stringify([rowId, field]);
}

export function parsePendingKey(key: string): { rowId: string; field: string } {
    const [rowId, field] = JSON.parse(key) as [string, string];
    return { rowId, field };
}

/** The row with every pending value of that row applied: what the author
 *  should persist, so one edit's event doesn't undo another's (#129). */
export function rowWithPending(row: Record<string, unknown>, rowId: string, pending: Record<string, unknown>): Record<string, unknown> {
    const out = { ...row };
    Object.keys(pending).forEach((k) => {
        const key = parsePendingKey(k);
        if (key.rowId === rowId) {
            out[key.field] = pending[k];
        }
    });
    return out;
}

/** The pending edits that survive a data.rows update, or null when none clear.
 *  `base` holds each edit's bound value (as cellText) from when it was made.
 *  An edit clears once the bound value equals it (the write-back landed) or
 *  differs from its base (the author stored something else: a rejected,
 *  normalized or concurrent change, and the bound data wins). It also clears
 *  once its row is gone: kept, it would attach to a later record that reuses
 *  the id (#216). It stays while the bound value is unchanged. Values compare
 *  as text: the props reducer rebuilds the rows on every prop write, so
 *  identity means nothing here. */
export function settlePending<T extends Record<string, unknown>>(
    pending: Record<string, unknown>, base: Record<string, string>, rows: T[], idField: string
): Record<string, unknown> | null {
    const keys = Object.keys(pending);
    if (!keys.length) {
        return null;
    }
    const byId = new Map<string, T>();
    rows.forEach((r) => byId.set(cellText(r[idField]), r));
    const next: Record<string, unknown> = {};
    let cleared = false;
    for (const k of keys) {
        const { rowId, field } = parsePendingKey(k);
        const row = byId.get(rowId);
        const bound = row ? cellText(row[field]) : '';
        if (!row || bound === cellText(pending[k]) || (k in base && bound !== base[k])) {
            cleared = true;
        } else {
            next[k] = pending[k];
        }
    }
    return cleared ? next : null;
}

/** The batch-save payload from the pending map: per-cell edits plus each
 *  changed row with ALL its pending values applied. */
export function batchPayload<T extends Record<string, unknown>>(
    pending: Record<string, unknown>, rows: T[], idField: string
): { edits: PendingEdit[]; rows: Array<Record<string, unknown>> } {
    const byId = new Map<string, T>();
    rows.forEach((r) => byId.set(cellText(r[idField]), r));
    const edits: PendingEdit[] = [];
    const changed = new Map<string, Record<string, unknown>>();
    Object.keys(pending).forEach((k) => {
        const { rowId, field } = parsePendingKey(k);
        const row = byId.get(rowId);
        if (!row) {
            return;   // the row left the dataset while the edit was pending
        }
        edits.push({ rowId, field, oldValue: row[field] === undefined ? null : row[field], newValue: pending[k] });
        const acc = changed.get(rowId) || { ...row };
        acc[field] = pending[k];
        changed.set(rowId, acc);
    });
    return { edits, rows: Array.from(changed.values()) };
}

/** Parse clipboard text into a paste matrix (TSV rows, Excel/Sheets format). */
export function parsePasteMatrix(text: string): string[][] {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    while (lines.length && lines[lines.length - 1] === '') {
        lines.pop();   // trailing newline from a copied range
    }
    return lines.map((l) => l.split('\t'));
}

export interface PasteTarget {
    row: number;      // view index
    col: number;      // effective-columns index
    draft: string;
}

/** Map a paste matrix onto the grid from the focused cell: consecutive visible
 *  columns rightward, rows downward; cells over non-editable columns or past
 *  the edges are dropped (the caller validates + commits what remains). */
export function pastePlan(matrix: string[][], start: CellPos, columns: GridColumn[], rowCount: number): PasteTarget[] {
    const out: PasteTarget[] = [];
    for (let r = 0; r < matrix.length; r++) {
        const row = start.row + r;
        if (row >= rowCount) {
            break;
        }
        for (let c = 0; c < matrix[r].length; c++) {
            const col = start.col + c;
            if (col >= columns.length) {
                break;
            }
            if (columns[col].editable) {
                out.push({ row, col, draft: matrix[r][c] });
            }
        }
    }
    return out;
}

/** A column's footer aggregate over the current view ('' when not configured;
 *  count counts non-empty cells; the numeric aggregates ignore non-numbers). */
export function aggregateValue<T extends Record<string, unknown>>(rows: T[], col: GridColumn): number | null {
    if (!col.aggregate) {
        return null;
    }
    if (col.aggregate === 'count') {
        return rows.reduce((n, r) => (r[col.field] === null || r[col.field] === undefined || r[col.field] === '' ? n : n + 1), 0);
    }
    const nums = rows
        .map((r) => r[col.field])
        .filter((v) => v !== null && v !== undefined && v !== '')   // empties are absent, not zero
        .map((v) => (typeof v === 'number' ? v : Number(v)))
        .filter((n) => Number.isFinite(n));
    if (!nums.length) {
        return null;
    }
    switch (col.aggregate) {
        case 'sum': return nums.reduce((a, b) => a + b, 0);
        case 'avg': return nums.reduce((a, b) => a + b, 0) / nums.length;
        case 'min': return Math.min(...nums);
        case 'max': return Math.max(...nums);
        default: return null;
    }
}
