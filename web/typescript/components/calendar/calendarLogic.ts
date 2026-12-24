// Pure, framework-free logic for the Calendar component: event placement and
// time-grid packing, unit-tested without rendering. Recurrence expansion and
// month-grid construction live in the shared layer.

import { csvCell } from '../../shared/csv';
import { buildIcs, IcsOptions } from '../../shared/ics';
import {
    addDays, fmtDate, parseDate, startOfWeek, sameDay, pad2, today, toEpochMs, WEEK_START_DAYS, WeekStart
} from '../../shared/dateUtils';
import { occurrenceOf, OccurrenceTag, RRule } from '../../shared/recurrence';
import { DayCell, MonthGrid, buildMonthGrid } from '../../shared/monthGrid';

export type { RRule, DayCell, MonthGrid };
export { buildMonthGrid };

export interface CalEvent extends OccurrenceTag {
    id: string;
    title: string;
    start: string;   // ISO 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm:ss'
    end?: string;
    allDay?: boolean;
    color?: string;
    category?: string;     // category id; supplies the colour unless `color` overrides it
    calendarId?: string;   // data.calendars id: the calendar the event belongs to (colour, visibility, read-only)
    status?: string;       // 'tentative' | 'cancelled' | 'done' — anything else renders normal
    description?: string;  // shown in the hover detail popover
    display?: string;      // 'background' renders a translucent band behind events
    location?: string;     // shown in the hover popover and the editor; LOCATION in .ics
    url?: string;          // a link (e.g. a meeting join link); rendered only when http(s)
    busy?: boolean;        // false = free time: drawn faded, TRANSP:TRANSPARENT in .ics; unset = busy
    rrule?: RRule;         // when set, the event recurs (expanded per visible window)
    __calendarColor?: string;   // drawn copies only (withCalendarColor): never bound, never in a payload
}

/** The link an event may render: its `url` normalised, but only for http and
 *  https. Any other scheme (javascript:, data:, file:, a relative path) gives
 *  null, so bound data can never put a script or local file behind a click. */
export function safeEventUrl(url: string | undefined): string | null {
    if (!url) {
        return null;
    }
    try {
        const u = new URL(String(url).trim());
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch (e) {
        return null;   // not an absolute URL
    }
}

export interface Box { top: number; bottom: number; left: number; right: number }

/** The part of `a` inside `b`; an empty box (zero height or width) when they don't meet. */
export function intersectBox(a: Box, b: Box): Box {
    const top = Math.max(a.top, b.top);
    const left = Math.max(a.left, b.left);
    return { top, left, bottom: Math.max(top, Math.min(a.bottom, b.bottom)), right: Math.max(left, Math.min(a.right, b.right)) };
}

/** Whether two boxes share any area. */
export function boxesOverlap(a: Box, b: Box): boolean {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Where a hover popover of `size` goes for an event at `rect` (its visible part,
 * see Calendar.visibleEventRect), inside a `viewport` (both in viewport pixels): beside the event (right, then left),
 * else below, else above, each kept `margin` inside the viewport. The first
 * spot that doesn't cover the event wins; when none is free (an event taller
 * and wider than the room around it), the one that covers it least. A popover
 * on its own event would hide the title it describes and, with a link in it,
 * take the click meant for the event.
 */
export function popoverPlacement(
    rect: Box, size: { width: number; height: number }, viewport: { width: number; height: number },
    gap = 8, margin = 8
): { top: number; left: number } {
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    const maxLeft = viewport.width - size.width - margin;
    const maxTop = viewport.height - size.height - margin;
    const sideTop = clamp(rect.top, margin, maxTop);
    const spots = [
        { left: clamp(rect.right + gap, margin, maxLeft), top: sideTop },
        { left: clamp(rect.left - gap - size.width, margin, maxLeft), top: sideTop },
        { left: clamp(rect.left, margin, maxLeft), top: clamp(rect.bottom + gap, margin, maxTop) },
        { left: clamp(rect.left, margin, maxLeft), top: clamp(rect.top - gap - size.height, margin, maxTop) }
    ];
    const covered = (s: { top: number; left: number }): number =>
        Math.max(0, Math.min(s.left + size.width, rect.right) - Math.max(s.left, rect.left))
        * Math.max(0, Math.min(s.top + size.height, rect.bottom) - Math.max(s.top, rect.top));
    let best = spots[0];
    for (const spot of spots) {
        if (covered(spot) === 0) {
            return spot;
        }
        if (covered(spot) < covered(best)) {
            best = spot;
        }
    }
    return best;
}

/** Modifier class for an event marked free (busy: false); '' when busy or unset. */
export function busyClass(ev: CalEvent): string {
    return ev.busy === false ? ' mustry-cal-ev--free' : '';
}

/** The ISO day(s) an event occupies (all-day multi-day uses an exclusive end). */
export function eventDays(ev: CalEvent): string[] {
    const start = parseDate(ev.start);
    if (!start) {
        return [];
    }
    if (ev.allDay && ev.end) {
        const end = parseDate(ev.end);
        if (end && end.getTime() > start.getTime()) {
            const days: string[] = [];
            for (let d = start; d.getTime() < end.getTime(); d = addDays(d, 1)) {
                days.push(fmtDate(d));
            }
            return days;
        }
    }
    return [fmtDate(start)];
}

/** Group events by ISO day; each day's list sorted by start, then title. */
export function groupEventsByDay(events: CalEvent[]): { [iso: string]: CalEvent[] } {
    const map: { [iso: string]: CalEvent[] } = {};
    for (const ev of events) {
        if (!ev || !ev.start) {
            continue;
        }
        for (const iso of eventDays(ev)) {
            (map[iso] || (map[iso] = [])).push(ev);
        }
    }
    for (const iso of Object.keys(map)) {
        map[iso].sort((a, b) =>
            a.start < b.start ? -1
                : a.start > b.start ? 1
                    : (a.title || '').localeCompare(b.title || ''));
    }
    return map;
}

/** Whether an event is an expanded occurrence of a recurring series (tagged by expandEvents). */
export function isOccurrence(ev: CalEvent): boolean {
    return occurrenceOf(ev) !== null;
}

/** A background band takes nobody's time, so both exports count it as free. */
const isFree = (ev: CalEvent): boolean => ev.display === 'background' || ev.busy === false;

/** Serialise events to CSV text (one row per event, CRLF line endings). Recurring
 *  series definitions ride along as-is (not expanded into occurrences); a series
 *  bound via both sources exports once (dedupe by id). Imports may read by
 *  position, so new columns go at the end. */
export function eventsToCsv(events: CalEvent[], recurringEvents: CalEvent[] = []): string {
    const cols = ['id', 'title', 'start', 'end', 'allDay', 'category', 'status', 'color', 'description', 'rrule',
        'calendarId', 'location', 'url', 'busy'];
    const rows = [cols.join(',')];
    const seen = new Set<string>();
    for (const ev of [...(events || []), ...(recurringEvents || [])]) {
        if (!ev) {
            continue;
        }
        if (ev.id) {
            if (seen.has(ev.id)) {
                continue;
            }
            seen.add(ev.id);
        }
        rows.push([
            ev.id || '',
            ev.title || '',
            ev.start || '',
            ev.end || '',
            ev.allDay ? 'true' : 'false',
            ev.category || '',
            ev.status || '',
            ev.color || '',
            ev.description || '',
            ev.rrule ? JSON.stringify(ev.rrule) : '',
            ev.calendarId || '',
            ev.location || '',
            ev.url || '',
            isFree(ev) ? 'false' : 'true'   // unset = busy
        ].map((c) => csvCell(String(c))).join(','));
    }
    return rows.join('\r\n');
}

/** The loaded events as .ics text. Series stay series (RRULE); one bound via both sources exports once.
 *  A date-only start renders as an all-day event even without `allDay`, so it exports as one. */
export function eventsToIcs(
    events: CalEvent[], recurringEvents: CalEvent[], categories: Array<{ id: string; label: string }>, opts: IcsOptions
): string {
    const labelOf = new Map(categories.map((c) => [c.id, c.label] as [string, string]));
    const items = [...(events || []), ...(recurringEvents || [])].filter(Boolean).map((ev) => ({
        id: ev.id,
        title: ev.title,
        start: ev.start,
        end: ev.end,
        allDay: !!ev.allDay || /^\d{4}-\d{2}-\d{2}$/.test(String(ev.start)),
        status: ev.status,
        description: ev.description,
        category: ev.category ? labelOf.get(ev.category) || ev.category : undefined,
        location: ev.location,
        url: safeEventUrl(ev.url) || undefined,
        transparent: isFree(ev),
        rrule: ev.rrule
    }));
    return buildIcs(items, opts);
}

/** A horizontal event bar within one month week-row. */
export interface WeekSeg {
    event: CalEvent;
    startCol: number;       // first column (0-based) the bar occupies in the week
    endCol: number;         // last column (inclusive)
    lane: number;           // row within the cell's event area
    continuesLeft: boolean;  // event started before this week
    continuesRight: boolean; // event continues after this week
}

/**
 * Lay out a month week-row's events as horizontal bars: each event becomes a
 * column-span segment, packed into lanes so nothing overlaps. Multi-day all-day
 * events span columns; everything else is a single column. Bars are ordered with
 * the longest spans on top, then by start column / all-day / time.
 */
export function layoutWeekSegments(weekIsos: string[], events: CalEvent[]): WeekSeg[] {
    const cols = weekIsos.length;
    if (cols === 0) {
        return [];
    }
    const first = weekIsos[0];
    const last = weekIsos[cols - 1];
    const segs: WeekSeg[] = [];
    for (const ev of events) {
        if (!ev || !ev.start || ev.display === 'background') {
            continue;
        }
        const days = eventDays(ev);
        if (!days.length) {
            continue;
        }
        const evStart = days[0];
        const evEnd = days[days.length - 1];
        if (evEnd < first || evStart > last) {
            continue; // not in this week
        }
        let startCol = -1;
        let endCol = -1;
        for (let i = 0; i < cols; i++) {
            if (weekIsos[i] >= evStart && weekIsos[i] <= evEnd) {
                if (startCol < 0) { startCol = i; }
                endCol = i;
            }
        }
        if (startCol < 0) {
            continue; // covers only hidden (weekend) days in this week
        }
        segs.push({
            event: ev, startCol, endCol, lane: 0,
            continuesLeft: evStart < weekIsos[startCol],
            continuesRight: evEnd > weekIsos[endCol]
        });
    }
    segs.sort((a, b) => {
        const sa = a.endCol - a.startCol;
        const sb = b.endCol - b.startCol;
        if (sa !== sb) { return sb - sa; }                       // longer spans on top
        if (a.startCol !== b.startCol) { return a.startCol - b.startCol; }
        const aAll = a.event.allDay ? 0 : 1;
        const bAll = b.event.allDay ? 0 : 1;
        if (aAll !== bAll) { return aAll - bAll; }               // all-day before timed
        return (a.event.start || '').localeCompare(b.event.start || '');
    });
    const laneEnd: number[] = [];   // laneEnd[l] = last column occupied in lane l
    for (const s of segs) {
        let placed = false;
        for (let l = 0; l < laneEnd.length; l++) {
            if (laneEnd[l] < s.startCol) {
                s.lane = l;
                laneEnd[l] = s.endCol;
                placed = true;
                break;
            }
        }
        if (!placed) {
            s.lane = laneEnd.length;
            laneEnd.push(s.endCol);
        }
    }
    return segs;
}

/**
 * Given laid-out week segments and the number of lanes that fit a cell (`cap`),
 * return the bars to show plus a per-column "+N more" count. When anything
 * overflows, the last visible lane is reserved for the "+N more" indicator.
 */
export function clampWeekLanes(
    segs: WeekSeg[], cols: number, cap: number
): { visible: WeekSeg[]; more: number[]; lanesShown: number } {
    const more = new Array(cols).fill(0);
    const maxLane = segs.reduce((m, s) => Math.max(m, s.lane), -1);
    if (cap <= 0 || maxLane < cap) {
        return { visible: segs, more, lanesShown: maxLane + 1 };
    }
    const lanesShown = Math.max(0, cap - 1);   // reserve the last lane for "+N more"
    const visible: WeekSeg[] = [];
    for (const s of segs) {
        if (s.lane < lanesShown) {
            visible.push(s);
        } else {
            for (let c = s.startCol; c <= s.endCol; c++) {
                more[c]++;
            }
        }
    }
    return { visible, more, lanesShown };
}

// --- follow-now (live) mode ---------------------------------------------------

export const FOLLOW_DEFAULT_TICK_MS = 60000;

/** Follow-now tick interval, ms: config.refreshSeconds when > 0 (floored at 1s so
 *  a fractional/zero setting can't spin), else one minute. (Same rule as the
 *  timeline's followTickMs, so the two live modes read alike.) */
export function followTickMs(refreshSeconds: number): number {
    return refreshSeconds > 0 ? Math.max(1, refreshSeconds) * 1000 : FOLLOW_DEFAULT_TICK_MS;
}

/** A user action that might take over from follow-now. */
export type CalendarNav = 'page' | 'miniPick' | 'today' | 'view' | 'legend' | 'edit';

/** Whether a user action disarms follow-now: explicit navigation away (paging,
 *  a mini-nav day pick) does; Today, view switches, legend toggles and event
 *  edits keep it armed. (Mirrors the timeline's followDisarms.) */
export function followDisarms(nav: CalendarNav): boolean {
    return nav === 'page' || nav === 'miniPick';
}

/** Whether a follow-now tick actually has to re-anchor: only when the cursor's
 *  day differs from today-in-zone (the Today button's target). The no-op guard —
 *  an armed-but-current calendar must not re-render or re-write its outputs. */
/** Whether a follow tick should re-centre the week/day grid on "now" (with
 * scrollToNow on): only when the indicator drifted out of the visible band, so
 * armed mode doesn't fight the user's scrolling while the line is on screen. */
export function followScrollStale(scrollTop: number, clientHeight: number, nowY: number): boolean {
    return nowY < scrollTop + 24 || nowY > scrollTop + clientHeight - 24;
}

export function followCursorStale(cursor: Date, todayZone: Date): boolean {
    return fmtDate(cursor) !== fmtDate(todayZone);
}

/** The cursor after config.timezone changes (a bound zone usually arrives just
 *  after mount): a cursor on today in the old zone moves to today in the new
 *  one; any other date is a wall date and stays. */
export function cursorAfterZoneChange(cursor: Date, todayOldZone: Date, todayNewZone: Date): Date {
    return fmtDate(cursor) === fmtDate(todayOldZone) ? todayNewZone : cursor;
}

// --- legend category filter (state.hiddenCategories, two-way) ------------------

/** The next hidden-id array after a legend click, for `state.hiddenCategories`
 *  and `state.hiddenCalendars`. The prop is the source of truth: the component
 *  writes this result back and the re-render applies the filter (no internal copy). */
export function toggleHiddenId(hidden: ReadonlyArray<string>, id: string): string[] {
    return hidden.indexOf(id) >= 0 ? hidden.filter((c) => c !== id) : [...hidden, id];
}

/** Apply the legend filter: drop events whose category is hidden. A pre-set (or
 *  bound) hidden array therefore filters from first render. */
export function filterHiddenCategories(events: CalEvent[], hidden: ReadonlyArray<string>): CalEvent[] {
    if (!hidden || hidden.length === 0) {
        return events;
    }
    const h = new Set(hidden);
    return events.filter((ev) => !(ev.category && h.has(ev.category)));
}

// --- calendars (data.calendars, state.hiddenCalendars) ---------------------

/** One entry of data.calendars, as the component reads it. */
export interface CalendarDef {
    id: string;
    name: string;
    color: string;      // '' = none: the event's category colour applies
    visible: boolean;   // false = left out of the view: no list item, no events, not offered
    editable: boolean;  // false = read-only: no drag, resize, edit, delete or create
}

/** The calendar an event names, or undefined when it names none or one not listed. */
export function calendarOf(calendars: ReadonlyArray<CalendarDef>, ev: { calendarId?: string }): CalendarDef | undefined {
    return ev.calendarId ? calendars.find((c) => c.id === ev.calendarId) : undefined;
}

/** Whether the calendars let the user change an event (config.editable still has
 *  to allow it too). With no calendars configured, every event may be changed, as
 *  before calendars existed. Otherwise only an event on a listed, editable calendar:
 *  one naming an unlisted calendar, or none, is view-only (fail closed). */
export function calendarAllowsEdit(calendars: ReadonlyArray<CalendarDef>, ev: { calendarId?: string }): boolean {
    if (calendars.length === 0) {
        return true;
    }
    const cal = calendarOf(calendars, ev);
    return !!cal && cal.editable;
}

/** The bound row whose calendar decides for a drawn event, as it is bound now: the
 *  series row for an occurrence, else the event's own row; the event itself when no
 *  row has its id. A gesture or an open editor holds the event as it was when it
 *  began, and a data.events binding can move the row to another calendar since. */
export function liveRowOf<T extends OccurrenceTag & { id: string }>(ev: T, lookup: (id: string) => T | undefined): T {
    const occ = occurrenceOf(ev);
    return lookup(occ ? occ.seriesId : ev.id) || ev;
}

/** The calendars a new or edited event may go to: listed as visible and editable. */
export function writableCalendars(calendars: ReadonlyArray<CalendarDef>): CalendarDef[] {
    return calendars.filter((c) => c.visible && c.editable);
}

/** Whether creating is possible at all: always without calendars; with them, only
 *  while at least one calendar is writable. */
export function canCreateEvents(calendars: ReadonlyArray<CalendarDef>): boolean {
    return calendars.length === 0 || writableCalendars(calendars).length > 0;
}

/** The calendar the editor picks for a new event: the first writable one the user
 *  hasn't hidden, else the first writable one, else '' (no calendars). */
export function defaultCalendarId(calendars: ReadonlyArray<CalendarDef>, hidden: ReadonlyArray<string>): string {
    const writable = writableCalendars(calendars);
    const shown = writable.find((c) => hidden.indexOf(c.id) < 0);
    return shown ? shown.id : writable.length ? writable[0].id : '';
}

/** The calendars listed in the legend: all but those with visible: false. */
export function listedCalendars(calendars: ReadonlyArray<CalendarDef>): CalendarDef[] {
    return calendars.filter((c) => c.visible);
}

/** Drop the events of hidden calendars: listed ones that are in `hidden`
 *  (state.hiddenCalendars, the list's toggles) or have visible: false. An event
 *  with no calendar, or one that isn't listed, stays (it is drawn view-only):
 *  the list can't toggle it, so an unlisted id in `hidden` hides nothing. */
export function filterHiddenCalendars<T extends { calendarId?: string }>(
    events: T[], calendars: ReadonlyArray<CalendarDef>, hidden: ReadonlyArray<string>
): T[] {
    const toggled = new Set(hidden || []);
    const h = new Set<string>();
    calendars.forEach((c) => {
        if (!c.visible || toggled.has(c.id)) {
            h.add(c.id);
        }
    });
    if (h.size === 0) {
        return events;
    }
    return events.filter((ev) => !(ev.calendarId && h.has(ev.calendarId)));
}

/** An event's drawn copy carries its calendar's colour as a tag the styling
 *  helpers read under an event's own colour. Only the drawn copy: payloads build
 *  their fields one by one, so the tag is never written back. */
export function withCalendarColor<T extends CalEvent>(ev: T, calendars: ReadonlyArray<CalendarDef>): T {
    const cal = calendarOf(calendars, ev);
    return cal && cal.color ? { ...ev, __calendarColor: cal.color } : ev;
}

// --- search filter (state.filter, two-way) ------------------------------------

/** Apply the search filter: keep the events whose title, description or location
 *  contains the query, ignoring case and surrounding spaces. A blank query keeps
 *  everything. With `keepBackground`, background bands (display: 'background')
 *  stay whatever they say: in the time grid they show no text, so a match or a
 *  miss would be invisible, and they are context for the matches (a downtime
 *  window). Where a band is a titled row (the list, the day popover), pass false
 *  and it is matched like any event. */
export function filterEventsByText(events: CalEvent[], query: string, keepBackground = true): CalEvent[] {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
        return events;
    }
    return events.filter((ev) => (keepBackground && ev.display === 'background')
        || [ev.title, ev.description, ev.location].some((f) => !!f && f.toLowerCase().indexOf(q) >= 0));
}

/** Whether a search is set and, before it, the list had rows on the shown days:
 *  only then is an empty list the search's doing. `unsearched` can hold events
 *  outside those days (non-recurring events pass expandEvents unwindowed, and a
 *  weekend is not shown with showWeekends off), so count by day as the list does. */
export function searchHidEvents(query: string, unsearched: CalEvent[], days: string[]): boolean {
    if (!(query || '').trim()) {
        return false;
    }
    const byDay = groupEventsByDay(unsearched);
    return days.some((iso) => !!byDay[iso]);
}

// --- epoch-ms window outputs --------------------------------------------------

/** The visible ISO date window as UTC epoch-ms instants of the zone-local
 *  midnights those dates denote (half-open [startMs, endMs)) — for binding
 *  epoch/t_stamp queries directly. DST-correct: each midnight is resolved in
 *  `timeZone` (browser-local when empty), not derived by day arithmetic. */
export function visibleRangeMs(startIso: string, endIso: string, timeZone: string): { startMs: number; endMs: number } {
    return {
        startMs: toEpochMs(startIso, timeZone) ?? 0,
        endMs: toEpochMs(endIso, timeZone) ?? 0
    };
}

// --- week / day time-grid ---------------------------------------------------

export interface DayCol {
    iso: string;
    date: Date;
    isToday: boolean;
    isWeekend: boolean;
}

/** The day columns of the week containing `cursor` (respecting week-start & weekends). */
export function weekDays(
    cursor: Date, firstDay: number, showWeekends: boolean, todayDate: Date = today()
): DayCol[] {
    const start = startOfWeek(cursor, firstDay);
    const cols: DayCol[] = [];
    for (let i = 0; i < 7; i++) {
        const date = addDays(start, i);
        const dow = date.getDay();
        const isWeekend = dow === 0 || dow === 6;
        if (!showWeekends && isWeekend) {
            continue;
        }
        cols.push({ iso: fmtDate(date), date, isToday: sameDay(date, todayDate), isWeekend });
    }
    return cols;
}

// --- ISO 8601 week numbers (config.showWeekNumbers) ----------------------------

/** ISO 8601 week number (1-53) of a calendar date: weeks run Monday to Sunday and
 *  week 1 is the one holding the year's first Thursday. Counted on the date's
 *  wall fields in UTC, so a DST change inside the year can't skew the day count. */
export function isoWeek(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dow = d.getUTCDay() || 7;            // Monday = 1 .. Sunday = 7
    d.setUTCDate(d.getUTCDate() + 4 - dow);    // the Thursday of the same ISO week
    const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.floor((d.getTime() - jan1) / 86400000 / 7) + 1;
}

/** The ISO week number shown for the displayed week that holds `day`, whatever
 *  `firstDay` (config.weekStart) is. A week that doesn't start on Monday spans two
 *  ISO weeks; it shows the one holding most of its days, which is always the ISO
 *  week of its fourth day (for a Monday start, the Thursday: plain ISO). */
export function displayWeekNumber(day: Date, firstDay: number): number {
    return isoWeek(addDays(startOfWeek(day, firstDay), 3));
}

/** The work week view's columns: the days of the week containing `cursor` that
 *  are in `workDays` (Date.getDay() indexes), in week order. config.showWeekends
 *  doesn't apply: workDays alone decides, so a Sunday to Thursday or a six-day
 *  week shows as configured. */
export function workWeekDays(
    cursor: Date, firstDay: number, workDays: ReadonlyArray<number>, todayDate: Date = today()
): DayCol[] {
    return weekDays(cursor, firstDay, true, todayDate).filter((c) => workDays.indexOf(c.date.getDay()) >= 0);
}

/** Format minutes-from-midnight as zero-padded "HH:mm". */
export function hhmm(min: number): string {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
}

/** Minutes-from-midnight of an ISO datetime's time part, or null if it has none. */
export function timeMinutes(iso: string): number | null {
    const m = /T(\d{2}):(\d{2})/.exec(iso);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** An event is "timed" if it has a time-of-day and isn't flagged all-day. */
export function isTimed(ev: CalEvent): boolean {
    return !ev.allDay && timeMinutes(ev.start) !== null;
}

export interface TimedLayout {
    event: CalEvent;
    startMin: number;  // clamped to the visible window
    endMin: number;
    lane: number;      // 0-based column within its overlap cluster
    lanes: number;     // total columns in that cluster
    continuesUp?: boolean;    // event began on an earlier day (segment top is a continuation)
    continuesDown?: boolean;  // event continues onto a later day (segment bottom is a continuation)
}

interface DaySegment {
    startMin: number;  // clamped to the visible window
    endMin: number;
    isStart: boolean;  // dayIso is the event's first day
    isEnd: boolean;    // dayIso is the event's last day
}

/** The part of a timed event that falls on `dayIso`, clamped to the visible window,
 *  or null when none of it shows. A multi-day event covers every day it crosses;
 *  `fallbackEnd` gives the end of a single-day event whose end is missing or not
 *  after its start. */
function daySegment(
    ev: CalEvent, dayIso: string, winStart: number, winEnd: number, fallbackEnd: (sMin: number) => number
): DaySegment | null {
    const startDay = ev.start.slice(0, 10);
    const endDay = ev.end && ev.end.length >= 10 ? ev.end.slice(0, 10) : startDay;
    if (dayIso < startDay || dayIso > endDay) {
        return null; // not on this day
    }
    const isStart = dayIso === startDay;
    const isEnd = dayIso === endDay;
    const sMin = isStart ? (timeMinutes(ev.start) as number) : winStart;
    let eMin: number | null = isEnd ? (ev.end ? timeMinutes(ev.end) : null) : winEnd;
    if (eMin === null || eMin <= sMin) {
        if (!(isStart && isEnd)) {
            return null; // e.g. ends at 00:00 on the end day -> nothing to show
        }
        eMin = fallbackEnd(sMin);
    }
    const top = Math.max(sMin, winStart);
    const bot = Math.min(eMin, winEnd);
    if (bot <= winStart || top >= winEnd) {
        return null; // entirely outside the visible window
    }
    return { startMin: top, endMin: Math.max(bot, top + 1), isStart, isEnd };
}

/**
 * Lay out the timed events of one day on a vertical time grid: clamp to the visible
 * window, then pack overlapping events into side-by-side lanes. Events that
 * transitively overlap form a cluster; each gets a lane index and the cluster's lane
 * count, from which the renderer derives left/width.
 */
export function layoutDayEvents(
    events: CalEvent[], dayIso: string, winStart: number, winEnd: number, defaultDur: number
): TimedLayout[] {
    const items: TimedLayout[] = [];
    for (const ev of events) {
        if (!ev || !ev.start || ev.display === 'background' || !isTimed(ev)) {
            continue;
        }
        const seg = daySegment(ev, dayIso, winStart, winEnd, (sMin) => sMin + defaultDur);
        if (!seg) {
            continue;
        }
        items.push({
            event: ev, startMin: seg.startMin, endMin: seg.endMin, lane: 0, lanes: 1,
            continuesUp: !seg.isStart, continuesDown: !seg.isEnd
        });
    }
    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    let i = 0;
    while (i < items.length) {
        // Grow a cluster of transitively-overlapping events.
        let j = i;
        let clusterEnd = items[i].endMin;
        while (j + 1 < items.length && items[j + 1].startMin < clusterEnd) {
            j++;
            clusterEnd = Math.max(clusterEnd, items[j].endMin);
        }
        // Greedy lane assignment within the cluster.
        const laneEnds: number[] = [];
        for (let k = i; k <= j; k++) {
            let placed = false;
            for (let l = 0; l < laneEnds.length; l++) {
                if (laneEnds[l] <= items[k].startMin) {
                    items[k].lane = l;
                    laneEnds[l] = items[k].endMin;
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                items[k].lane = laneEnds.length;
                laneEnds.push(items[k].endMin);
            }
        }
        for (let k = i; k <= j; k++) {
            items[k].lanes = laneEnds.length;
        }
        i = j + 1;
    }
    return items;
}

// --- editing gesture math (pure) -------------------------------------------

/** Round minutes to the nearest `snap`. */
export function snapMinutes(min: number, snap: number): number {
    return Math.round(min / snap) * snap;
}

/** Convert a pixel offset within a day column into snapped, window-clamped minutes. */
export function minuteFromOffset(
    offsetY: number, slotPx: number, winStartMin: number, winEndMin: number, snap: number
): number {
    const m = winStartMin + (offsetY / slotPx) * 60;
    return Math.max(winStartMin, Math.min(winEndMin, snapMinutes(m, snap)));
}

/** Build an ISO 'YYYY-MM-DDTHH:mm:ss' from a day and minutes-from-midnight. */
export function isoDateTime(dayIso: string, min: number): string {
    return `${dayIso}T${pad2(Math.floor(min / 60))}:${pad2(min % 60)}:00`;
}

export interface BgBand {
    id: string;
    startMin: number;
    endMin: number;
    color?: string;
}

/** Timed background events on `dayIso` as clamped bands (no packing — full width).
 *  A multi-day band covers each day it crosses, like a multi-day event. */
export function backgroundBandsForDay(events: CalEvent[], dayIso: string, winStart: number, winEnd: number): BgBand[] {
    const out: BgBand[] = [];
    for (const ev of events) {
        if (!ev || ev.display !== 'background' || !ev.start || !isTimed(ev)) {
            continue;
        }
        // A band with no end runs to the window end; one with a bad end gets an hour.
        const seg = daySegment(ev, dayIso, winStart, winEnd, (sMin) => (ev.end ? sMin + 60 : winEnd));
        if (seg) {
            out.push({ id: ev.id, startMin: seg.startMin, endMin: seg.endMin, color: ev.color });
        }
    }
    return out;
}

// --- working hours (config.workdayStart / workdayEnd / workDays) ---------------

/** Monday to Friday, as Date.getDay() indexes: config.workDays when it names no valid day. */
export const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5];

/** config.workDays (weekday names, as config.weekStart spells them) as sorted
 *  Date.getDay() indexes (0 = Sunday). Unknown names are dropped; when none is
 *  left the work week is Monday to Friday, so a typo never empties it. */
export function parseWorkDays(raw: ReadonlyArray<unknown> | null | undefined): number[] {
    const days = (raw || [])
        .map((v) => WEEK_START_DAYS.indexOf(String(v ?? '').toLowerCase() as WeekStart))
        .filter((d, i, all) => d >= 0 && all.indexOf(d) === i)
        .sort((a, b) => a - b);
    return days.length ? days : DEFAULT_WORK_DAYS.slice();
}

/** The working day as wall minutes: config.workdayStart/End 'HH:mm' (the end may
 *  be '24:00'), or null when either is unset, malformed or the end isn't after
 *  the start. Null means no shading at all. */
export function parseWorkHours(start: string, end: string): { startMin: number; endMin: number } | null {
    const min = (v: string): number | null => {
        const m = /^(\d{1,2}):(\d{2})$/.exec((v || '').trim());
        if (!m) {
            return null;
        }
        const t = Number(m[1]) * 60 + Number(m[2]);
        return Number(m[2]) < 60 && t <= 24 * 60 ? t : null;
    };
    const s = min(start);
    const e = min(end);
    return s !== null && e !== null && s < e ? { startMin: s, endMin: e } : null;
}

/** The parts of one day's visible [winStart, winEnd) minute window that fall
 *  outside working hours, to be dimmed: the whole window on a day not in
 *  `workDays`, else the stretch before the start and after the end. None when
 *  shading is off (`hours` null). */
export function offHoursBands(
    dow: number, hours: { startMin: number; endMin: number } | null, workDays: ReadonlyArray<number>,
    winStart: number, winEnd: number
): Array<{ startMin: number; endMin: number }> {
    if (!hours || winEnd <= winStart) {
        return [];
    }
    if (workDays.indexOf(dow) < 0) {
        return [{ startMin: winStart, endMin: winEnd }];
    }
    const bands = [
        { startMin: winStart, endMin: Math.min(hours.startMin, winEnd) },
        { startMin: Math.max(hours.endMin, winStart), endMin: winEnd }
    ];
    return bands.filter((b) => b.endMin > b.startMin);
}

// --- month-view keyboard create buttons (one Tab stop, arrows move it) --------

/** The day whose create button is in the Tab order: the last one focused while it's
 *  still on screen, else today if it's in this month, else the 1st of the month. */
export function monthTabStop(grid: MonthGrid, lastIso: string): string {
    const cells = grid.weeks.reduce<DayCell[]>((all, week) => all.concat(week), []);
    const stop = cells.find((c) => c.iso === lastIso)
        || cells.find((c) => c.isToday && c.inMonth)
        || cells.find((c) => c.inMonth)
        || cells[0];
    return stop.iso;
}

/** The one week/day column whose create button is in the Tab order: the last one
 *  focused, else today, else the first column (#250). */
export function colTabStop(cols: DayCol[], lastIso: string): string {
    return (cols.find((c) => c.iso === lastIso) || cols.find((c) => c.isToday) || cols[0]).iso;
}

/** Where Left/Right move from a week/day column's create button: the neighbouring
 *  column, or `iso` itself at either end (no paging); null for any other key. */
export function colArrowTarget(cols: DayCol[], iso: string, key: string): string | null {
    const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    if (!step) {
        return null;
    }
    const target = cols[cols.findIndex((c) => c.iso === iso) + step];
    return target ? target.iso : iso;
}

/** Where an arrow key moves from `iso`: `iso` itself at the edge of the grid (no paging),
 *  null for any other key. Left/Right wrap between week rows, in reading order. */
export function monthArrowTarget(grid: MonthGrid, iso: string, key: string): string | null {
    const cols = grid.weeks[0].length;
    const delta: { [key: string]: number } = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
    if (!(key in delta)) {
        return null;
    }
    const cells = grid.weeks.reduce<DayCell[]>((all, week) => all.concat(week), []);
    const target = cells[cells.findIndex((c) => c.iso === iso) + delta[key]];
    return target ? target.iso : iso;
}
