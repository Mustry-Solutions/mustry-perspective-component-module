import * as React from 'react';
import {
    Component,
    ComponentMeta,
    ComponentProps,
    PComponent,
    PropertyTree,
    Size2d
} from '@inductiveautomation/perspective-client';
import {
    addDays,
    addMonths,
    daysBetween,
    emitWall,
    fmtDate,
    intlFormat,
    monthLabel,
    parseDate,
    shiftWallDays,
    startOfMonth,
    instantToZonedIso,
    todayInZone,
    nowMinutesInZone,
    weekStartDay
} from '../../shared/dateUtils';
import {
    buildMonthGrid,
    groupEventsByDay,
    eventsToCsv,
    eventsToIcs,
    weekDays,
    workWeekDays,
    isoDateTime,
    followTickMs,
    followDisarms,
    cursorAfterZoneChange,
    followCursorStale,
    followScrollStale,
    toggleHiddenId,
    filterHiddenCategories,
    filterHiddenCalendars,
    withCalendarColor,
    calendarAllowsEdit,
    liveRowOf,
    calendarOf,
    canCreateEvents,
    defaultCalendarId,
    listedCalendars,
    filterEventsByText,
    searchHidEvents,
    visibleRangeMs,
    isoWeek,
    displayWeekNumber,
    safeEventUrl,
    intersectBox,
    Box,
    CalendarNav,
    CalEvent,
    DayCol,
    MonthGrid
} from './calendarLogic';
import {
    CalView, Gesture, Editor, Preview,
    CalendarProps, CalendarState, DEFAULT_DUR_MIN, NARROW_PX, hourHeightPx
} from './calendarTypes';
import { CSV_BOM } from '../../shared/csv';
import { downloadFile } from '../../shared/download';
import { resolveColor as styleResolveColor } from '../../shared/eventStyle';
import { expandEvents } from '../../shared/recurrence';
import { mapCalendarProps } from './calendarProps';
import { CommitKind, isNoopResize } from './calendarGestureLogic';
import { CalendarGestureController } from './calendarGestureController';
import { DocDismiss } from '../../shared/dismiss';
import { EnterTracker } from '../../shared/enterAnimation';
import { emptyMessageText } from '../../shared/labelPacks';
import {
    ChangeSpec, editorForCreate, editorForEvent, toggleAllDayPatch,
    editorProblem, editorSaveSpec, editorDeleteSpec, editorCalendarsAllow, gestureKeepsOrder, moveResizeSpec, resolvesForward
} from './calendarEditorLogic';
import { Legend } from './Legend';
import { HoverPopover } from './HoverPopover';
import { DayPopover } from './DayPopover';
import { MiniMonthNav } from '../../shared/MiniMonthNav';
import { EventEditor } from './EventEditor';
import { Toolbar } from './Toolbar';
import { MonthView } from './MonthView';
import { TimeGrid } from './TimeGrid';
import { ListView } from './ListView';

/** The part of an event element the user can see: its box cut down by every
 *  scrolling or clipping ancestor (the time grid scrolls), so the popover is
 *  placed against what is on screen, not rows scrolled out of view. */
function visibleEventRect(el: HTMLElement): Box {
    const box = (r: DOMRect): Box => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    let rect = box(el.getBoundingClientRect());
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = window.getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
            rect = intersectBox(rect, box(p.getBoundingClientRect()));
        }
    }
    return rect;
}

// Must match Calendar.COMPONENT_ID on the Java side.
export const COMPONENT_TYPE = 'mustrysolutions.perspective.display.calendar';


export class Calendar extends Component<ComponentProps<CalendarProps>, CalendarState> {

    private lastOutputSig = '';
    private scrollRef = React.createRef<HTMLDivElement>();
    private rootRef = React.createRef<HTMLDivElement>();
    private weeksRef = React.createRef<HTMLDivElement>();
    private editorOpener: HTMLElement | null = null;   // create button to refocus when the editor closes
    private resizeObs: ResizeObserver | null = null;

    private hoverTimer = 0;
    private refreshTimer = 0;   // periodic re-render so the now-indicator ticks live
    private followTimer = 0;    // follow-now (state.followNow): periodic re-anchor on today
    private outputTimer = 0;    // debounces visibleStart/End writes so rapid nav = one query
    private filterTimer = 0;    // debounces the state.filter write while typing

    private enter = new EnterTracker();

    private gestures = new CalendarGestureController({
        env: () => {
            const p = this.props.props;
            return {
                selectable: this.selectable(),
                dayStartHour: p.dayStartHour, dayEndHour: p.dayEndHour, slotMinutes: p.slotMinutes
            };
        },
        canEdit: (ev) => this.canEdit(ev),
        // At release, ask about the event's row as bound now: a binding may have moved it
        // to a read-only calendar since the press.
        flags: (ev) => {
            const live = ev && liveRowOf(ev, this.lookupBase);
            return {
                editable: !!live && this.canEdit(live),
                selectable: this.selectable(),
                useEditor: this.useEditor(),
                useEditorForEdit: !!live && this.useEditorForEdit(live)
            };
        },
        scrollEl: () => this.scrollRef.current,
        monthEl: () => this.weeksRef.current,
        resolveColor: (ev) => styleResolveColor(this.props.props.categories, ev),
        hideHover: () => this.hideHover(),
        setPreview: (preview) => this.setState({ preview }),
        commit: (kind, g, preview) => this.commitGesture(kind, g, preview)
    });

    private miniDismiss = new DocDismiss(
        // Clicks inside the popover, or on the title toggle (which handles itself), don't close.
        ['.mustry-cal-mini', '.mustry-cal-title--btn'], () => this.closeMini());
    private dayPopDismiss = new DocDismiss(
        // Clicks inside the popover, or on a trigger (date number / "+N more"), manage themselves.
        ['.mustry-cal-daypop', '.mustry-cal-daynum', '.mustry-cal-more'], () => this.closeDayPop());

    constructor(props: ComponentProps<CalendarProps>) {
        super(props);
        this.state = {
            cursor: todayInZone(props.props.timezone), preview: null, hover: null, editor: null,
            mini: null, dayPop: null, monthCap: 3, narrow: false, dayStopIso: '', filterDraft: null
        };
    }

    /** The search draft gives way once `state.filter` holds the same text (the
     *  write echoed back): from then on the prop leads, so a script or binding
     *  that changes the filter shows in the box. */
    static getDerivedStateFromProps(props: ComponentProps<CalendarProps>, state: CalendarState): Partial<CalendarState> | null {
        return state.filterDraft !== null && state.filterDraft === props.props.filter ? { filterDraft: null } : null;
    }

    componentDidMount(): void {
        // data.events is the bound (often windowed) source; recurringEvents can
        // already be there while it is still on its way.
        this.enter.seed(this.allEvents(), !(this.props.props.events || []).length);
        this.syncOutput();
        this.scrollTimeGrid();
        // Re-measure the toolbar layout and month-cell capacity whenever the component is resized.
        if (typeof ResizeObserver !== 'undefined' && this.rootRef.current) {
            this.resizeObs = new ResizeObserver(() => {
                this.recomputeNarrow();
                this.recomputeMonthCap();
            });
            this.resizeObs.observe(this.rootRef.current);
        }
        this.recomputeNarrow();
        this.recomputeMonthCap();
        this.setupRefreshTimer();
        this.setupFollowTimer();
    }

    componentDidUpdate(prevProps: ComponentProps<CalendarProps>, prevState: CalendarState): void {
        const zoneCursor = this.zoneChangeCursor(prevProps.props);
        if (zoneCursor) {
            // Not following now: today moves with the zone, any other date stays. The
            // re-render publishes the window, so the old zone's is never written.
            this.setState({ cursor: zoneCursor }, () => this.scrollTimeGrid());
        } else {
            this.syncOutput();
        }
        if (prevState.editor && !this.state.editor && this.editorOpener) {
            this.editorOpener.focus();   // a keyboard user continues from the day they started on
            this.editorOpener = null;
        }
        if (prevProps.props.view !== this.props.props.view) {
            this.scrollTimeGrid();   // re-scroll the time grid after switching to week/day
        }
        this.enter.detect(this.allEvents(), () => this.forceUpdate());
        this.recomputeMonthCap();   // week-count (5/6) or view changes can change the fit
        if (prevProps.props.refreshSeconds !== this.props.props.refreshSeconds) {
            this.setupRefreshTimer();
        }
        if (prevProps.props.refreshSeconds !== this.props.props.refreshSeconds
                || prevProps.props.followNow !== this.props.props.followNow) {
            this.setupFollowTimer();
        } else if (this.props.props.followNow
                && prevProps.props.timezone !== this.props.props.timezone) {
            // A timezone change moves "today" — re-anchor immediately instead of
            // waiting out the next tick.
            this.tickFollow();
        }
    }

    /** The cursor a config.timezone change moves to, or null when it stays (or
     *  follow-now re-anchors it on its own tick). */
    private zoneChangeCursor(prev: CalendarProps): Date | null {
        const p = this.props.props;
        if (p.followNow || prev.timezone === p.timezone) {
            return null;
        }
        const now = new Date();
        const next = cursorAfterZoneChange(this.state.cursor, todayInZone(prev.timezone, now), todayInZone(p.timezone, now));
        return fmtDate(next) === fmtDate(this.state.cursor) ? null : next;
    }

    componentWillUnmount(): void {
        this.gestures.dispose();
        this.miniDismiss.close();
        this.dayPopDismiss.close();
        this.clearHoverTimer();
        this.enter.dispose();
        if (this.refreshTimer) {
            window.clearInterval(this.refreshTimer);
        }
        if (this.followTimer) {
            window.clearInterval(this.followTimer);
        }
        if (this.outputTimer) {
            window.clearTimeout(this.outputTimer);
        }
        if (this.filterTimer) {
            window.clearTimeout(this.filterTimer);
        }
        if (this.resizeObs) {
            this.resizeObs.disconnect();
        }
    }

    /** (Re)start the periodic re-render so time-sensitive bits (the now-indicator) stay live. */
    private setupRefreshTimer(): void {
        if (this.refreshTimer) {
            window.clearInterval(this.refreshTimer);
            this.refreshTimer = 0;
        }
        const sec = this.props.props.refreshSeconds;
        if (sec && sec > 0) {
            this.refreshTimer = window.setInterval(() => {
                // Don't re-render mid-interaction — it could dismiss an open native picker
                // in the editor, and it's pointless while a drag is in progress.
                if (this.state.editor || this.gestures.active) {
                    return;
                }
                this.forceUpdate();
            }, Math.max(1, sec) * 1000);
        }
    }

    // --- follow-now (live) mode ------------------------------------------------
    /** (Re)start the follow-now timer. Called on mount and whenever state.followNow
     *  or config.refreshSeconds changes; arming also snaps immediately, so a view
     *  pre-set to followNow (a wall display) opens live. */
    private setupFollowTimer(): void {
        if (this.followTimer) {
            window.clearInterval(this.followTimer);
            this.followTimer = 0;
        }
        if (this.props.props.followNow) {
            this.tickFollow();
            this.followTimer = window.setInterval(() => this.tickFollow(), followTickMs(this.props.props.refreshSeconds));
        }
    }

    /** One follow-now tick: re-anchor the cursor on today-in-zone the same way the
     *  Today button does, re-deriving the visible window for the current view.
     *  No-op (no setState, and therefore no window writes) while the cursor is
     *  already on today; deferred while the editor is open or a drag is in flight
     *  (same suppression as the now-indicator refresh). */
    private tickFollow(): void {
        if (this.state.editor || this.gestures.active) {
            return;
        }
        const zToday = todayInZone(this.props.props.timezone);
        if (followCursorStale(this.state.cursor, zToday)) {
            this.setState({ cursor: zToday }, () => this.scrollTimeGrid());
            return;
        }
        // Same-day tick: with scrollToNow on, keep the indicator in the visible band
        // (the grid scrolls vertically, so a current cursor alone doesn't show it).
        const el = this.scrollRef.current;
        const p = this.props.props;
        if (el && p.scrollToNow) {
            const y = ((nowMinutesInZone(p.timezone) - p.dayStartHour * 60) / 60) * this.hourPx();
            if (followScrollStale(el.scrollTop, el.clientHeight, y)) {
                this.scrollTimeGrid();
            }
        }
    }

    /** Manual navigation takes over from follow-now: write the two-way prop off.
     *  (Today re-anchors where follow-now would anyway, so it does NOT disarm;
     *  neither do view switches, legend toggles or event edits.) */
    private disarmFollow(nav: CalendarNav): void {
        if (this.props.props.followNow && followDisarms(nav)) {
            this.props.store.props.write('state.followNow', false);
        }
    }

    // `state.followNow` is two-way: the toolbar's Live toggle writes it back.
    private toggleFollowNow = (): void => {
        this.props.store.props.write('state.followNow', !this.props.props.followNow);
    };

    /** Whether the toolbar needs its wrapping layout to keep every button inside (#367). */
    private recomputeNarrow(): void {
        const narrow = !!this.rootRef.current && this.rootRef.current.offsetWidth < NARROW_PX;
        if (narrow !== this.state.narrow) {
            this.setState({ narrow });
        }
    }

    /** Measure how many event chips fit a month cell and store it (auto-fit → "+N more"). */
    private recomputeMonthCap(): void {
        if (this.props.props.view !== 'month') {
            return;
        }
        const weeks = this.weeksRef.current;
        const dayEl = weeks ? weeks.querySelector('.mustry-cal-day') as HTMLElement | null : null;
        if (!dayEl) {
            return;
        }
        const chip = weeks!.querySelector('.mustry-cal-mbar') as HTMLElement | null;
        const chipRow = (chip ? chip.getBoundingClientRect().height : 18) + 2;   // bar + gap
        const numEl = dayEl.querySelector('.mustry-cal-daynum') as HTMLElement | null;
        const numH = numEl ? numEl.getBoundingClientRect().height : 18;
        // clientHeight = content + padding; subtract vertical padding, the date row, and the row gap.
        const avail = dayEl.clientHeight - 6 - numH - 2;
        const cap = Math.max(1, Math.floor((avail + 2) / chipRow));   // +gap: last chip has no trailing gap
        if (cap !== this.state.monthCap) {
            this.setState({ monthCap: cap });
        }
    }

    /** Enter-animation class for an event chip. */
    /** Both event sources, merged raw (unexpanded): the enter tracker's id
     *  universe. Recurring occurrences match their series id, so a series left
     *  out here would fade in on every render. */
    private allEvents(): CalEvent[] {
        return [...(this.props.props.events || []), ...(this.props.props.recurringEvents || [])];
    }

    private enterClass(ev: CalEvent): string {
        return this.enter.enterClass(ev);
    }

    private fireEvent(name: string, payload: object): void {
        if (this.props.eventsEnabled) {
            this.props.componentEvents.fireComponentEvent(name, payload);
        }
    }

    /**
     * Fires `onChange` for ANY data mutation (create / edit / delete / move / resize).
     * The spec's `event` is always the resulting event with its final start/end, so a
     * single handler can persist or trigger downstream logic without caring which
     * gesture produced it; `previous` (absent on create) is that event before the
     * change, for audit trails and conflict checks. This is the one "the data should change" event; onEventClick /
     * onDateClick / onSelect are the "the user did something" intent events.
     */
    private fireSpec(spec: ChangeSpec): void {
        this.enter.edited();
        this.fireEvent('onChange', {
            action: spec.action, event: spec.event,
            ...(spec.previous ? { previous: spec.previous } : {}),
            ...(spec.extra || {})
        });
    }

    // --- hover detail popover ---------------------------------------------
    private clearHoverTimer(): void {
        if (this.hoverTimer) {
            window.clearTimeout(this.hoverTimer);
            this.hoverTimer = 0;
        }
    }

    private hideHover(): void {
        this.clearHoverTimer();
        if (this.state.hover) {
            this.setState({ hover: null });
        }
    }

    private onEventHover = (ev: CalEvent, e: React.MouseEvent): void => {
        if (this.gestures.active) {
            return;   // no detail popovers while a drag is in flight
        }
        const rect = visibleEventRect(e.currentTarget as HTMLElement);
        this.clearHoverTimer();
        this.hoverTimer = window.setTimeout(() => this.setState({ hover: { event: ev, rect } }), 350);
    };

    private onEventLeave = (): void => {
        const shown = this.state.hover;
        if (shown && safeEventUrl(shown.event.url)) {
            // The popover holds a link: give the pointer time to reach its Join
            // row, which can sit below a wide event. Entering the row cancels
            // this (keepHover).
            this.clearHoverTimer();
            this.hoverTimer = window.setTimeout(() => this.hideHover(), 500);
            return;
        }
        this.hideHover();
    };

    private keepHover = (): void => {
        this.clearHoverTimer();
    };

    private leavePopover = (): void => {
        // Short delay: back onto the event, its mouseenter cancels this instead
        // of the popover closing and reopening (flicker).
        this.clearHoverTimer();
        this.hoverTimer = window.setTimeout(() => this.hideHover(), 150);
    };

    /** Common hover props for any event element (chip / block / list row). */
    private hoverProps(ev: CalEvent): { onMouseEnter: (e: React.MouseEvent) => void; onMouseLeave: () => void } {
        return { onMouseEnter: (e) => this.onEventHover(ev, e), onMouseLeave: this.onEventLeave };
    }

    // --- calendars (data.calendars) ---------------------------------------
    /** Whether the user may drag, resize, edit or delete this event: config.editable,
     *  and its calendar must allow it (see calendarAllowsEdit). Every gate asks this,
     *  so a read-only calendar's event can't be changed by pointer, touch or key. */
    private canEdit(ev: CalEvent): boolean {
        return this.props.props.editable && calendarAllowsEdit(this.props.props.calendars, ev);
    }

    /** config.selectable, unless calendars are configured and none of them is
     *  writable: then there is nowhere to create an event, so creating is off. */
    private selectable(): boolean {
        return this.props.props.selectable && canCreateEvents(this.props.props.calendars);
    }

    // --- built-in new-event editor ----------------------------------------
    /** Whether a create gesture should open the built-in editor (vs firing onSelect). */
    private useEditor(): boolean {
        return this.props.props.builtInEditor && this.selectable();
    }

    /** Default category for a new event: the first configured category, or none. */
    private defaultCategory(): string {
        const cats = this.props.props.categories || [];
        return cats.length ? cats[0].id : '';
    }

    private openEditor(startIso: string, endIso: string, allDay: boolean): void {
        this.hideHover();
        const p = this.props.props;
        this.setState({
            editor: editorForCreate(startIso, endIso, allDay, this.defaultCategory(), defaultCalendarId(p.calendars, p.hiddenCalendars))
        });
    }

    /** Whether clicking an existing event opens the built-in editor (vs firing onEventClick).
     *  A read-only calendar's event fires onEventClick instead. */
    private useEditorForEdit(ev: CalEvent): boolean {
        return this.props.props.builtInEditor && this.canEdit(ev);
    }

    /** The raw (unexpanded) base event for a series id, looked up in the bound data. */
    private baseEventById(id: string): CalEvent | undefined {
        // A series can be bound via `events` OR the always-loaded `recurringEvents`.
        const p = this.props.props;
        return [...(p.events || []), ...(p.recurringEvents || [])].find((e) => e && e.id === id);
    }

    private lookupBase = (id: string): CalEvent | undefined => this.baseEventById(id);

    /** Open the built-in editor pre-filled from an existing event, to edit it in place. */
    private openEditorForEvent(ev: CalEvent): void {
        this.hideHover();
        this.setState({ editor: editorForEvent(ev, (id) => this.baseEventById(id)) });
    }

    private updateEditor(patch: Partial<Editor>): void {
        this.setState((s) => (s.editor ? { editor: { ...s.editor, ...patch } } : null));
    }

    private toggleEditorAllDay(allDay: boolean): void {
        const ed = this.state.editor;
        if (ed) {
            this.updateEditor(toggleAllDayPatch(ed, allDay));
        }
    }

    private editorCancel = (): void => {
        this.setState({ editor: null });
    };

    private editorSave = (): void => {
        const ed = this.state.editor;
        if (!ed) {
            return;
        }
        if (editorProblem(ed, this.props.props.timezone, this.lookupBase, this.props.props.calendars)) {
            return;   // Save is disabled then; never write a range that ends before it starts
        }
        this.fireSpec(editorSaveSpec(ed, this.props.props.timezone, this.lookupBase));
        this.setState({ editor: null });
    };

    private editorDelete = (): void => {
        const ed = this.state.editor;
        const spec = ed && editorCalendarsAllow(ed, this.props.props.calendars, false, this.lookupBase) ? editorDeleteSpec(ed, this.props.props.timezone, this.lookupBase) : null;
        if (!spec) {
            return;
        }
        this.fireSpec(spec);
        this.setState({ editor: null });
    };

    // --- window / ranges ---------------------------------------------------
    private firstDay(): number {
        return weekStartDay(this.props.props.weekStart);
    }

    private days(): DayCol[] {
        const { showWeekends } = this.props.props;
        const zToday = todayInZone(this.props.props.timezone);
        if (this.props.props.view === 'day') {
            const d = this.state.cursor;
            const dow = d.getDay();
            return [{ iso: fmtDate(d), date: d, isToday: fmtDate(d) === fmtDate(zToday), isWeekend: dow === 0 || dow === 6 }];
        }
        if (this.props.props.view === 'workweek') {
            return workWeekDays(this.state.cursor, this.firstDay(), this.props.props.workDays, zToday);
        }
        return weekDays(this.state.cursor, this.firstDay(), showWeekends, zToday);
    }

    private monthGrid(): MonthGrid {
        return buildMonthGrid(startOfMonth(this.state.cursor), this.firstDay(), this.props.props.showWeekends, todayInZone(this.props.props.timezone));
    }

    private visibleRange(): { start: string; end: string } {
        if (this.props.props.view === 'month') {
            const g = this.monthGrid();
            return { start: g.visibleStart, end: g.visibleEnd };
        }
        const cols = this.days();
        return { start: cols[0].iso, end: fmtDate(addDays(cols[cols.length - 1].date, 1)) };
    }

    private syncOutput(): void {
        const r = this.visibleRange();
        // The same dates as UTC epoch-ms instants of their zone-local midnights, so
        // epoch/t_stamp queries can bind directly. In the signature too: a timezone
        // change moves the instants without touching the ISO dates, and must still
        // trigger exactly one write.
        const win = visibleRangeMs(r.start, r.end, this.props.props.timezone);
        const sig = `${this.props.props.view}|${r.start}|${r.end}|${win.startMs}|${win.endMs}`;
        if (sig === this.lastOutputSig) {
            return;
        }
        if (this.lastOutputSig) {
            this.enter.navigated();   // a windowed binding refetches: its rows are loads, not creates
        }
        this.lastOutputSig = sig;
        const write = (): void => {
            this.outputTimer = 0;
            const w = this.props.store.props;
            w.write('output.visibleStart', r.start);
            w.write('output.visibleEnd', r.end);
            w.write('output.visibleStartMs', win.startMs);
            w.write('output.visibleEndMs', win.endMs);
        };
        // Debounce so a flurry of prev/next taps coalesces into a single window write
        // (and therefore one bound query), keeping the last range.
        if (this.outputTimer) {
            window.clearTimeout(this.outputTimer);
        }
        const ms = this.props.props.refetchDebounceMs;
        if (ms > 0) {
            this.outputTimer = window.setTimeout(write, ms);
        } else {
            write();
        }
    }

    /** Pixels-per-hour for the current grid resolution (must match TimeGrid's). */
    private hourPx(): number {
        return hourHeightPx(this.props.props.slotMinutes);
    }

    /** Position the time-grid scroll: centre on "now" when scrollToNow is on and today is
     *  in view, otherwise scroll to the configured scrollToHour. */
    private scrollTimeGrid(): void {
        const el = this.scrollRef.current;
        if (!el) {
            return;   // not the week/day time-grid (no scroll container)
        }
        const { scrollToNow, scrollToHour, dayStartHour, timezone } = this.props.props;
        const winStart = dayStartHour * 60;
        const todayVisible = this.days().some((c) => c.iso === fmtDate(todayInZone(timezone)));
        if (scrollToNow && todayVisible) {
            const y = ((nowMinutesInZone(timezone) - winStart) / 60) * this.hourPx();
            const max = el.scrollHeight - el.clientHeight;
            el.scrollTop = Math.max(0, Math.min(y - el.clientHeight / 2, max));   // centre "now"
        } else {
            el.scrollTop = Math.max(0, (scrollToHour - dayStartHour) * this.hourPx());
        }
    }

    // --- editing gestures (week/day) --------------------------------------
    private eventPayload(ev: CalEvent): object {
        const tz = this.props.props.timezone;
        return {
            id: ev.id || '', title: ev.title || '',
            start: emitWall(ev.start || '', !!ev.allDay, tz),
            end: ev.end ? emitWall(ev.end, !!ev.allDay, tz) : '',
            allDay: !!ev.allDay, category: ev.category || '',
            ...(ev.calendarId ? { calendarId: ev.calendarId } : {})
        };
    }

    /** Fire a committed move/resize, unless a DST gap would leave the event ending
     *  at or before its start. Nothing fires then, so the event stays where it was. */
    private commitDrag(action: 'move' | 'resize', ev: CalEvent, over: { start?: string; end?: string }): void {
        const tz = this.props.props.timezone;
        if (gestureKeepsOrder(ev, over, tz)) {
            this.fireSpec(moveResizeSpec(action, ev, over, tz));
        }
    }

    /** Apply a released gesture — the controller's commitDecision outcome — to the component. */
    private commitGesture(kind: CommitKind, g: Gesture, preview: Preview | null): void {
        const tz = this.props.props.timezone;
        switch (kind) {
            case 'editEvent':
                this.openEditorForEvent(g.ev!);
                break;
            case 'eventClick':
                this.fireEvent('onEventClick', this.eventPayload(g.ev!));
                break;
            case 'move': {
                if (g.surface === 'month') {
                    // Whole-day move: shift start/end by the dragged day delta, keep the time.
                    const from = parseDate(g.origDayIso);
                    const to = parseDate(preview!.dayIso);
                    const delta = from && to ? daysBetween(from, to) : 0;
                    if (delta === 0) {
                        // Dropped back on its own day: a sloppy click, not a move.
                        this.commitGesture(this.useEditorForEdit(g.ev!) ? 'editEvent' : 'eventClick', g, preview);
                        break;
                    }
                    this.commitDrag('move', g.ev!, {
                        start: shiftWallDays(g.ev!.start, delta),
                        end: g.ev!.end ? shiftWallDays(g.ev!.end, delta) : undefined
                    });
                    break;
                }
                if (preview!.dayIso === g.origDayIso && preview!.startMin === g.origStartMin) {
                    // Snapping pulled the bar back where it started: treat as a click.
                    this.commitGesture(this.useEditorForEdit(g.ev!) ? 'editEvent' : 'eventClick', g, preview);
                    break;
                }
                this.commitDrag('move', g.ev!, {
                    start: isoDateTime(preview!.dayIso, preview!.startMin),
                    end: isoDateTime(preview!.dayIso, preview!.endMin)
                });
                break;
            }
            case 'resize':
                if (isNoopResize(g.origStartMin, g.origEndMin, preview!.startMin, preview!.endMin)) {
                    break;   // snapping pulled the edge back to the original times: not a change
                }
                this.commitDrag('resize', g.ev!, g.edge === 'start'
                    // Start-edge resize moves the start only (the end — possibly on a later day — stays put).
                    ? { start: isoDateTime(preview!.dayIso, preview!.startMin) }
                    : { end: isoDateTime(preview!.dayIso, preview!.endMin) });
                break;
            case 'selectEditor':
                this.openEditor(isoDateTime(preview!.dayIso, preview!.startMin), isoDateTime(preview!.dayIso, preview!.endMin), false);
                break;
            case 'select': {
                const start = isoDateTime(preview!.dayIso, preview!.startMin);
                const end = isoDateTime(preview!.dayIso, preview!.endMin);
                // A range a DST gap collapses is no selection: the editor path refuses it too.
                if (resolvesForward(start, end, tz)) {
                    this.fireEvent('onSelect', { start: emitWall(start, false, tz), end: emitWall(end, false, tz), allDay: false });
                }
                break;
            }
            case 'createEditor':
                // a plain click on empty time -> editor with a default one-hour slot
                this.openEditor(isoDateTime(g.origDayIso, 9 * 60), isoDateTime(g.origDayIso, 10 * 60), false);
                break;
            case 'dateClick':
                this.fireEvent('onDateClick', { date: g.origDayIso });
                break;
            default:
                break;
        }
    }

    // --- navigation --------------------------------------------------------
    private step(dir: number): void {
        this.disarmFollow('page');
        const view = this.props.props.view;
        const cursor = this.state.cursor;
        const next = view === 'month' ? addMonths(cursor, dir)
            : view === 'day' ? addDays(cursor, dir)
                : addDays(cursor, dir * 7);   // week, work week and list page by week
        this.setState({ cursor: next });
    }

    private prev = (): void => this.step(-1);
    private next = (): void => this.step(1);
    private goToday = (): void => this.setState({ cursor: todayInZone(this.props.props.timezone) }, () => this.scrollTimeGrid());

    // `state.view` is the single source of truth and is two-way: switching the view
    // writes it back so a binding / script can read (and set) the current view.
    private setView(view: CalView): void {
        this.props.store.props.write('state.view', view);
    }

    /** Export the loaded events (windowed + recurring definitions) to a CSV file (downloaded client-side). */
    private exportCsv = (): void => {
        const p = this.props.props;
        const csv = eventsToCsv(p.events || [], p.recurringEvents || []);
        downloadFile([CSV_BOM, csv], 'text/csv;charset=utf-8;', 'calendar-events.csv');
    };

    /** Export the loaded events (windowed + recurring definitions) to an .ics file (downloaded client-side). */
    private exportIcs = (): void => {
        const p = this.props.props;
        const ics = eventsToIcs(p.events || [], p.recurringEvents || [], p.categories || [], {
            timezone: p.timezone, now: new Date(), defaultDurationMin: DEFAULT_DUR_MIN
        });
        downloadFile([ics], 'text/calendar;charset=utf-8;', 'calendar-events.ics');
    };

    // --- mini-month navigator (popover from the toolbar title) -------------
    private toggleMini = (e: React.MouseEvent): void => {
        if (this.state.mini) {
            this.closeMini();
            return;
        }
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        this.setState((s) => ({
            mini: {
                rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
                month: startOfMonth(s.cursor)
            }
        }));
        this.miniDismiss.open();
    };

    private miniStep(dir: number): void {
        const m = this.state.mini;
        if (m) {
            this.setState({ mini: { ...m, month: addMonths(m.month, dir) } });
        }
    }

    /** Pick a day in the mini grid: jump the main calendar there (keeping the current view) and close. */
    private miniPick(iso: string): void {
        const d = parseDate(iso);
        this.closeMini();
        if (d) {
            this.disarmFollow('miniPick');
            this.setState({ cursor: d });
        }
    }

    private closeMini(): void {
        this.miniDismiss.close();
        if (this.state.mini) {
            this.setState({ mini: null });
        }
    }

    // --- month-view "all events for a day" popover ------------------------
    private openDayPop(iso: string, e: React.MouseEvent): void {
        e.stopPropagation();   // don't let the cell's create-click fire too
        const cell = (e.currentTarget as HTMLElement).closest('.mustry-cal-day') as HTMLElement | null;
        const r = (cell || (e.currentTarget as HTMLElement)).getBoundingClientRect();
        this.hideHover();
        this.setState({ dayPop: { iso, rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right } } });
        this.dayPopDismiss.open();
    }

    private closeDayPop(): void {
        this.dayPopDismiss.close();
        if (this.state.dayPop) {
            this.setState({ dayPop: null });
        }
    }

    /** Click an event inside the day popover: close it, then edit (built-in editor) or fire onEventClick. */
    private activateFromDayPop = (ev: CalEvent, e: React.MouseEvent): void => {
        this.closeDayPop();
        this.onEventClick(ev, e);
    };

    // --- search filter -----------------------------------------------------
    /** The text the search box and the filter use: the draft while typing, else
     *  `state.filter`, the two-way source of truth. */
    private searchText(): string {
        return this.state.filterDraft !== null ? this.state.filterDraft : this.props.props.filter;
    }

    /** Typing in the toolbar search box: filter at once on the draft, and write
     *  `state.filter` back after a pause so a binding sees words, not keystrokes. */
    private onSearch = (text: string): void => {
        this.setState({ filterDraft: text });
        if (this.filterTimer) {
            window.clearTimeout(this.filterTimer);
        }
        this.filterTimer = window.setTimeout(() => {
            this.filterTimer = 0;
            this.props.store.props.write('state.filter', text);
        }, 250);
    };

    // --- category legend filter -------------------------------------------
    /** Toggle a category's visibility (legend click). `state.hiddenCategories` is
     *  two-way and the source of truth: the toggle writes the next array back and
     *  the re-render applies the filter (pre-set / bound ids hide from first render). */
    private toggleCategory(id: string): void {
        this.props.store.props.write('state.hiddenCategories',
            toggleHiddenId(this.props.props.hiddenCategories || [], id));
    }

    /** Toggle a calendar's visibility (calendar list click): writes the next
     *  `state.hiddenCalendars` back, the same two-way contract as the categories. */
    private toggleCalendar(id: string): void {
        this.props.store.props.write('state.hiddenCalendars',
            toggleHiddenId(this.props.props.hiddenCalendars || [], id));
    }

    private onEventClick = (ev: CalEvent, e: React.MouseEvent): void => {
        e.stopPropagation();
        if (this.useEditorForEdit(ev)) {
            this.openEditorForEvent(ev);
            return;
        }
        this.fireEvent('onEventClick', {
            id: ev.id || '', title: ev.title || '', start: ev.start || '',
            end: ev.end || '', allDay: !!ev.allDay,
            ...(ev.calendarId ? { calendarId: ev.calendarId } : {})
        });
    };

    private onDayClick = (iso: string): void => {
        // A pointer press has already closed the popovers (DocDismiss); a key press hasn't.
        this.closeDayPop();
        this.closeMini();
        if (this.useEditor()) {
            const focused = document.activeElement as HTMLElement | null;
            this.editorOpener = focused && focused.classList.contains('mustry-cal-daycreate') ? focused : null;
            this.openEditor(iso, iso, true);   // month: an all-day event on that day
        } else {
            this.fireEvent('onDateClick', { date: iso });
        }
    };

    /** Enter/Space on a week/day column's day head (#250): what a plain click on that
     *  column's empty time does. The editor opens on the same default 09:00-10:00 slot
     *  (commitGesture 'createEditor'); otherwise onDateClick carries the date alone. */
    private onColumnKey = (iso: string): void => {
        this.hideHover();   // a pointer press on empty time hides it too (startCreate)
        this.closeDayPop();
        this.closeMini();
        if (this.useEditor()) {
            const focused = document.activeElement as HTMLElement | null;
            this.editorOpener = focused && focused.classList.contains('mustry-cal-tg-daycreate') ? focused : null;
            this.openEditor(isoDateTime(iso, 9 * 60), isoDateTime(iso, 10 * 60), false);
        } else {
            this.fireEvent('onDateClick', { date: iso });
        }
    };

    // --- toolbar -----------------------------------------------------------
    private title(): string {
        const { locale } = this.props.props;
        if (this.props.props.view === 'month') {
            return monthLabel(this.state.cursor, locale);
        }
        if (this.props.props.view === 'day') {
            return intlFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                .format(this.state.cursor);
        }
        const cols = this.days();
        const a = cols[0].date;
        const b = cols[cols.length - 1].date;
        const dm = intlFormat(locale, { day: 'numeric', month: 'short' });
        const dmy = intlFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
        return `${dm.format(a)} – ${dmy.format(b)}`;
    }

    /** The ISO week shown after the title in week/day view ('' = off or month/list). */
    private weekLabel(): string {
        const p = this.props.props;
        if (!p.showWeekNumbers || p.view === 'month' || p.view === 'list') {
            return '';
        }
        const n = p.view === 'day' ? isoWeek(this.state.cursor) : displayWeekNumber(this.state.cursor, this.firstDay());
        return p.labels.weekNumber.replace('{n}', String(n));
    }

    /** The events for the list and the day popover. A background band is a row
     *  with its title there, so the search matches it like any event. */
    private rowEvents(): CalEvent[] {
        return filterEventsByText(this.visibleEvents(), this.searchText(), false);
    }

    /** Whether the shown days had events that the search alone hid. Only then does
     *  an empty list say "No events match the search"; with nothing to find, the
     *  author's empty message (config.emptyMessage) stays. */
    private searchHidAll(): boolean {
        return searchHidEvents(this.searchText(), this.windowEvents().unsearched, this.days().map((c) => c.iso));
    }

    private renderList(): React.ReactNode {
        return (
            <ListView
                cols={this.days()}
                events={this.rowEvents()}
                locale={this.props.props.locale}
                categories={this.props.props.categories}
                emptyMessage={this.searchHidAll() ? this.props.props.labels.noMatches : this.emptyText()}
                labels={this.props.props.labels}
                enterClass={(ev) => this.enterClass(ev)}
                hoverProps={(ev) => this.hoverProps(ev)}
                onEventClick={(ev, e) => this.onEventClick(ev, e)}
            />
        );
    }

    /** No events configured at all (neither source) and not mid-fetch — drives the empty badge. */
    /** Empty-badge / list-empty text: the schema default follows the locale pack. */
    private emptyText(): string {
        const p = this.props.props;
        return emptyMessageText(p.emptyMessage, p.labels.noEvents);
    }

    private isConfiguredEmpty(): boolean {
        const p = this.props.props;
        return !p.loading && (p.events || []).length === 0 && (p.recurringEvents || []).length === 0;
    }

    /** A short "how it works / how to add events" hint for the empty-state badge tooltip,
     *  tailored to whether this calendar actually lets the user create events. */
    private emptyHint(): string {
        const p = this.props.props;
        // Without calendars this is the rule it always was; with them, no create
        // hint once no calendar takes new events.
        const canCreate = (p.editable && p.builtInEditor && canCreateEvents(p.calendars)) || this.selectable();
        return [p.labels.emptyHintIntro, canCreate ? p.labels.emptyHintCreate : p.labels.emptyHintBind].join('\n');
    }

    private renderToolbar(): React.ReactNode {
        return (
            <Toolbar
                title={this.title()}
                weekLabel={this.weekLabel()}
                showWeekNumbers={this.props.props.showWeekNumbers}
                view={this.props.props.view}
                showMiniNav={this.props.props.showMiniNav}
                miniOpen={!!this.state.mini}
                showExport={this.props.props.showExport}
                showExportIcs={this.props.props.showExportIcs}
                showSearch={this.props.props.showSearch}
                showWorkWeek={this.props.props.showWorkWeek}
                narrow={this.state.narrow}
                search={this.searchText()}
                emptyLabel={this.isConfiguredEmpty() ? this.emptyText() : ''}
                emptyHint={this.emptyHint()}
                followNow={this.props.props.followNow}
                labels={this.props.props.labels}
                onToggleMini={this.toggleMini}
                onSetView={(v) => this.setView(v)}
                onExport={this.exportCsv}
                onExportIcs={this.exportIcs}
                onSearch={this.onSearch}
                onToggleFollow={this.toggleFollowNow}
                onPrev={this.prev}
                onToday={this.goToday}
                onNext={this.next}
            />
        );
    }

    // --- month view --------------------------------------------------------
    private renderMonth(): React.ReactNode {
        const p = this.state.preview;
        const monthDrag = p && p.surface === 'month' ? p : null;
        const grid = this.monthGrid();
        return (
            <MonthView
                grid={grid}
                events={this.visibleEvents()}
                locale={this.props.props.locale}
                monthCap={this.state.monthCap}
                weekNumbers={this.props.props.showWeekNumbers
                    ? grid.weeks.map((week) => displayWeekNumber(week[0].date, this.firstDay())) : null}
                categories={this.props.props.categories}
                labels={this.props.props.labels}
                weeksRef={this.weeksRef}
                canEdit={(ev) => this.canEdit(ev)}
                opensEditor={this.useEditor()}
                dragEventId={monthDrag ? monthDrag.eventId || '' : ''}
                dropDayIso={monthDrag ? monthDrag.dayIso : ''}
                dayStopIso={this.state.dayStopIso}
                enterClass={(ev) => this.enterClass(ev)}
                hoverProps={(ev) => this.hoverProps(ev)}
                onDayClick={(iso) => this.onDayClick(iso)}
                onDayStop={(iso) => this.setState({ dayStopIso: iso })}
                openDayPop={(iso, e) => this.openDayPop(iso, e)}
                onEventClick={(ev, e) => this.onEventClick(ev, e)}
                onStartMove={(ev, e) => this.gestures.startMonthMove(ev, e)}
            />
        );
    }

    private renderHoverPopover(): React.ReactNode {
        if (!this.state.hover) {
            return null;
        }
        return (
            <HoverPopover
                hover={this.state.hover} locale={this.props.props.locale}
                categories={this.props.props.categories} labels={this.props.props.labels}
                calendar={calendarOf(this.props.props.calendars, this.state.hover.event)}
                onEnter={this.keepHover} onLeave={this.leavePopover}
            />
        );
    }

    /** The built-in new-event editor popover (centered modal, portaled to body). */
    private renderEditor(): React.ReactNode {
        const ed = this.state.editor;
        if (!ed) {
            return null;
        }
        return (
            <EventEditor
                editor={ed}
                categories={this.props.props.categories || []}
                calendars={this.props.props.calendars}
                timezone={this.props.props.timezone}
                baseEventById={this.lookupBase}
                locale={this.props.props.locale}
                labels={this.props.props.labels}
                onUpdate={(patch) => this.updateEditor(patch)}
                onToggleAllDay={(allDay) => this.toggleEditorAllDay(allDay)}
                onCancel={this.editorCancel}
                onSave={this.editorSave}
                onDelete={this.editorDelete}
            />
        );
    }

    private visibleEventsMemo: { deps: unknown[]; events: CalEvent[]; unsearched: CalEvent[] } | null = null;

    /** The events to render for the current window, with recurring series expanded.
     *  Recomputed only when an input changes, NOT on each hover/preview setState:
     *  a drag re-renders per pointer move, and zone-converting every event each
     *  move made drags stutter on large calendars. */
    private visibleEvents(): CalEvent[] {
        return this.windowEvents().events;
    }

    /** `events` (what visibleEvents returns) plus `unsearched`, the same window
     *  before the search, memoised together. */
    private windowEvents(): { events: CalEvent[]; unsearched: CalEvent[] } {
        const p = this.props.props;
        const tz = p.timezone;
        const r = this.visibleRange();
        const s = parseDate(r.start) || todayInZone(tz);
        const e = parseDate(r.end) || todayInZone(tz);
        const query = this.searchText();
        const deps: unknown[] = [
            p.events, p.recurringEvents, p.hiddenCategories, p.calendars, p.hiddenCalendars, query, tz, s.getTime(), e.getTime()
        ];
        const m = this.visibleEventsMemo;
        if (m && m.deps.every((d, i) => d === deps[i])) {
            return m;
        }
        // Merge the windowed `events` with the always-loaded `recurringEvents` so a windowed
        // query never drops a series (each binding stays trivially correct).
        const merged = [...(p.events || []), ...(p.recurringEvents || [])];
        // Normalise absolute instants (offset / Z / epoch) to naive wall-clock in the
        // display zone, so all downstream grid/layout logic runs in plant-local terms.
        // (All-day / date-only values pass through unchanged.) Colour stays raw and is
        // resolved at render time, so editing/moving never bakes a category colour on.
        // Calendars: a hidden calendar's events go before anything is laid out (so
        // nothing of them can be dragged, clicked or counted), and the drawn copies
        // carry their calendar's colour as a tag no payload reads.
        const zoned = filterHiddenCalendars(merged, p.calendars, p.hiddenCalendars).map((ev) => withCalendarColor({
            ...ev,
            start: instantToZonedIso(ev.start, tz),
            end: ev.end != null ? instantToZonedIso(ev.end, tz) : undefined
        }, p.calendars));
        // Legend filter: state.hiddenCategories is the source of truth, so a pre-set
        // (or bound) value hides those categories from the very first render. The
        // search applies on top (an event must pass both), after expansion so each
        // occurrence matches on its series' text. Filtering here, before any layout,
        // makes the month "+N more" count, the day popover and the list show
        // matches only.
        const unsearched = filterHiddenCategories(expandEvents(zoned, s, e, tz), p.hiddenCategories || []);
        const events = filterEventsByText(unsearched, query);
        this.visibleEventsMemo = { deps, events, unsearched };
        return this.visibleEventsMemo;
    }

    private renderTimeGrid(): React.ReactNode {
        return (
            <TimeGrid
                cols={this.days()}
                events={this.visibleEvents()}
                locale={this.props.props.locale}
                view={this.props.props.view}
                canEdit={(ev) => this.canEdit(ev)}
                dayStartHour={this.props.props.dayStartHour}
                dayEndHour={this.props.props.dayEndHour}
                slotMinutes={this.props.props.slotMinutes}
                shifts={this.props.props.shifts}
                workHours={this.props.props.workHours}
                workDays={this.props.props.workDays}
                nowMinutes={nowMinutesInZone(this.props.props.timezone)}
                preview={this.state.preview}
                categories={this.props.props.categories}
                labels={this.props.props.labels}
                scrollRef={this.scrollRef}
                enterClass={(ev) => this.enterClass(ev)}
                hoverProps={(ev) => this.hoverProps(ev)}
                onEventClick={(ev, e) => this.onEventClick(ev, e)}
                onStartCreate={(iso, e) => this.gestures.startCreate(iso, e)}
                onStartMove={(ev, e) => this.gestures.startMove(ev, e)}
                onStartResize={(ev, edge, e) => this.gestures.startResize(ev, edge, e)}
                onScroll={() => this.hideHover()}
                opensEditor={this.useEditor()}
                dayStopIso={this.state.dayStopIso}
                onDayStop={(iso) => this.setState({ dayStopIso: iso })}
                onColumnKey={this.onColumnKey}
            />
        );
    }

    /** Mini-month navigator — a compact month grid in a popover anchored under the title. */
    private renderMini(): React.ReactNode {
        const m = this.state.mini;
        if (!m) {
            return null;
        }
        return (
            <MiniMonthNav
                mini={m}
                locale={this.props.props.locale}
                timezone={this.props.props.timezone}
                firstDay={this.firstDay()}
                range={this.visibleRange()}
                cursorIso={fmtDate(this.state.cursor)}
                showRange={this.props.props.view !== 'month'}
                labels={this.props.props.labels}
                onStep={(dir) => this.miniStep(dir)}
                onPick={(iso) => this.miniPick(iso)}
            />
        );
    }

    private renderLegend(): React.ReactNode {
        if (!this.props.props.showLegend) {
            return null;
        }
        return (
            <Legend
                calendars={listedCalendars(this.props.props.calendars)}
                hiddenCals={new Set(this.props.props.hiddenCalendars || [])}
                onToggleCalendar={(id) => this.toggleCalendar(id)}
                categories={this.props.props.categories || []}
                hiddenCats={new Set(this.props.props.hiddenCategories || [])}
                onToggle={(id) => this.toggleCategory(id)}
                labels={this.props.props.labels}
            />
        );
    }

    /** Month-view popover listing every event for one day (from "+N more" / the date number). */
    private renderDayPop(): React.ReactNode {
        const dp = this.state.dayPop;
        if (!dp) {
            return null;
        }
        const { labels } = this.props.props;
        return (
            <DayPopover
                dayPop={dp}
                events={groupEventsByDay(this.rowEvents())[dp.iso] || []}
                locale={this.props.props.locale}
                categories={this.props.props.categories}
                labels={labels}
                emptyText={searchHidEvents(this.searchText(), this.windowEvents().unsearched, [dp.iso]) ? labels.noMatches : labels.noEvents}
                onActivate={(ev, e) => this.activateFromDayPop(ev, e)}
            />
        );
    }

    render(): React.ReactNode {
        const { showToolbar, loading } = this.props.props;
        return (
            <div {...this.props.emit({ classes: loading ? ['mustry-calendar', 'mustry-cal-loading'] : ['mustry-calendar'] })} ref={this.rootRef}>
                {showToolbar && this.renderToolbar()}
                {loading && <div className="mustry-cal-loading-bar" aria-hidden="true" />}
                {this.props.props.view === 'month' ? this.renderMonth()
                    : this.props.props.view === 'list' ? this.renderList()
                        : this.renderTimeGrid()}
                {this.renderLegend()}
                {this.renderHoverPopover()}
                {this.renderEditor()}
                {this.renderMini()}
                {this.renderDayPop()}
            </div>
        );
    }
}

export class CalendarMeta implements ComponentMeta {

    getComponentType(): string {
        return COMPONENT_TYPE;
    }

    getViewComponent(): PComponent {
        // PComponent is typed over PlainObject props; getPropsReducer below is
        // what actually guarantees the shape this class receives.
        return Calendar as unknown as PComponent;
    }

    getDefaultSize(): Size2d {
        return { width: 720, height: 560 };
    }

    getPropsReducer(tree: PropertyTree): CalendarProps {
        return mapCalendarProps(tree);
    }
}
