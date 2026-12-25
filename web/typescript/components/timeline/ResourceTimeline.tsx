import * as React from 'react';
import {
    Component,
    ComponentMeta,
    ComponentProps,
    PComponent,
    PropertyTree,
    Size2d
} from '@inductiveautomation/perspective-client';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { CSV_BOM } from '../../shared/csv';
import { downloadFile } from '../../shared/download';
import { addDays, fmtDate, msToZonedIso, pad2, parseDate, resolveZoned, toEpochMs, wallOfDay, zoneWallClock } from '../../shared/dateUtils';
import { expandEvents, occurrenceOf } from '../../shared/recurrence';
import { resolveColor } from '../../shared/eventStyle';
import { EnterTracker } from '../../shared/enterAnimation';
import { emptyMessageText } from '../../shared/labelPacks';
import { DocDismiss } from '../../shared/dismiss';
import { MiniMonthNav, MiniNav } from '../../shared/MiniMonthNav';
import { addMonths, startOfMonth, weekStartDay } from '../../shared/dateUtils';
import {
    BarLayout, CustomWindow, RowItem, TickRows, TimeScale, TimelineEvent, TimelineNav, TimelineZoom, anchorAfterZoneChange,
    buildRows, buildTicks, containingAnchorMs, containingCustomWindow, customScale, customTickStepMs, customWindow,
    customWindowOnDate, customZoom, focusScrollLeft, followAnchorMs, followDisarms, followScrollLeft, followTickMs,
    KeptFocus, barMinPx, isConfiguredEmpty, isSubHourZoom, keptFocusMs, layoutRowBands, layoutRowBars, msToPx, nowTickMs, pageAnchorMs,
    pageCustomWindow, resolveSnapMinutes, rezoomFocusMs, scaleWidth, timelineEventsToCsv, timelineEventsToIcs, windowFor, windowOutputs,
    zoneMidnightMs, zonedFormat
} from './timelineLogic';
import { TimelineProps, mapTimelineProps } from './timelineProps';
import { TimelineHover, TimelineHoverInfo } from './TimelineHover';
import { TimelineGestureController, TlGesture, TlPreview } from './timelineGestureController';
import { TlCommitKind, isNoopMove } from './timelineGestureLogic';
import {
    TlChangeSpec, TlEditor, tlDeleteSpec, tlEditorForCreate, tlEditorForEvent, tlEditorProblem, tlMoveResizeSpec, tlSaveSpec
} from './timelineEditorLogic';
import { TimelineEditor } from './TimelineEditor';
import { TimelineToolbar } from './TimelineToolbar';
import { TimelineLegend } from './TimelineLegend';
import { RowLayouts, TimelineTrack } from './TimelineTrack';

// Must match ResourceTimeline.COMPONENT_ID on the Java side.
export const COMPONENT_TYPE = 'mustrysolutions.perspective.display.resourcetimeline';

const LABEL_COL_PX = 160;
const AXIS_PX = 42;        // two 21px tick rows (matches .mustry-tml-axis-row)
const GROUP_ROW_PX = 22;

interface ResourceTimelineState {
    anchorMs: number;                    // epoch ms of the window start
    hover: TimelineHoverInfo | null;     // bar under the cursor -> detail popover
    preview: TlPreview | null;           // in-flight gesture ghost / selection
    editor: TlEditor | null;             // built-in editor popover
    mini: MiniNav | null;                // mini month navigator (from the title)
}

/** The Today anchor: the window containing "now" — today's zone-local midnight
 *  at the calendar presets, the current stride of the day at the sub-day ones
 *  (so a 2-minute 'second' window opens on the current cycle, not on 00:00). */
function todayAnchorMs(zoom: TimelineZoom, timezone: string): number {
    return containingAnchorMs(Date.now(), zoom, timezone);
}

/** The custom window (state.windowStart/End) when set and valid, else null. */
function customOf(p: TimelineProps): CustomWindow | null {
    return customWindow(p.windowStart, p.windowEnd);
}

/** The zoom that sizes snapping, the bar floor, the now-line tick and the label
 *  formats: state.zoom, or for a custom window the preset nearest its span. */
function viewZoomOf(p: TimelineProps): TimelineZoom {
    const c = customOf(p);
    return c ? customZoom(c.endMs - c.startMs) : p.zoom;
}

/** What the refresh/follow timer intervals depend on besides refreshSeconds. */
function tickBasisOf(p: TimelineProps): string {
    const c = customOf(p);
    return c ? `custom|${c.endMs - c.startMs}` : p.zoom;
}

/** What getSnapshotBeforeUpdate hands componentDidUpdate for a zoom change. */
interface RezoomSnapshot {
    focusMs: number;
    onNow: boolean;
}

export class ResourceTimeline extends Component<ComponentProps<TimelineProps>, ResourceTimelineState> {

    private lastOutputSig = '';
    private outputTimer = 0;    // debounces visibleStart/End writes so rapid nav = one query
    private refreshTimer = 0;   // periodic re-render so the now-line ticks
    private followTimer = 0;    // follow-now (config.followNow): periodic re-anchor on today
    private hoverTimer = 0;
    private gridRef = React.createRef<HTMLDivElement>();
    private scrollRef = React.createRef<HTMLDivElement>();   // the horizontal scroll container (.mustry-tml-scroll)
    private enter = new EnterTracker();   // enter-animation bookkeeping for newly-appearing ids
    private scrollNowOnUpdate = false;    // a custom-window write is in flight; scroll to now once it lands
    private keptFocus: KeptFocus | null = null;   // where the last zoom change left the view (see keptFocusMs)

    private gestures = new TimelineGestureController({
        env: () => ({
            editable: this.props.props.editable,
            selectable: this.props.props.selectable,
            snapMinutes: resolveSnapMinutes(viewZoomOf(this.props.props), this.props.props.snapMinutes),
            timeZone: this.props.props.timezone,
            scale: this.scale()
        }),
        flags: () => ({
            editable: this.props.props.editable,
            selectable: this.props.props.selectable,
            useEditor: this.useEditor(),
            useEditorForEdit: this.useEditorForEdit()
        }),
        gridEl: () => this.gridRef.current,
        resolveColor: (ev) => resolveColor(this.props.props.categories, ev),
        hideHover: () => this.hideHover(),
        setPreview: (preview) => this.setState({ preview }),
        commit: (kind, g, preview) => this.commitGesture(kind, g, preview)
    });

    private miniDismiss = new DocDismiss(
        // Clicks inside the popover, or on the title toggle (which handles itself), don't close.
        ['.mustry-cal-mini', '.mustry-tml-title--btn'], () => this.closeMini());

    constructor(props: ComponentProps<TimelineProps>) {
        super(props);
        this.state = {
            anchorMs: todayAnchorMs(props.props.zoom, props.props.timezone),
            hover: null, preview: null, editor: null, mini: null
        };
    }

    componentDidMount(): void {
        // data.events is the bound (often windowed) source; recurringEvents can
        // already be there while it is still on its way.
        this.enter.seed(this.allEvents(), !(this.props.props.events || []).length);
        this.syncOutput();
        this.setupRefreshTimer();
        this.setupFollowTimer();
        // The initial window contains now (see todayAnchorMs); bring the line on
        // screen too, since the window is wider than the viewport.
        this.scrollNowIntoView();
    }

    /** A zoom change's focus moment, or null when this update isn't one. Measured
     *  here because by componentDidUpdate the new width has replaced the scroll
     *  position it depends on. Follow-now has no focus to keep: it re-anchors on now.
     *  `onNow` marks the live now-line, which moves on: it's measured again next time
     *  rather than kept at the instant it was seen. */
    getSnapshotBeforeUpdate(prevProps: ComponentProps<TimelineProps>, prevState: ResourceTimelineState): RezoomSnapshot | null {
        const prev = prevProps.props;
        const p = this.props.props;
        const prevCustom = customOf(prev);
        const scroller = this.scrollRef.current;
        if (!scroller || p.followNow || customOf(p) || (!prevCustom && prev.zoom === p.zoom)) {
            return null;
        }
        const kept = prevCustom ? null : keptFocusMs(this.keptFocus, scroller.scrollLeft, prevState.anchorMs);
        if (kept !== null) {
            return { focusMs: kept, onNow: false };
        }
        const scale = prevCustom ? customScale(prevCustom) : windowFor(prevState.anchorMs, prev.zoom, prev.timezone);
        const nowMs = Date.now();
        const focusMs = rezoomFocusMs(scale, scroller.scrollLeft, scroller.clientWidth, LABEL_COL_PX, nowMs);
        return { focusMs, onNow: focusMs === nowMs };
    }

    componentDidUpdate(prevProps: ComponentProps<TimelineProps>, prevState: ResourceTimelineState, rezoom?: RezoomSnapshot | null): void {
        const zoneAnchor = this.zoneChangeAnchor(prevProps.props, prevState, rezoom);
        if (zoneAnchor === null) {
            this.syncOutput();   // else the re-anchor below publishes, never the mixed-zone window
        }
        // Skipped mid-drag so a gesture's re-renders can't start animating anything;
        // fresh ids are picked up on the post-commit update instead.
        if (!this.gestures.active) {
            this.enter.detect(this.allEvents(), () => this.forceUpdate());
        }
        const basisChanged = tickBasisOf(prevProps.props) !== tickBasisOf(this.props.props);
        const prevCustom = customOf(prevProps.props);
        const custom = customOf(this.props.props);
        if (prevProps.props.refreshSeconds !== this.props.props.refreshSeconds || basisChanged) {
            this.setupRefreshTimer();   // the tick is zoom-dependent (nowTickMs)
        }
        if (prevProps.props.refreshSeconds !== this.props.props.refreshSeconds
                || prevProps.props.followNow !== this.props.props.followNow
                || (this.props.props.followNow && basisChanged)) {
            this.setupFollowTimer();   // the interval is zoom-dependent (followTickMs)
        } else if (this.props.props.followNow
                && (prevProps.props.zoom !== this.props.props.zoom
                    || prevProps.props.timezone !== this.props.props.timezone)) {
            // A zoom/timezone change moves the follow anchor (the sub-day presets
            // page within the day) — re-anchor immediately instead of waiting out
            // the next tick.
            this.tickFollow();
        }
        if (rezoom) {
            this.rezoomTo(rezoom);
        } else if (zoneAnchor !== null) {
            this.keptFocus = null;
            this.setState({ anchorMs: zoneAnchor }, () => this.scrollNowIntoView());
        }
        if (this.scrollNowOnUpdate && custom
                && (!prevCustom || prevCustom.startMs !== custom.startMs || prevCustom.endMs !== custom.endMs)) {
            this.scrollNowOnUpdate = false;
            this.scrollNowIntoView();
        }
    }

    /** The anchor a config.timezone change moves to, or null when this update
     *  needs none. Follow-now re-anchors on its own tick, a zoom change in
     *  rezoomTo, and a custom window is absolute. */
    private zoneChangeAnchor(
        prev: TimelineProps, prevState: ResourceTimelineState, rezoom?: RezoomSnapshot | null
    ): number | null {
        const p = this.props.props;
        if (rezoom || p.followNow || customOf(p) || prev.timezone === p.timezone || prev.zoom !== p.zoom) {
            return null;
        }
        const anchorMs = anchorAfterZoneChange(prevState.anchorMs, p.zoom, prev.timezone, p.timezone, Date.now());
        return anchorMs === this.state.anchorMs ? null : anchorMs;
    }

    componentWillUnmount(): void {
        if (this.outputTimer) {
            window.clearTimeout(this.outputTimer);
        }
        if (this.refreshTimer) {
            window.clearInterval(this.refreshTimer);
        }
        if (this.followTimer) {
            window.clearInterval(this.followTimer);
        }
        this.clearHoverTimer();
        this.enter.dispose();
        this.gestures.dispose();
        this.miniDismiss.close();
    }

    /** Both event sources, merged raw (unexpanded) — the enter tracker's id universe. */
    private allEvents(): TimelineEvent[] {
        const p = this.props.props;
        return [...(p.events || []), ...(p.recurringEvents || [])];
    }

    /** Enter-animation class for a bar/band, keyed on the event's base id. Empty
     *  while a drag is in flight so the ghost and mid-gesture re-renders never
     *  animate (the shared tracker returns the calendar's class; mapped to .mustry-tml-). */
    private enterClass = (ev: TimelineEvent): string => {
        return this.props.props.animations && !this.gestures.active && this.enter.enterClass(ev)
            ? ' mustry-tml-anim-enter' : '';
    }

    /** The visible window: the custom window when set, else the zoom preset's
     *  (day/week span whole wall-calendar days — DST-safe). */
    private scale(): TimeScale {
        const c = customOf(this.props.props);
        return c ? customScale(c) : windowFor(this.state.anchorMs, this.props.props.zoom, this.props.props.timezone);
    }

    /** Write a custom window back to state.windowStart/End in the form it came in
     *  (epoch ms, or an offset-bearing ISO instant in config.timezone). */
    private writeWindow(w: CustomWindow): void {
        const p = this.props.props;
        const out = (ms: number, asEpoch: boolean) => (asEpoch ? ms : msToZonedIso(ms, p.timezone));
        this.props.store.props.write('state.windowStart', out(w.startMs, p.windowStartAsEpoch));
        this.props.store.props.write('state.windowEnd', out(w.endMs, p.windowEndAsEpoch));
    }

    /** Move a custom window to the stride holding now (Today / follow-now). */
    private customToNow(c: CustomWindow): void {
        const next = containingCustomWindow(c, Date.now(), this.props.props.timezone);
        if (next.startMs === c.startMs) {
            this.scrollNowIntoView();
        } else {
            this.scrollNowOnUpdate = true;
            this.writeWindow(next);
        }
    }

    private layoutMemo: { deps: unknown[]; rows: RowItem[]; ticks: TickRows; byRow: Map<string, RowLayouts> } | null = null;

    /** Rows, axis ticks and every row's bar/band layout, recomputed only when an
     *  input actually changes — NOT on each hover/ghost setState. A drag re-renders
     *  per pointer move, and relayouting every row each move is the component's
     *  dominant cost on large boards. */
    private layout(scale: TimeScale): { rows: RowItem[]; ticks: TickRows; byRow: Map<string, RowLayouts> } {
        const p = this.props.props;
        const deps: unknown[] = [
            p.events, p.recurringEvents, p.resources, p.collapsedGroups, p.hiddenCategories,
            scale.startMs, scale.endMs, scale.pxPerHour, p.timezone, viewZoomOf(p), p.locale, p.shifts
        ];
        const m = this.layoutMemo;
        if (m && m.deps.every((d, i) => d === deps[i])) {
            return m;
        }
        const rows = buildRows(p.resources, new Set(p.collapsedGroups));
        const events = this.visibleEvents();
        const byRow = new Map<string, RowLayouts>();
        for (const row of rows) {
            if (row.type === 'resource') {
                const id = row.resource!.id;
                byRow.set(id, {
                    bands: layoutRowBands(events, id, 'background', scale, p.timezone),
                    states: layoutRowBands(events, id, 'state', scale, p.timezone),
                    bars: layoutRowBars(events, id, scale, p.timezone)
                });
            }
        }
        const custom = customOf(p);
        const ticks = buildTicks(scale, viewZoomOf(p), p.timezone, p.locale, p.shifts,
            custom ? customTickStepMs(custom.endMs - custom.startMs) : undefined);
        this.layoutMemo = { deps, rows, ticks, byRow };
        return this.layoutMemo;
    }

    private setupRefreshTimer(): void {
        if (this.refreshTimer) {
            window.clearInterval(this.refreshTimer);
            this.refreshTimer = 0;
        }
        const tick = nowTickMs(viewZoomOf(this.props.props), this.props.props.refreshSeconds);
        if (tick > 0) {
            this.refreshTimer = window.setInterval(() => {
                // Don't re-render mid-interaction — pointless during a drag, and it
                // could disturb an open native picker in the editor.
                if (this.state.editor || this.gestures.active) {
                    return;
                }
                this.forceUpdate();
            }, tick);
        }
    }

    // --- follow-now (live) mode ------------------------------------------------
    /** (Re)start the follow-now timer. Called on mount and whenever config.followNow
     *  or config.refreshSeconds changes; arming also snaps immediately, so a view
     *  pre-set to followNow (a wall display) opens live. */
    private setupFollowTimer(): void {
        if (this.followTimer) {
            window.clearInterval(this.followTimer);
            this.followTimer = 0;
        }
        if (this.props.props.followNow) {
            this.tickFollow();
            const c = customOf(this.props.props);
            this.followTimer = window.setInterval(() => this.tickFollow(),
                followTickMs(this.props.props.refreshSeconds, this.props.props.zoom, c ? c.endMs - c.startMs : undefined));
        }
    }

    /** One follow-now tick: re-anchor on "now" the same way the Today button does,
     *  so the now-line stays in view. No-op (no setState, and therefore no window
     *  writes) when the anchor is already right; deferred while the editor is open
     *  or a drag is in flight (same suppression as the now-line refresh). */
    private tickFollow(): void {
        if (this.state.editor || this.gestures.active) {
            return;
        }
        this.keptFocus = null;
        const p = this.props.props;
        const c = customOf(p);
        if (c) {
            this.customToNow(c);
            return;
        }
        const next = followAnchorMs(Date.now(), p.zoom, p.timezone);
        if (next !== this.state.anchorMs) {
            this.setState({ anchorMs: next }, () => this.scrollNowIntoView());
        } else {
            this.scrollNowIntoView();
        }
    }

    /** Keep the now-line inside the visible scroll (follow-now ticks, Today, the
     *  initial mount) — the window is usually wider than the viewport, so a
     *  correct window alone doesn't put the line on screen. Only scrolls when the
     *  line is off-screen, so armed mode doesn't fight the user while it's visible. */
    private scrollNowIntoView(): void {
        const scroller = this.scrollRef.current;
        const s = this.scale();
        const nowMs = Date.now();
        if (!scroller || nowMs < s.startMs || nowMs >= s.endMs) {
            return;
        }
        const target = followScrollLeft(scroller.scrollLeft, scroller.clientWidth, LABEL_COL_PX, LABEL_COL_PX + msToPx(s, nowMs));
        if (target !== null) {
            scroller.scrollLeft = target;
        }
    }

    /** After a zoom change (or leaving a custom window): open the window holding
     *  the focus moment and put that moment back in the middle of the viewport.
     *  This update flushes before paint, so the stale scroll is never seen. */
    private rezoomTo({ focusMs, onNow }: RezoomSnapshot): void {
        const p = this.props.props;
        const anchorMs = containingAnchorMs(focusMs, p.zoom, p.timezone);
        this.keptFocus = null;
        this.setState({ anchorMs }, () => {
            const scroller = this.scrollRef.current;
            if (scroller) {
                scroller.scrollLeft = focusScrollLeft(this.scale(), focusMs, scroller.clientWidth, LABEL_COL_PX);
                this.keptFocus = onNow ? null : { focusMs, scrollLeft: scroller.scrollLeft, anchorMs };
            }
        });
    }

    /** Manual navigation takes over from follow-now: write the two-way prop off.
     *  (Today re-anchors where follow-now would anyway, so it does NOT disarm.) */
    private disarmFollow(nav: TimelineNav): void {
        if (this.props.props.followNow && followDisarms(nav)) {
            this.props.store.props.write('state.followNow', false);
        }
    }

    // `config.followNow` is two-way: the toolbar's Live toggle writes it back.
    private toggleFollowNow = (): void => {
        this.props.store.props.write('state.followNow', !this.props.props.followNow);
    };

    /** Publish the visible window (ISO-8601 UTC instants + the raw epoch-ms twins)
     *  for windowed query bindings. */
    private syncOutput(): void {
        const s = this.scale();
        const sig = `${s.startMs}|${s.endMs}`;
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
            const out = windowOutputs(s);
            w.write('output.visibleStart', out.visibleStart);
            w.write('output.visibleEnd', out.visibleEnd);
            w.write('output.visibleStartMs', out.visibleStartMs);
            w.write('output.visibleEndMs', out.visibleEndMs);
        };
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

    /** Windowed events with recurring series expanded and legend-hidden categories dropped. */
    private visibleEvents(): TimelineEvent[] {
        const p = this.props.props;
        const s = this.scale();
        // Recurrence expands on zone-local DATES; round the window out to whole days.
        // expandEvents keeps occurrences that started earlier but overlap winStart.
        const ws = zoneWallClock(new Date(s.startMs), p.timezone);
        const we = zoneWallClock(new Date(s.endMs), p.timezone);
        const winStart = new Date(ws.y, ws.mo - 1, ws.d);
        const winEnd = new Date(we.y, we.mo - 1, we.d + 2);
        const merged = [...(p.events || []), ...(p.recurringEvents || [])];
        const hidden = new Set(this.props.props.hiddenCategories || []);
        return expandEvents(merged, winStart, winEnd, p.timezone)
            .filter((ev) => !(ev.category && hidden.has(ev.category)));
    }

    // --- events / editing ----------------------------------------------------
    /** Whether a create gesture should open the built-in editor (vs firing onSelect). */
    private useEditor(): boolean {
        return this.props.props.builtInEditor && this.props.props.selectable;
    }

    /** Whether clicking a bar opens the built-in editor (vs firing onEventClick). */
    private useEditorForEdit(): boolean {
        return this.props.props.builtInEditor && this.props.props.editable;
    }

    /** A recurring occurrence (tagged by expandEvents): draggable/editable like the
     *  calendar's — touching one detaches it into an override + series EXDATE. */
    private isOccurrence = (ev: TimelineEvent): boolean => {
        return occurrenceOf(ev) !== null;
    }

    private movable = (ev: TimelineEvent): boolean => {
        return this.props.props.editable && ev.display !== 'background';
    }

    /** The raw (unexpanded) base event of a series id, wherever it's bound. */
    private baseEventById(id: string): TimelineEvent | undefined {
        const p = this.props.props;
        return [...(p.events || []), ...(p.recurringEvents || [])].find((e) => e && e.id === id);
    }

    private lookupBase = (id: string): TimelineEvent | undefined => this.baseEventById(id);

    /** An event's real (unclamped) extent, with the same no-end rules as the layout. */
    private eventExtent = (ev: TimelineEvent): { startMs: number; endMs: number } => {
        const tz = this.props.props.timezone;
        const s = this.scale();
        const startMs = toEpochMs(ev.start, tz) ?? s.startMs;
        let endMs = ev.end ? toEpochMs(ev.end, tz) : null;
        if (endMs === null || endMs <= startMs) {
            endMs = ev.display === 'state' || ev.display === 'background' ? s.endMs : startMs + 3600000;
        }
        return { startMs, endMs };
    }

    private fireEvent(name: string, payload: object): void {
        if (this.props.eventsEnabled) {
            this.props.componentEvents.fireComponentEvent(name, payload);
        }
    }

    /** Fires onChange for ANY data mutation — the single write-back hook. */
    private fireSpec(spec: TlChangeSpec): void {
        this.enter.edited();
        this.fireEvent('onChange', {
            action: spec.action, event: spec.event,
            ...(spec.fromResourceId ? { fromResourceId: spec.fromResourceId } : {}),
            ...(spec.extra || {})   // scope / seriesId / occurrenceDate for recurring mutations
        });
    }

    private eventPayload(ev: TimelineEvent): object {
        return {
            id: ev.id || '', resourceId: ev.resourceId || '', title: ev.title || '',
            start: ev.start || '', end: ev.end || '', category: ev.category || ''
        };
    }

    private onBarClick = (ev: TimelineEvent): void => {
        if (this.useEditorForEdit()) {
            this.openEditorForEvent(ev);
            return;
        }
        this.fireEvent('onEventClick', this.eventPayload(ev));
    };

    private onResourceClick(row: RowItem): void {
        if (row.type === 'resource') {
            this.fireEvent('onResourceClick', { resourceId: row.resource!.id });
            return;
        }
        this.toggleGroup(row.group || row.label);
    }

    /** Collapse/expand a group. `config.collapsedGroups` is two-way, so a view can
     *  also start collapsed (or be driven by a binding). */
    private toggleGroup(group: string): void {
        if (!group) {
            return;
        }
        const cur = this.props.props.collapsedGroups || [];
        const next = cur.indexOf(group) >= 0 ? cur.filter((g) => g !== group) : [...cur, group];
        this.props.store.props.write('state.collapsedGroups', next);
    }

    /** Apply a released gesture — the controller's commit decision — to the component. */
    private commitGesture(kind: TlCommitKind, g: TlGesture, preview: TlPreview | null): void {
        const tz = this.props.props.timezone;
        switch (kind) {
            case 'editEvent':
                this.openEditorForEvent(g.ev!);
                break;
            case 'eventClick':
                this.fireEvent('onEventClick', this.eventPayload(g.ev!));
                break;
            case 'move':
                // A drag that snapped back to exactly where it started is a click,
                // not a phantom onChange.
                if (isNoopMove(g.origStartMs, g.origResourceId, preview!.startMs, preview!.resourceId)) {
                    this.commitGesture(this.useEditorForEdit() ? 'editEvent' : 'eventClick', g, preview);
                    break;
                }
                this.fireSpec(tlMoveResizeSpec('move', g.ev!, {
                    startMs: preview!.startMs,
                    // An open-ended event stays open-ended when moved.
                    endMs: g.ev!.end ? preview!.endMs : undefined,
                    resourceId: preview!.resourceId
                }, tz));
                break;
            case 'resize':
                this.fireSpec(tlMoveResizeSpec('resize', g.ev!, g.mode === 'resize-start'
                    // Start-edge resize doesn't touch the end (an open-ended event stays so).
                    ? { startMs: preview!.startMs, endMs: g.ev!.end ? preview!.endMs : undefined }
                    // End-edge resize SETS the end deliberately (incl. on open-ended events).
                    : { endMs: preview!.endMs }, tz));
                break;
            case 'selectEditor':
                this.openEditor(preview!.resourceId, preview!.startMs, preview!.endMs);
                break;
            case 'select':
                this.fireEvent('onSelect', {
                    resourceId: preview!.resourceId,
                    start: msToZonedIso(preview!.startMs, tz),
                    end: msToZonedIso(preview!.endMs, tz)
                });
                break;
            case 'createEditor':
                // a plain click on empty track -> editor with a default one-hour slot
                this.openEditor(g.origResourceId, g.origStartMs, g.origStartMs + 3600000);
                break;
            default:
                break;
        }
    }

    private defaultCategory(): string {
        const cats = this.props.props.categories || [];
        return cats.length ? cats[0].id : '';
    }

    private openEditor(resourceId: string, startMs: number, endMs: number): void {
        this.hideHover();
        this.setState({ editor: tlEditorForCreate(resourceId, startMs, endMs, this.props.props.timezone, this.defaultCategory()) });
    }

    private openEditorForEvent(ev: TimelineEvent): void {
        this.hideHover();
        this.setState({ editor: tlEditorForEvent(ev, this.props.props.timezone, (id) => this.baseEventById(id)) });
    }

    private updateEditor(patch: Partial<TlEditor>): void {
        this.setState((s) => (s.editor ? { editor: { ...s.editor, ...patch } } : null));
    }

    private editorCancel = (): void => {
        this.setState({ editor: null });
    };

    private editorSave = (): void => {
        const ed = this.state.editor;
        if (!ed) {
            return;
        }
        if (tlEditorProblem(ed, this.props.props.timezone, this.lookupBase)) {
            return;   // Save is disabled then; never write a range that ends before it starts
        }
        this.fireSpec(tlSaveSpec(ed, this.props.props.timezone, this.lookupBase));
        this.setState({ editor: null });
    };

    private editorDelete = (): void => {
        const ed = this.state.editor;
        const spec = ed ? tlDeleteSpec(ed) : null;
        if (!spec) {
            return;
        }
        this.fireSpec(spec);
        this.setState({ editor: null });
    };

    // --- navigation ---------------------------------------------------------
    private step(dir: number): void {
        this.keptFocus = null;
        this.disarmFollow('page');
        const c = customOf(this.props.props);
        if (c) {
            this.writeWindow(pageCustomWindow(c, dir, this.props.props.timezone));
            return;
        }
        const { zoom, timezone } = this.props.props;
        this.setState((s) => ({ anchorMs: pageAnchorMs(s.anchorMs, dir, zoom, timezone) }));
    }

    private prev = (): void => this.step(-1);
    private next = (): void => this.step(1);
    private goToday = (): void => {
        this.keptFocus = null;
        const c = customOf(this.props.props);
        if (c) {
            this.customToNow(c);
            return;
        }
        this.setState(
            { anchorMs: todayAnchorMs(this.props.props.zoom, this.props.props.timezone) }, () => this.scrollNowIntoView());
    };

    // `state.zoom` is two-way: the toolbar writes the user's choice back. A zoom
    // button also leaves a custom window (componentDidUpdate re-anchors), and
    // clears a half-set one so a later write to the other edge can't revive it.
    private setZoom = (zoom: TimelineZoom): void => {
        if (this.props.props.windowSet) {
            this.props.store.props.write('state.windowStart', null);
            this.props.store.props.write('state.windowEnd', null);
        }
        this.props.store.props.write('state.zoom', zoom);
    }

    // --- mini month navigator (popover from the toolbar title) ---------------
    /** The window's zone-local date span (half-open ISO dates, for the mini grid highlight). */
    private windowDates(): { start: string; end: string; cursor: string } {
        const tz = this.props.props.timezone;
        const s = this.scale();
        const iso = (ms: number) => {
            const w = zoneWallClock(new Date(ms), tz);
            return `${w.y}-${pad2(w.mo)}-${pad2(w.d)}`;
        };
        // The last included instant's date, plus one day = the exclusive end date
        // (a window ending exactly at midnight doesn't highlight that day).
        const last = parseDate(iso(s.endMs - 1))!;
        return { start: iso(s.startMs), end: fmtDate(addDays(last, 1)), cursor: iso(s.startMs) };
    }

    private toggleMini = (e: React.MouseEvent): void => {
        if (this.state.mini) {
            this.closeMini();
            return;
        }
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const w = zoneWallClock(new Date(this.scale().startMs), this.props.props.timezone);
        this.setState({
            mini: {
                rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
                month: startOfMonth(new Date(w.y, w.mo - 1, w.d))
            }
        });
        this.miniDismiss.open();
    };

    private miniStep(dir: number): void {
        const m = this.state.mini;
        if (m) {
            this.setState({ mini: { ...m, month: addMonths(m.month, dir) } });
        }
    }

    /** Pick a day in the mini grid: anchor the window on that day's zone-local
     *  midnight (a custom window keeps its start time and length). */
    private miniPick(iso: string): void {
        const d = parseDate(iso);
        this.closeMini();
        const c = customOf(this.props.props);
        if (d && c) {
            this.disarmFollow('miniPick');
            this.writeWindow(customWindowOnDate(c, d.getFullYear(), d.getMonth() + 1, d.getDate(), this.props.props.timezone));
        } else if (d) {
            this.keptFocus = null;
            this.disarmFollow('miniPick');
            this.setState({ anchorMs: resolveZoned(wallOfDay(d, 0), this.props.props.timezone).epochMs });
        }
    }

    private closeMini(): void {
        this.miniDismiss.close();
        if (this.state.mini) {
            this.setState({ mini: null });
        }
    }

    /** Export the loaded events (windowed + recurring definitions) to a CSV download. */
    private exportCsv = (): void => {
        const p = this.props.props;
        const csv = timelineEventsToCsv([...(p.events || []), ...(p.recurringEvents || [])]);
        downloadFile([CSV_BOM, csv], 'text/csv;charset=utf-8;', 'timeline-events.csv');
    };

    private exportIcs = (): void => {
        const p = this.props.props;
        const ics = timelineEventsToIcs([...(p.events || []), ...(p.recurringEvents || [])], p.categories || [], p.resources || [], {
            timezone: p.timezone, now: new Date()
        });
        downloadFile([ics], 'text/calendar;charset=utf-8;', 'timeline-events.ics');
    };

    // --- hover detail popover ----------------------------------------------
    private clearHoverTimer(): void {
        if (this.hoverTimer) {
            window.clearTimeout(this.hoverTimer);
            this.hoverTimer = 0;
        }
    }

    private hideHover = (): void => {
        this.clearHoverTimer();
        if (this.state.hover) {
            this.setState({ hover: null });
        }
    };

    private onBarHover = (it: BarLayout, resourceLabel: string, e: React.MouseEvent): void => {
        if (this.gestures.active) {
            return;   // no detail popovers while a drag is in flight
        }
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const rect = { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        const { startMs, endMs } = this.eventExtent(it.event);
        this.clearHoverTimer();
        this.hoverTimer = window.setTimeout(
            () => this.setState({ hover: { event: it.event, resourceLabel, startMs, endMs, rect } }), 350);
    }

    // --- category legend ----------------------------------------------------
    // `state.hiddenCategories` is two-way: the prop array is the source of truth,
    // so a pre-set/bound value filters from first render and toggles write back.
    private toggleCategory = (id: string): void => {
        const cur = this.props.props.hiddenCategories || [];
        const next = cur.indexOf(id) >= 0 ? cur.filter((c) => c !== id) : [...cur, id];
        this.props.store.props.write('state.hiddenCategories', next);
    }

    private renderLegend(): React.ReactNode {
        const p = this.props.props;
        if (!p.showLegend) {
            return null;
        }
        return (
            <TimelineLegend
                categories={p.categories || []}
                hiddenCategories={p.hiddenCategories || []}
                onToggle={this.toggleCategory}
            />
        );
    }

    // --- rendering ----------------------------------------------------------
    /** A short "how it works / how to add events" hint for the empty-state badge
     *  tooltip, tailored to whether this timeline actually lets the user create. */
    private emptyHint(): string {
        const p = this.props.props;
        const canCreate = (p.editable && p.builtInEditor) || p.selectable;
        return [p.labels.emptyHintIntro, canCreate ? p.labels.emptyHintCreate : p.labels.emptyHintBind].join('\n');
    }

    private renderToolbar(): React.ReactNode {
        const { labels, followNow } = this.props.props;
        const p = this.props.props;
        const custom = customOf(p);
        const zoom = viewZoomOf(p);
        // No events configured at all (neither source) and not mid-fetch -> the badge.
        const emptyLabel = isConfiguredEmpty(p.loading, p.events, p.recurringEvents)
            ? emptyMessageText(p.emptyMessage, labels.noEvents) : '';
        const zoomLabels: { [z in TimelineZoom]: string } = {
            millisecond: labels.zoomMillisecond,
            second: labels.zoomSecond, minute: labels.zoomMinute, hour: labels.zoomHour,
            day: labels.zoomDay, shift: labels.zoomShift, week: labels.zoomWeek
        };
        // config.zooms picks the buttons (the mapper already dropped 'shift' when
        // config.shifts is empty and fell back to the default set when empty).
        const zooms = p.zooms.map((id) => ({ id, label: zoomLabels[id] }));
        // A sub-hour window is a slice of a day, so the title names its start time
        // too; so does a custom window that doesn't start at midnight.
        const startMs = this.scale().startMs;
        const withTime = isSubHourZoom(zoom) || (!!custom && zoneMidnightMs(startMs, p.timezone) !== startMs);
        const title = zonedFormat(this.props.props.locale, this.props.props.timezone, withTime
            ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }
            : { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(startMs));
        return (
            <TimelineToolbar
                title={title}
                labels={labels}
                zoom={custom ? null : p.zoom}
                zooms={zooms}
                followNow={followNow}
                showMiniNav={p.showMiniNav}
                miniOpen={!!this.state.mini}
                showExport={p.showExport}
                showExportIcs={p.showExportIcs}
                emptyLabel={emptyLabel}
                emptyHint={this.emptyHint()}
                onToggleMini={this.toggleMini}
                onSetZoom={this.setZoom}
                onExportCsv={this.exportCsv}
                onExportIcs={this.exportIcs}
                onToggleFollowNow={this.toggleFollowNow}
                onPrev={this.prev}
                onToday={this.goToday}
                onNext={this.next}
            />
        );
    }

    /** One resource row's track: background bands, state bands, then lane-packed bars. */
    private renderTrack(row: RowItem, lay: RowLayouts, scale: TimeScale): React.ReactNode {
        const p = this.props.props;
        return (
            <TimelineTrack
                row={row}
                lay={lay}
                scale={scale}
                rowHeight={p.rowHeight}
                barMinPx={barMinPx(viewZoomOf(p), p.editable)}
                categories={p.categories}
                preview={this.state.preview}
                movable={this.movable}
                eventExtent={this.eventExtent}
                isOccurrence={this.isOccurrence}
                enterClass={this.enterClass}
                onBarHover={this.onBarHover}
                onHoverEnd={this.hideHover}
                onBarClick={this.onBarClick}
                onBandClick={(ev) => this.fireEvent('onEventClick', this.eventPayload(ev))}
                onStartMove={this.gestures.startMove}
                onStartResize={this.gestures.startResize}
            />
        );
    }

    render(): React.ReactNode {
        const p = this.props.props;
        const scale = this.scale();
        const width = scaleWidth(scale);
        const { rows, ticks, byRow } = this.layout(scale);
        const nowMs = Date.now();
        const nowVisible = nowMs >= scale.startMs && nowMs < scale.endMs;
        const rowH = p.rowHeight;
        return (
            <div {...this.props.emit({ classes: p.loading ? ['mustry-timeline', 'mustry-tml-loading'] : ['mustry-timeline'] })}>
                {p.showToolbar && this.renderToolbar()}
                {p.loading && <div className="mustry-tml-loading-bar" aria-hidden="true" />}
                <div className="mustry-tml-scroll" ref={this.scrollRef} onScroll={this.hideHover}>
                    <div className="mustry-tml-grid" ref={this.gridRef} style={{ width: LABEL_COL_PX + width }}>
                        <div className="mustry-tml-corner" style={{ width: LABEL_COL_PX, height: AXIS_PX }} />
                        <div className="mustry-tml-axis" style={{ width, height: AXIS_PX }}>
                            <div className="mustry-tml-axis-row mustry-tml-axis-upper">
                                {ticks.upper.map((t) => (
                                    <span key={t.ms} className="mustry-tml-tick" style={{ left: t.px }}>{t.label}</span>
                                ))}
                            </div>
                            <div className="mustry-tml-axis-row mustry-tml-axis-lower">
                                {ticks.lower.map((t) => (
                                    <span key={t.ms} className="mustry-tml-tick" style={{ left: t.px }}>{t.label}</span>
                                ))}
                            </div>
                        </div>
                        {rows.map((row) => (
                            <React.Fragment key={row.key}>
                                <div
                                    className={row.type === 'group' ? 'mustry-tml-label mustry-tml-label--group' : 'mustry-tml-label'}
                                    style={{ width: LABEL_COL_PX, height: row.type === 'group' ? GROUP_ROW_PX : rowH }}
                                    onClick={() => this.onResourceClick(row)}
                                    role={row.type === 'group' ? 'button' : undefined}
                                    tabIndex={row.type === 'group' ? 0 : undefined}
                                    aria-expanded={row.type === 'group' ? !row.collapsed : undefined}
                                    onKeyDown={row.type === 'group' ? (e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            this.onResourceClick(row);
                                        }
                                    } : undefined}
                                >
                                    {row.type === 'group' && (
                                        <span className="mustry-tml-group-caret" aria-hidden="true">{row.collapsed ? '▸' : '▾'}</span>
                                    )}
                                    {/* Resource icon / colour accent, shown like a legend item: the
                                        icon carries the colour; colour alone renders as a dot. */}
                                    {row.type === 'resource' && (row.resource!.icon
                                        ? (
                                            <span className="mustry-tml-label-icon">
                                                <IconRenderer path={row.resource!.icon} color={row.resource!.color || 'currentColor'} />
                                            </span>
                                        )
                                        : row.resource!.color
                                            ? <span className="mustry-tml-label-dot" style={{ background: row.resource!.color }} />
                                            : null)}
                                    {row.label}
                                    {row.type === 'group' && row.collapsed && !!row.hiddenCount && (
                                        <span className="mustry-tml-group-count">({row.hiddenCount})</span>
                                    )}
                                </div>
                                {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events -- the group label beside it has the keyboard path; known defect for resource rows, see #396 */}
                                <div
                                    className={row.type === 'group' ? 'mustry-tml-track mustry-tml-track--group' : 'mustry-tml-track'}
                                    data-resource={row.type === 'resource' ? row.resource!.id : undefined}
                                    style={{
                                        width,
                                        height: row.type === 'group' ? GROUP_ROW_PX : rowH
                                    }}
                                    onPointerDown={row.type === 'resource'
                                        ? (e) => this.gestures.startCreate(row.resource!.id, e)
                                        : undefined}
                                    onClick={row.type === 'group'
                                        ? () => this.toggleGroup(row.group || row.label)
                                        : undefined}
                                >
                                    {row.type === 'resource' && this.renderTrack(row, byRow.get(row.resource!.id)!, scale)}
                                </div>
                            </React.Fragment>
                        ))}
                        {rows.length === 0 && (
                            <div className="mustry-tml-empty" style={{ width: LABEL_COL_PX }}>{p.labels.noResources}</div>
                        )}
                        {/* One full-height gridline per lower tick — always aligned with the
                            axis, even across 23/25h DST days (unlike a fixed-step background). */}
                        {ticks.lower.map((t) => (
                            <div key={`gl-${t.ms}`} className="mustry-tml-gridcol" style={{ left: LABEL_COL_PX + t.px, top: AXIS_PX }} />
                        ))}
                        {nowVisible && (
                            // Keyed on the window so a page/zoom/follow re-anchor remounts
                            // the line instead of gliding it across the board; between
                            // refresh ticks it glides by exactly one tick's worth.
                            <div
                                key={`now-${scale.startMs}-${scale.endMs}`}
                                className="mustry-tml-now"
                                style={{
                                    left: LABEL_COL_PX + msToPx(scale, nowMs), top: AXIS_PX,
                                    ['--tml-now-tick' as string]: `${nowTickMs(viewZoomOf(p), p.refreshSeconds)}ms`
                                } as React.CSSProperties}
                            />
                        )}
                    </div>
                </div>
                {this.renderLegend()}
                {this.state.hover && (
                    <TimelineHover
                        hover={this.state.hover}
                        locale={p.locale}
                        timezone={p.timezone}
                        categories={p.categories}
                        labels={p.labels}
                    />
                )}
                {this.state.mini && (
                    <MiniMonthNav
                        mini={this.state.mini}
                        locale={p.locale}
                        timezone={p.timezone}
                        firstDay={weekStartDay(p.weekStart)}
                        range={{ start: this.windowDates().start, end: this.windowDates().end }}
                        cursorIso={this.windowDates().cursor}
                        showRange={true}
                        labels={p.labels}
                        onStep={(dir) => this.miniStep(dir)}
                        onPick={(iso) => this.miniPick(iso)}
                    />
                )}
                {this.state.editor && (
                    <TimelineEditor
                        editor={this.state.editor}
                        resources={p.resources}
                        categories={p.categories}
                        timezone={p.timezone}
                        baseEventById={this.lookupBase}
                        locale={p.locale}
                        labels={p.labels}
                        onUpdate={(patch) => this.updateEditor(patch)}
                        onCancel={this.editorCancel}
                        onSave={this.editorSave}
                        onDelete={this.editorDelete}
                    />
                )}
            </div>
        );
    }
}

export class ResourceTimelineMeta implements ComponentMeta {

    getComponentType(): string {
        return COMPONENT_TYPE;
    }

    getViewComponent(): PComponent {
        // PComponent is typed over PlainObject props; getPropsReducer below is
        // what actually guarantees the shape this class receives.
        return ResourceTimeline as unknown as PComponent;
    }

    getDefaultSize(): Size2d {
        return { width: 860, height: 420 };
    }

    getPropsReducer(tree: PropertyTree): TimelineProps {
        return mapTimelineProps(tree);
    }
}
