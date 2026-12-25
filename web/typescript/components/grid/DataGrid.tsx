import * as React from 'react';
import {
    Component,
    ComponentMeta,
    ComponentProps,
    PComponent,
    PropertyTree,
    Size2d
} from '@inductiveautomation/perspective-client';
import { emptyMessageText } from '../../shared/labelPacks';
import { CSV_BOM, csvCell } from '../../shared/csv';
import { DocDismiss } from '../../shared/dismiss';
import { SettledWriter } from '../../shared/settledWriter';
import {
    CellPos, ColumnLayout, EditError, GridColumn, GridSort, LaidColumn, MIN_COL_PX, RowRange,
    aggregateValue, batchPayload, cellText, columnLayout, editDraft, editErrorText, effectiveColumns,
    formatCell, gridIsEmpty, gridToCsv, keyResizeWidth, locateCell, matchStyle, nextCell, nextSelection, nextSort,
    parsePasteMatrix, pastePlan, pendingKey, quickFilterRows, reorderFields, rowWithPending,
    settlePending, sortRows, unusableIdWarning, unusableRowIds, validateCell, visibleRowRange, widthsByField,
    withColumnWidths
} from './gridLogic';
import { GridProps, mapGridProps } from './gridProps';
import { fillLabel } from '../../shared/labels/common';
import { GridCell, GridHeadCell } from './GridCells';
import { GridToolbar } from './GridToolbar';

// Must match DataGrid.COMPONENT_ID on the Java side.
export const COMPONENT_TYPE = 'mustrysolutions.perspective.input.datagrid';

/** Height of the sticky header row. */
const HEAD_PX = 28;

// The editor is tied to a row id + field, never to a position: a rebind or a
// layout change while it is open would otherwise retarget it (#128).
interface EditState {
    rowId: string;
    field: string;
    draft: string;
    error: EditError;
}

/** The highlighted cell: its record and column, and where it was drawn when set. */
interface FocusState extends CellPos {
    rowId: string;
    field: string;
}

interface DataGridState {
    scrollTop: number;
    viewportHeight: number;
    // Local echo of the quick filter while typing: the two-way prop write round-trips
    // through the gateway, which is far too slow for controlled keystrokes. The view
    // filters on the draft instantly; the prop write is debounced; the draft clears
    // once the prop echoes the same value back.
    filterDraft: string | null;
    // In-flight column gestures (live preview; the prop write lands on release).
    resize: { field: string; width: number } | null;
    drag: { field: string; over: string } | null;
    chooserOpen: boolean;
    // Editing (M2): the roving focused cell and the open editor. Read the focus
    // through focusPos(): its row may have moved since.
    focus: FocusState | null;
    editing: EditState | null;
    // Committed-but-not-yet-rebound values, keyed pendingKey(rowId, field) — the grid never
    // mutates data.rows; these overlay the display until a data.rows update settles
    // them (settlePending: the write-back landed, the bound value changed, or the row left).
    pending: Record<string, unknown>;
}

type Row = Record<string, unknown>;

/**
 * Virtualized editable data grid: sticky header, frozen (pinned) columns, one
 * scroll container (the timeline's proven layout). Read-side interactions are
 * two-way through `state.*` (sort / quickFilter / selection / columnLayout).
 * Editing is CONTROLLED: an edit fires `onCellEdit` and overlays the value
 * until the author's write-back rebinds `data.rows` — the grid never mutates
 * its own data. Keyboard: arrows move the focused cell, Enter/F2/typing edit,
 * Enter/Tab commit + move, Escape reverts; Space/Enter tick a checkbox cell.
 */
export class DataGrid extends Component<ComponentProps<GridProps>, DataGridState> {

    private scrollRef = React.createRef<HTMLDivElement>();
    private editorRef = React.createRef<HTMLInputElement & HTMLSelectElement>();
    private resizeObs: ResizeObserver | null = null;
    private selectionAnchor = '';   // last plainly-clicked row id (shift-range endpoint)
    private filterTimer = 0;        // debounces the state.quickFilter write while typing
    private suppressSort = false;   // a header drag just ended — swallow its click
    // The width state.resize shows until the prop does (see resizeByKey). Kept here as well
    // because state lags: React applies setState after the event, and a second key press
    // can come first.
    private untilProp: { field: string; width: number } | null = null;
    // Every width asked for (field -> px) that the props may not show yet, so a press on a
    // column builds on its last width even after another column's handle had the focus.
    // Dropped once the tree has settled with nothing held: the prop leads from there.
    private requested: Record<string, number> = {};
    private unmounted = false;
    // True from startEdit until the editor closes. this.state.editing lags inside a
    // batched React handler: Enter/Tab commit, then hand focus back to the grid,
    // which blurs the editor synchronously — its onBlur must not commit (and fire
    // onCellEdit) a second time.
    private editorOpen = false;
    // Column widths (field -> px) go to state.columnLayout.widths one sync at a time (see
    // SettledWriter): a quick second resize must not land inside the first one's pending write.
    private widthWriter = new SettledWriter<Record<string, number>>(
        { isDirty: () => this.props.store.props.isDirty(), subscribe: (l) => this.props.store.props.subscribe(l) },
        (changed) => {
            this.writeWidths(changed);
            if (!this.unmounted) {
                this.forceUpdate();   // re-check the preview: a held width can equal what is already there
            }
        },
        (held, next) => ({ ...held, ...next }));
    private chooserDismiss = new DocDismiss(
        ['.mustry-dg-chooser', '.mustry-dg-chooser-btn'], () => this.setState({ chooserOpen: false }));

    constructor(props: ComponentProps<GridProps>) {
        super(props);
        this.state = {
            scrollTop: 0, viewportHeight: 0, filterDraft: null,
            resize: null, drag: null, chooserOpen: false,
            focus: null, editing: null, pending: {}
        };
    }

    componentDidMount(): void {
        this.measure();
        this.warnUnusableIds();
        if (typeof ResizeObserver !== 'undefined' && this.scrollRef.current) {
            this.resizeObs = new ResizeObserver(() => this.measure());
            this.resizeObs.observe(this.scrollRef.current);
        }
    }

    /** The checkbox holding the DOM focus, if any (see componentDidUpdate). */
    getSnapshotBeforeUpdate(): Element | null {
        const el = document.activeElement;
        return el && el.matches('.mustry-dg-bool') && this.scrollRef.current?.contains(el) ? el : null;
    }

    componentDidUpdate(_props: unknown, _state: unknown, focusedBox: Element | null): void {
        if (focusedBox && !focusedBox.isConnected && document.activeElement === document.body) {
            // Its row scrolled or sorted out of the drawn range: without this the focus
            // falls to the page and the keys stop working.
            this.scrollRef.current?.focus({ preventScroll: true });
        }
        if (this.state.filterDraft !== null && this.state.filterDraft === this.props.props.quickFilter) {
            this.setState({ filterDraft: null });   // the write echoed back; the prop leads again
        }
        const ed = this.state.editing;
        if (ed && !this.editTarget(ed)) {
            this.closeEditor();
        }
        this.reconcilePending();
        this.warnUnusableIds();
        if (!this.widthWriter.holding && !this.props.store.props.isDirty()) {
            this.requested = {};
        }
        const u = this.untilProp;
        if (u && !this.widthWriter.holding && this.props.props.columnLayout.widths[u.field] === u.width) {
            this.untilProp = null;   // the written width is in the prop; the prop leads again
            this.setState({ resize: null });
        }
    }

    componentWillUnmount(): void {
        if (this.resizeObs) {
            this.resizeObs.disconnect();
        }
        if (this.filterTimer) {
            window.clearTimeout(this.filterTimer);
        }
        this.chooserDismiss.close();
        // No widthWriter.cancel(): a finished resize still held for a busy tree is written
        // once the tree settles, as it would have been with the grid still shown.
        this.unmounted = true;
    }

    private measure(): void {
        const el = this.scrollRef.current;
        if (el && el.clientHeight !== this.state.viewportHeight) {
            this.setState({ viewportHeight: el.clientHeight });
        }
    }

    private onScroll = (): void => {
        const el = this.scrollRef.current;
        if (el) {
            this.setState({ scrollTop: el.scrollTop });
        }
    };

    private fireEvent(name: string, payload: object): void {
        if (this.props.eventsEnabled) {
            this.props.componentEvents.fireComponentEvent(name, payload);
        }
    }

    // --- the effective columns + view pipeline, memoized on their inputs -------
    private colsMemo: { deps: unknown[]; cols: GridColumn[] } | null = null;
    private viewMemo: { deps: unknown[]; rows: Row[] } | null = null;

    /** config.columns with the user's two-way layout applied (+ live resize preview). */
    private effCols(): GridColumn[] {
        const p = this.props.props;
        const deps = [p.columns, p.columnLayout, this.state.resize];
        if (this.colsMemo && this.colsMemo.deps.every((d, i) => d === deps[i])) {
            return this.colsMemo.cols;
        }
        let cols = effectiveColumns(p.columns, p.columnLayout);
        const rz = this.state.resize;
        if (rz) {
            cols = cols.map((c) => (c.field === rz.field ? { ...c, width: rz.width } : c));
        }
        this.colsMemo = { deps, cols };
        return cols;
    }

    private viewRows(): Row[] {
        const p = this.props.props;
        const filter = this.effectiveFilter();
        const cols = this.effCols();
        const deps = [p.rows, cols, filter, p.sort.field, p.sort.dir, p.locale];
        if (this.viewMemo && this.viewMemo.deps.every((d, i) => d === deps[i])) {
            return this.viewMemo.rows;
        }
        const rows = sortRows(quickFilterRows(p.rows, cols, filter, p.locale), p.sort);
        this.viewMemo = { deps, rows };
        return rows;
    }

    private rowId(row: Row): string {
        return cellText(row[this.props.props.idField]);
    }

    private idsMemo: { deps: unknown[]; bad: Set<string> } | null = null;
    private warnedIds = '';

    /** Ids shared by several rows, or missing: rows the grid must not act on. */
    private unusableIds(): Set<string> {
        const p = this.props.props;
        const deps = [p.rows, p.idField];
        if (!this.idsMemo || !this.idsMemo.deps.every((d, i) => d === deps[i])) {
            this.idsMemo = { deps, bad: unusableRowIds(p.rows, p.idField) };
        }
        return this.idsMemo.bad;
    }

    private rowUsable(row: Row): boolean {
        return !this.unusableIds().has(this.rowId(row));
    }

    private warnUnusableIds(): void {
        const p = this.props.props;
        const interactive = p.rowSelect !== 'none' || p.editable || p.allowDelete;
        const msg = unusableIdWarning(this.unusableIds(), p.idField, interactive);
        if (msg !== this.warnedIds) {
            this.warnedIds = msg;
            if (msg) {
                console.warn(msg);
            }
        }
    }

    private viewIdsMemo: { rows: Row[]; ids: string[] } | null = null;

    private viewIds(): string[] {
        const view = this.viewRows();
        if (!this.viewIdsMemo || this.viewIdsMemo.rows !== view) {
            this.viewIdsMemo = { rows: view, ids: view.map((r) => this.rowId(r)) };
        }
        return this.viewIdsMemo.ids;
    }

    private locate(rowId: string, field: string): CellPos | null {
        return locateCell(this.viewIds(), this.effCols(), rowId, field, this.unusableIds());
    }

    /** Highlight the cell drawn at `pos` and remember which record it is. */
    private setFocus(pos: CellPos, then?: () => void): void {
        const row = this.viewRows()[pos.row];
        const col = this.effCols()[pos.col];
        this.setState({ focus: row && col ? { ...pos, rowId: this.rowId(row), field: col.field } : null }, then);
    }

    /** Where the highlighted cell is drawn now, or null when there is none or it left
     *  the view. The highlight stays with its record when a sort, filter or rebind moves
     *  the rows: Space ticks at once, so it must not hit whatever took its place (#395). */
    private focusPos(): CellPos | null {
        const f = this.state.focus;
        if (!f) {
            return null;
        }
        if (this.unusableIds().has(f.rowId)) {
            // The id doesn't say which row; go by position while that row still has it.
            const row = this.viewRows()[f.row];
            const col = this.effCols()[f.col];
            return row && col && this.rowId(row) === f.rowId && col.field === f.field ? { row: f.row, col: f.col } : null;
        }
        const pos = this.locate(f.rowId, f.field);
        // Two columns may show the same field: stay in the one that was highlighted.
        return pos && this.effCols()[f.col]?.field === f.field ? { row: pos.row, col: f.col } : pos;
    }

    /** The open editor's cell as it is now, or null when it can't be edited any
     *  more: its row or column left the view, its id became shared, or editing
     *  was turned off. */
    private editTarget(ed: EditState): { pos: CellPos; row: Row; col: GridColumn } | null {
        const pos = this.locate(ed.rowId, ed.field);
        if (!pos) {
            return null;
        }
        const row = this.viewRows()[pos.row];
        const col = this.effCols()[pos.col];
        return this.cellEditable(row, col) ? { pos, row, col } : null;
    }

    /** The cell's current value: a committed-but-unbound edit wins over the prop. */
    private cellValue(row: Row, field: string): unknown {
        const k = pendingKey(this.rowId(row), field);
        return k in this.state.pending ? this.state.pending[k] : row[field];
    }

    private cellEditable(row: Row, col: GridColumn): boolean {
        return this.props.props.editable && col.editable && this.rowUsable(row);
    }

    // --- two-way state writes -------------------------------------------------
    private setSort(field: string): void {
        if (this.suppressSort) {
            this.suppressSort = false;   // that click concluded a drag/resize gesture
            return;
        }
        const next: GridSort = nextSort(this.props.props.sort, field);
        this.props.store.props.write('state.sort', next);
    }

    private effectiveFilter(): string {
        return this.state.filterDraft !== null ? this.state.filterDraft : this.props.props.quickFilter;
    }

    private setQuickFilter = (e: React.ChangeEvent<HTMLInputElement>): void => {
        const v = e.target.value;
        this.setState({ filterDraft: v });
        if (this.filterTimer) {
            window.clearTimeout(this.filterTimer);
        }
        this.filterTimer = window.setTimeout(
            () => this.props.store.props.write('state.quickFilter', v), 250);
    };

    private clickRow(row: Row, e: React.MouseEvent): void {
        const p = this.props.props;
        if (p.rowSelect === 'none' || !this.rowUsable(row)) {
            return;
        }
        const id = this.rowId(row);
        const bad = this.unusableIds();
        // a Shift-range must not sweep in ids that name no single row
        const orderedIds = bad.size ? this.viewIds().filter((v) => !bad.has(v)) : this.viewIds();
        const next = nextSelection(
            p.selection, id, p.rowSelect,
            { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey },
            orderedIds, this.selectionAnchor
        );
        if (!e.shiftKey) {
            this.selectionAnchor = id;
        }
        this.props.store.props.write('state.selection', next);
    }

    private toggleHidden(field: string): void {
        const cur = this.props.props.columnLayout.hidden;
        const next = cur.indexOf(field) >= 0 ? cur.filter((f) => f !== field) : [...cur, field];
        this.props.store.props.write('state.columnLayout.hidden', next);
    }

    private exportCsv = (): void => {
        const p = this.props.props;
        const csv = CSV_BOM + gridToCsv(this.effCols(), this.viewRows(), csvCell, p.locale);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'grid-rows.csv';
        a.click();
        URL.revokeObjectURL(a.href);
    };

    // --- editing ----------------------------------------------------------------
    /** Start editing from the keyboard. The highlight can be scrolled away, or be left
     *  with a sliver showing: bring the cell into view first, never edit it unseen. Space
     *  may have been meant to page down, so there it only shows the cell (#400). */
    private editByKey(pos: CellPos, initial?: string): void {
        const col = this.effCols()[pos.col];
        const row = this.viewRows()[pos.row];
        if (!col || !row || !this.cellEditable(row, col)) {
            return;
        }
        const seen = this.cellShows(pos);
        this.scrollCellIntoView(pos);
        if (seen || initial !== ' ') {
            this.startEdit(pos, initial, true);
        }
    }

    private startEdit(pos: CellPos, initial?: string, keepScroll = false): void {
        const col = this.effCols()[pos.col];
        const row = this.viewRows()[pos.row];
        if (!col || !row || col.type === 'boolean' || !this.cellEditable(row, col)) {
            return;   // a boolean cell is its own editor: the checkbox
        }
        const draft = initial !== undefined ? initial : editDraft(this.cellValue(row, col.field), col, this.props.props.locale);
        this.editorOpen = true;
        this.setFocus(pos);
        // The new scrollTop goes along: the row must be drawn for its editor to take the focus.
        this.setState((s) => ({
            scrollTop: this.scrollRef.current?.scrollTop ?? s.scrollTop,
            editing: { rowId: this.rowId(row), field: col.field, draft, error: null }
        }), () => this.focusEditor(keepScroll));
    }

    /** Focusing also scrolls the page to the editor, which a grid taller than the page
     *  needs. `keepScroll` undoes what that did to the grid itself: the browser doesn't
     *  know the pinned columns and can put the start of a wide editor under them. */
    private focusEditor(keepScroll: boolean): void {
        const el = this.scrollRef.current;
        const at = el && { left: el.scrollLeft, top: el.scrollTop };
        this.editorRef.current?.focus();
        if (keepScroll && el && at) {
            el.scrollLeft = at.left;
            el.scrollTop = at.top;
        }
    }

    private closeEditor(then?: () => void): void {
        this.editorOpen = false;
        this.setState({ editing: null }, then);
    }

    /** Validate + fire + close. Returns the edited cell's current position once
     *  closed, or null while it stays open on a validation error. */
    private commitEdit(): CellPos | null {
        const fallback = this.focusPos() || { row: 0, col: 0 };
        const ed = this.state.editing;
        if (!ed || !this.editorOpen) {
            return fallback;   // already closed (state.editing may not have caught up yet)
        }
        const target = this.editTarget(ed);
        if (!target) {
            this.closeEditor();   // never write to whatever is there now
            return fallback;
        }
        const { pos, row, col } = target;
        const { value, error } = validateCell(ed.draft, col, this.props.props.locale);
        if (error) {
            this.setState({ editing: { ...ed, error } });
            return null;
        }
        const oldValue = this.cellValue(row, col.field);
        if (cellText(value) !== cellText(oldValue)) {
            this.fireCellEdit(row, col.field, oldValue, value);
        }
        this.closeEditor();
        return pos;
    }

    private cancelEdit(): void {
        this.closeEditor(() => this.scrollRef.current?.focus());
    }

    private lastDirtyCount = -1;
    // Each pending edit's bound value when it was made (cellText), so a rebind
    // that stores something else can be told apart from one that hasn't landed.
    private pendingBase: Record<string, string> = {};

    private setPending(pending: Record<string, unknown>): void {
        const base: Record<string, string> = {};
        Object.keys(pending).forEach((k) => {
            if (k in this.pendingBase) {
                base[k] = this.pendingBase[k];
            }
        });
        this.pendingBase = base;
        this.setState({ pending });
        const n = Object.keys(pending).length;
        if (n !== this.lastDirtyCount) {
            this.lastDirtyCount = n;
            this.props.store.props.write('output.dirtyCount', n);
        }
    }

    /** Drop the pending entries a data.rows update has settled (settlePending). */
    private reconcilePending(): void {
        const p = this.props.props;
        const next = settlePending(this.state.pending, this.pendingBase, p.rows, p.idField);
        if (next) {
            this.setPending(next);
        }
    }

    /** Route a validated value: cell mode fires onCellEdit immediately; batch
     *  mode only accumulates (Save fires one onBatchSave). Both overlay. When
     *  `acc` is given (multi-cell paste), the overlay entry goes there instead —
     *  setState is async, so per-cell setPending calls would clobber each other. */
    private fireCellEdit(row: Row, field: string, oldValue: unknown, newValue: unknown, acc?: Record<string, unknown>): void {
        const rowId = this.rowId(row);
        const k = pendingKey(rowId, field);
        this.pendingBase[k] = cellText(row[field]);
        if (acc) {
            acc[k] = newValue;
        } else {
            this.setPending({ ...this.state.pending, [k]: newValue });
        }
        if (this.props.props.editMode === 'batch') {
            return;
        }
        this.fireEvent('onCellEdit', {
            rowId,
            field,
            oldValue: oldValue === undefined ? null : oldValue,
            newValue,
            row: rowWithPending(row, rowId, { ...this.state.pending, ...acc, [k]: newValue })
        });
    }

    private saveBatch = (): void => {
        const p = this.props.props;
        const payload = batchPayload(this.state.pending, p.rows, p.idField);
        if (payload.edits.length) {
            this.fireEvent('onBatchSave', payload);
        }
        // the overlay stays until the write-back rebinds data.rows (or Discard)
    };

    private discardBatch = (): void => {
        this.setPending({});
    };

    /** A boolean cell's checkbox toggled — commits immediately (no editor). */
    private toggleBoolean(row: Row, col: GridColumn): void {
        if (!this.cellEditable(row, col)) {
            return;
        }
        const cur = this.cellValue(row, col.field);
        this.fireCellEdit(row, col.field, cur, !(cur === true || cur === 'true'));
    }

    // --- keyboard model -----------------------------------------------------------
    private moveFocus(key: string, shift: boolean, from?: CellPos): void {
        const cols = this.effCols();
        const rows = this.viewRows();
        const cur = from || this.focusPos();
        // A highlight whose row left the view comes back first where it was.
        const pos = cur || !this.state.focus
            ? nextCell(cur || { row: 0, col: 0 }, key === 'Tab' && shift ? 'ShiftTab' : key, rows.length, cols.length)
            : nextCell(this.state.focus, '', rows.length, cols.length);
        this.setFocus(pos, () => this.scrollCellIntoView(pos));
    }

    /** Height of the rows' part of the view: the sticky header and footer cover the rest. */
    private rowsHeight(el: HTMLElement): number {
        const foot = el.querySelector<HTMLElement>('.mustry-dg-foot');
        return el.clientHeight - HEAD_PX - (foot ? foot.offsetHeight : 0);
    }

    /** Where a scrolling column starts in the content; null for a pinned one, always in view. */
    private columnX(index: number): { x: number; width: number; pinnedWidth: number } | null {
        const { pinned, scrolling, pinnedWidth } = columnLayout(this.effCols());
        const i = index - pinned.length;
        return scrolling[i]
            ? { x: scrolling.slice(0, i).reduce((x, lc) => x + lc.width, pinnedWidth), width: scrolling[i].width, pinnedWidth }
            : null;
    }

    /** Whether at least half of the cell shows, or of what fits when it is larger than the view. */
    private cellShows(pos: CellPos): boolean {
        const el = this.scrollRef.current;
        if (!el) {
            return false;
        }
        const shows = (start: number, size: number, from: number, room: number): boolean =>
            room <= 0   // pinned columns fill the view: no scrolling can show more
            || 2 * (Math.min(start + size, from + room) - Math.max(start, from)) >= Math.min(size, room);
        const h = this.props.props.rowHeight;
        const c = this.columnX(pos.col);
        return shows(pos.row * h, h, el.scrollTop, this.rowsHeight(el))
            && (!c || shows(c.x - c.pinnedWidth, c.width, el.scrollLeft, el.clientWidth - c.pinnedWidth));
    }

    private scrollCellIntoView(pos: CellPos): void {
        const el = this.scrollRef.current;
        if (!el) {
            return;
        }
        const p = this.props.props;
        const rowTop = pos.row * p.rowHeight;
        if (rowTop < el.scrollTop) {
            el.scrollTop = rowTop;
        } else if (rowTop + p.rowHeight > el.scrollTop + this.rowsHeight(el)) {
            el.scrollTop = rowTop + p.rowHeight - this.rowsHeight(el);
        }
        const c = this.columnX(pos.col);
        if (c) {
            const start = c.x - c.pinnedWidth;
            if (start < el.scrollLeft) {
                el.scrollLeft = start;
            } else if (c.x + c.width > el.scrollLeft + el.clientWidth) {
                // a column wider than the view shows its start, not its end
                el.scrollLeft = Math.min(start, c.x + c.width - el.clientWidth);
            }
        }
    }

    private onGridKeyDown = (e: React.KeyboardEvent): void => {
        if (this.state.editing) {
            return;   // the editor's own keydown handles it
        }
        if ((e.target as HTMLElement).closest('.mustry-dg-head')) {
            // The header's buttons and resize handles keep their own keys: Tab moves
            // between them, Enter sorts. Without this, once a body cell had focus, Tab
            // there moved the cell highlight instead, and Enter on a handle edited a cell.
            return;
        }
        const nav = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Tab'];
        if (nav.indexOf(e.key) >= 0) {
            if (e.key === 'Tab' && !this.focusPos()) {
                return;   // let Tab leave the grid when nothing is focused
            }
            e.preventDefault();
            // A clicked checkbox holds the DOM focus; it would be lost once the
            // highlight moves on and its row scrolls out of the drawn range.
            this.scrollRef.current?.focus();
            this.moveFocus(e.key, e.shiftKey);
            return;
        }
        const focus = this.focusPos();
        if (!focus) {
            return;
        }
        const col = this.effCols()[focus.col];
        const row = this.viewRows()[focus.row];
        if (col && row && col.type === 'boolean' && (e.key === 'Enter' || e.key === ' ')
            && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            if (!e.repeat) {   // a held key ticks once
                // Never tick a cell the user has scrolled away from: show it first.
                if (this.cellShows(focus)) {
                    this.toggleBoolean(row, col);
                }
                this.scrollCellIntoView(focus);
            }
            return;
        }
        if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            this.editByKey(focus);
            return;
        }
        // type-to-edit: a printable character replaces the value (Excel muscle memory)
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            if (e.key === ' ' && e.repeat) {
                return;   // held to page down: the first press only showed the cell
            }
            this.editByKey(focus, e.key);
        }
    };

    private onPaste = (e: React.ClipboardEvent): void => {
        const p = this.props.props;
        const focus = this.focusPos();
        if (!p.editable || !focus || this.state.editing) {
            return;
        }
        const text = e.clipboardData.getData('text/plain');
        if (!text) {
            return;
        }
        e.preventDefault();
        const cols = this.effCols();
        const view = this.viewRows();
        const plan = pastePlan(parsePasteMatrix(text), focus, cols, view.length);
        const acc: Record<string, unknown> = {};
        for (const t of plan) {
            const col = cols[t.col];
            const row = view[t.row];
            if (!this.rowUsable(row)) {
                continue;
            }
            const { value, error } = validateCell(t.draft, col, this.props.props.locale);
            if (!error) {
                const oldValue = this.cellValue(row, col.field);
                if (cellText(value) !== cellText(oldValue)) {
                    this.fireCellEdit(row, col.field, oldValue, value, acc);
                }
            }
        }
        if (Object.keys(acc).length) {
            this.setPending({ ...this.state.pending, ...acc });
        }
    };

    private onEditorKeyDown = (e: React.KeyboardEvent): void => {
        if (e.key === 'Escape') {
            e.preventDefault();
            this.cancelEdit();
            return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            const key = e.key;
            const shift = e.shiftKey;
            const pos = this.commitEdit();
            if (pos) {
                this.moveFocus(key, shift, pos);
                this.scrollRef.current?.focus();
            }
        }
    };

    // --- header gestures: resize handle + drag to reorder ----------------------
    private startResize(col: GridColumn, e: React.PointerEvent): void {
        this.untilProp = null;   // a drag takes over the preview
        e.stopPropagation();
        e.preventDefault();
        const startX = e.clientX;
        const startW = col.width;
        const el = e.currentTarget as HTMLElement;
        el.setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent): void => {
            this.setState({ resize: { field: col.field, width: Math.max(MIN_COL_PX, startW + ev.clientX - startX) } });
        };
        const up = (): void => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            const rz = this.state.resize;
            if (rz) {
                this.requested[rz.field] = rz.width;
                this.widthWriter.write({ [rz.field]: rz.width });
            }
            // No suppressSort: the handle sits beside the header button, so this
            // gesture's click never reaches the sort.
            if (rz && this.widthWriter.holding) {
                this.untilProp = rz;   // the preview carries the width until it is written
            } else {
                this.setState({ resize: null });
            }
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    }

    /** Keyboard resize on a column's handle (#91): writes the width at once, or as soon
     *  as the previous width write has been confirmed. */
    private resizeByKey(col: GridColumn, e: React.KeyboardEvent): void {
        // Build on the width last asked for, even if no render has shown it yet.
        const width = this.requested[col.field] ?? col.width;
        const w = keyResizeWidth(width, e.key, { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey });
        if (w === null) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();   // not a cell-navigation key for the grid body
        if (w !== width) {
            // The preview (state.resize, as in a pointer drag) shows the width until the
            // prop does, so quick presses each build on the last instead of on the old width.
            this.untilProp = { field: col.field, width: w };
            this.requested[col.field] = w;
            this.setState({ resize: this.untilProp });
            this.widthWriter.write({ [col.field]: w });
        }
    }

    /** Leaving a handle drops its key preview; the written width leads from here. A width
     *  still waiting to be written keeps its preview until the prop shows it. */
    private endKeyResize(): void {
        if (this.untilProp && !this.widthWriter.holding) {
            this.untilProp = null;
            this.setState({ resize: null });
        }
    }

    /** Persist column widths into the two-way state.columnLayout.widths. Reads the tree
     *  rather than this.props: a held write can run before the next render. */
    private writeWidths(changed: Record<string, number>): void {
        const tree = this.props.store.props;
        tree.write('state.columnLayout.widths',
            withColumnWidths(widthsByField(tree.readArray('state.columnLayout.widths', [])), changed));
    }

    private startHeaderDrag(col: GridColumn, e: React.PointerEvent): void {
        if (e.button !== 0) {
            return;
        }
        const startX = e.clientX;
        const el = e.currentTarget as HTMLElement;
        // Capture immediately: past the threshold, move/up must reach us even when
        // the pointer is far outside this header (a fast drag jumps there in one event).
        el.setPointerCapture(e.pointerId);
        let dragging = false;
        const move = (ev: PointerEvent): void => {
            if (!dragging && Math.abs(ev.clientX - startX) > 6) {
                dragging = true;
            }
            if (dragging) {
                const under = document.elementFromPoint(ev.clientX, ev.clientY);
                const target = under && (under as HTMLElement).closest('[data-field]');
                const over = target ? String((target as HTMLElement).dataset.field) : '';
                this.setState({ drag: { field: col.field, over } });
            }
        };
        const up = (): void => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            const d = this.state.drag;
            if (dragging) {
                if (d && d.over && d.over !== d.field) {
                    const fields = this.effCols().map((c) => c.field);
                    this.props.store.props.write('state.columnLayout.order', reorderFields(fields, d.field, d.over));
                }
                this.suppressSort = true;
            }
            this.setState({ drag: null });
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    }

    // --- rendering -------------------------------------------------------------
    private renderEditor(col: GridColumn, ed: EditState, rowHeight: number): React.ReactNode {
        const invalid = ed.error !== null;
        const common = {
            ref: this.editorRef as any,
            className: `mustry-dg-editor${invalid ? ' mustry-dg-editor--invalid' : ''}`,
            value: ed.draft,
            title: invalid ? editErrorText(ed.error, col, this.props.props.labels, this.props.props.locale) : undefined,
            onKeyDown: this.onEditorKeyDown,
            onBlur: () => {
                // blur commits when valid; an invalid draft reverts (never trap focus)
                if (this.editorOpen && !this.commitEdit()) {
                    this.closeEditor();
                }
            },
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                this.setState({ editing: { ...ed, draft: e.target.value, error: null } })
        };
        if (col.options.length) {
            return (
                <select {...common} style={{ height: rowHeight - 4 }}>
                    {ed.draft === '' && <option value="" />}
                    {col.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
            );
        }
        const type = col.type === 'date' ? 'date' : col.type === 'datetime' ? 'datetime-local' : 'text';
        const inputMode = col.type === 'number' ? { inputMode: 'decimal' as const } : {};
        return <input {...common} type={type} {...inputMode} style={{ height: rowHeight - 4 }} />;
    }

    private renderCell(lc: LaidColumn, row: Row, pos: CellPos, focus: CellPos | null, rowHeight: number): React.ReactNode {
        const { col } = lc;
        const p = this.props.props;
        const ed = this.state.editing;
        const editable = this.cellEditable(row, col);
        const isEditing = !!(editable && ed && ed.rowId === this.rowId(row) && ed.field === col.field);
        const isFocused = !!(!isEditing && focus && focus.row === pos.row && focus.col === pos.col);
        const value = this.cellValue(row, col.field);
        const boolEditable = editable && col.type === 'boolean';
        return (
            <GridCell
                key={col.field}
                lc={lc}
                rowHeight={rowHeight}
                text={formatCell(value, col, p.locale)}
                styleRule={col.cellStyles.length ? matchStyle(value, col.cellStyles) : null}
                editable={editable}
                isFocused={isFocused}
                isPending={pendingKey(this.rowId(row), col.field) in this.state.pending}
                editor={isEditing ? this.renderEditor(col, ed as EditState, rowHeight) : null}
                boolChecked={!isEditing && boolEditable ? (value === true || value === 'true') : null}
                onFocus={() => this.setFocus(pos)}
                onStartEdit={editable && col.type !== 'boolean' ? () => this.startEdit(pos) : undefined}
                onToggleBoolean={() => this.toggleBoolean(row, col)}
            />
        );
    }

    private renderHeadCell(lc: LaidColumn, sort: GridSort): React.ReactNode {
        const { col } = lc;
        const d = this.state.drag;
        return (
            <GridHeadCell
                key={col.field}
                lc={lc}
                sort={sort}
                dragState={d && d.field === col.field ? 'dragging'
                    : d && d.over === col.field ? 'dragover' : null}
                onSort={() => this.setSort(col.field)}
                onDragStart={(e) => this.startHeaderDrag(col, e)}
                onResizeStart={(e) => this.startResize(col, e)}
                onResizeKey={(e) => this.resizeByKey(col, e)}
                onResizeBlur={() => this.endKeyResize()}
                resizeLabel={fillLabel(this.props.props.labels.resizeColumn, { column: col.header || col.field })}
            />
        );
    }

    private renderChooser(): React.ReactNode {
        const p = this.props.props;
        if (!this.state.chooserOpen) {
            this.chooserDismiss.close();
            return null;
        }
        this.chooserDismiss.open();
        const hidden = new Set(p.columnLayout.hidden);
        return (
            <div className="mustry-dg-chooser" role="menu">
                {p.columns.map((c) => (
                    <label key={c.field} className="mustry-dg-chooser-item">
                        <input
                            type="checkbox"
                            checked={!hidden.has(c.field)}
                            onChange={() => this.toggleHidden(c.field)}
                        />
                        {c.header || c.field}
                    </label>
                ))}
            </div>
        );
    }

    private deleteSelected = (): void => {
        const p = this.props.props;
        const selected = new Set(p.selection);
        const rows = p.rows.filter((r) => selected.has(this.rowId(r)) && this.rowUsable(r));
        if (rows.length) {
            this.fireEvent('onRowsDelete', { rowIds: rows.map((r) => this.rowId(r)), rows });
            this.props.store.props.write('state.selection', []);
        }
    };

    private renderToolbar(view: Row[]): React.ReactNode {
        const p = this.props.props;
        if (!p.showToolbar) {
            return null;
        }
        return (
            <GridToolbar
                labels={p.labels}
                filter={this.effectiveFilter()}
                matchCount={view.length}
                selCount={p.selection.length}
                dirtyCount={Object.keys(this.state.pending).length}
                batchMode={p.editMode === 'batch'}
                allowAdd={p.allowAdd}
                allowDelete={p.allowDelete}
                showExport={p.showExport}
                chooserOpen={this.state.chooserOpen}
                chooser={this.renderChooser()}
                onFilter={this.setQuickFilter}
                onSaveBatch={this.saveBatch}
                onDiscardBatch={this.discardBatch}
                onAddRow={() => this.fireEvent('onRowAdd', {})}
                onDeleteSelected={this.deleteSelected}
                onToggleChooser={() => this.setState((s) => ({ chooserOpen: !s.chooserOpen }))}
                onExportCsv={this.exportCsv}
            />
        );
    }

    render(): React.ReactNode {
        const p = this.props.props;
        const layout: ColumnLayout = columnLayout(this.effCols());
        const cols: LaidColumn[] = [...layout.pinned, ...layout.scrolling];
        const view = this.viewRows();
        const range: RowRange = visibleRowRange(this.state.scrollTop, this.state.viewportHeight, p.rowHeight, view.length);
        const emptyLabel = gridIsEmpty(p.loading, p.rows)
            ? emptyMessageText(p.emptyMessage, p.labels.noRows, 'No rows') : '';
        const selected = new Set(p.selection);
        const focus = this.focusPos();

        const visible: React.ReactNode[] = [];
        for (let i = range.first; i <= range.last; i++) {
            const row = view[i];
            const id = this.rowId(row);
            const isSel = p.rowSelect !== 'none' && selected.has(id) && this.rowUsable(row);
            visible.push(
                // Keyed by id so a rebind that shifts rows moves the DOM with
                // them: an open editor keeps its input, and with it the focus.
                // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- known defect, see #388
                <div
                    key={this.rowUsable(row) ? `id:${id}` : `at:${i}`}
                    className={`mustry-dg-row${i % 2 ? ' mustry-dg-row--odd' : ''}${isSel ? ' mustry-dg-row--selected' : ''}${p.rowSelect !== 'none' ? ' mustry-dg-row--selectable' : ''}`}
                    style={{ top: i * p.rowHeight, height: p.rowHeight, width: layout.totalWidth }}
                    onClick={(e) => this.clickRow(row, e)}
                >
                    {cols.map((lc, ci) => this.renderCell(lc, row, { row: i, col: ci }, focus, p.rowHeight))}
                </div>
            );
        }

        return (
            <div {...this.props.emit({ classes: ['mustry-datagrid'] })}>
                {this.renderToolbar(view)}
                {p.loading && <div className="mustry-dg-loading-bar" aria-hidden="true" />}
                {/* eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- known defect, see #389 */}
                <div
                    className={`mustry-dg-scroll${p.loading ? ' mustry-dg-loading' : ''}`}
                    ref={this.scrollRef}
                    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- known defect, see #389
                    tabIndex={0}
                    onScroll={this.onScroll}
                    onKeyDown={this.onGridKeyDown}
                    onPaste={this.onPaste}
                >
                    <div className="mustry-dg-head" style={{ width: layout.totalWidth }}>
                        {cols.map((lc) => this.renderHeadCell(lc, p.sort))}
                    </div>
                    <div className="mustry-dg-body" style={{ height: view.length * p.rowHeight, width: layout.totalWidth }}>
                        {visible}
                    </div>
                    {cols.some((lc) => lc.col.aggregate) && (
                        <div className="mustry-dg-foot" style={{ width: layout.totalWidth }}>
                            {cols.map((lc) => {
                                const agg = aggregateValue(view, lc.col);
                                const pinned = lc.left >= 0;
                                return (
                                    <div key={lc.col.field}
                                         className={`mustry-dg-cell mustry-dg-foot-cell mustry-dg-cell--${lc.col.align}${pinned ? ' mustry-dg-cell--pinned' : ''}`}
                                         style={{ width: lc.width, minWidth: lc.width, ...(pinned ? { left: lc.left } : null) }}
                                         title={lc.col.aggregate || undefined}>
                                        {agg === null ? '' : lc.col.aggregate === 'count'
                                            ? String(agg) : formatCell(agg, lc.col, p.locale)}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
                {emptyLabel && <div className="mustry-dg-empty-badge">{emptyLabel}</div>}
            </div>
        );
    }
}

export class DataGridMeta implements ComponentMeta {

    getComponentType(): string {
        return COMPONENT_TYPE;
    }

    getViewComponent(): PComponent {
        // PComponent is typed over PlainObject props; getPropsReducer below is
        // what actually guarantees the shape this class receives.
        return DataGrid as unknown as PComponent;
    }

    getDefaultSize(): Size2d {
        return { width: 640, height: 360 };
    }

    getPropsReducer(tree: PropertyTree): GridProps {
        return mapGridProps(tree);
    }
}
