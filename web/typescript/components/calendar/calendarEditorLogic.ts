// Pure logic for the built-in event editor and the gesture commits: constructing
// an editor from an event, the recurrence rule round-trip, and the save / delete /
// move / resize decisions (what onChange should carry). Kept perspective-client-
// and DOM-free so it can be unit-tested under node jest; the component fires the
// returned ChangeSpec and closes the editor.
import { CalEvent, CalendarDef, RRule, calendarAllowsEdit, liveRowOf, writableCalendars } from './calendarLogic';
import {
    emitWall, firstGapWall, instantToZonedIso, reanchorSeries, seriesShiftDays, SeriesWrite, seriesWrite, toEpochMs, wallInGap, writtenRangeProblem
} from '../../shared/dateUtils';
import { occurrenceOf, shiftRule } from '../../shared/recurrence';
import { Editor } from './calendarTypes';

export { reanchorSeries };   // shared with the timeline; re-exported for callers/tests

/** What a mutation should fire: the onChange action, payload, and recurrence context. */
export interface ChangeSpec {
    action: 'create' | 'edit' | 'delete' | 'move' | 'resize';
    event: object;
    previous?: object;   // the event before the change (see eventSnapshot); unset on create
    extra?: { scope?: 'series' | 'occurrence'; seriesId?: string; occurrenceDate?: string | null };
}

/** Lookup for the raw (unexpanded) base event of a series id in the bound data. */
export type BaseEventLookup = (id: string) => CalEvent | undefined;

/** Default recurrence + edit-context fields for a fresh editor (no repeat, no series). */
export function editorDefaults(): Pick<Editor,
    'repeatFreq' | 'repeatInterval' | 'repeatByweekday' | 'repeatEndMode' | 'repeatUntil' | 'repeatCount' |
    'seriesId' | 'occurrenceDate' | 'scope'> {
    return {
        repeatFreq: '', repeatInterval: 1, repeatByweekday: [], repeatEndMode: 'never', repeatUntil: '', repeatCount: 10,
        seriesId: null, occurrenceDate: null, scope: 'series'
    };
}

/** A fresh editor for a new event on the given range. */
export function editorForCreate(
    startIso: string, endIso: string, allDay: boolean, defaultCategory: string, defaultCalendar = ''
): Editor {
    const start = allDay ? startIso.slice(0, 10) : startIso.slice(0, 16);
    const end = allDay ? (endIso || startIso).slice(0, 10) : endIso.slice(0, 16);
    return {
        id: null, title: '', start, end, allDay, category: defaultCategory, calendarId: defaultCalendar,
        description: '', location: '', url: '',
        ...editorDefaults()
    };
}

/** An editor pre-filled from an existing event, to edit it in place. For a recurring
 *  occurrence it recovers the series' rule and defaults the apply-to scope to
 *  "this event". */
export function editorForEvent(ev: CalEvent, baseEventById: BaseEventLookup): Editor {
    const allDay = !!ev.allDay;
    const cut = (v: string | undefined) => (v || '').slice(0, allDay ? 10 : 16);
    const rawId = ev.id || '';
    const occ = occurrenceOf(ev);
    const seriesId = occ ? occ.seriesId : null;
    const occurrenceDate = occ ? occ.occurrenceDate : null;
    const series = seriesId ? baseEventById(seriesId) : undefined;
    const rr = series ? series.rrule : undefined;
    return {
        id: rawId,
        title: ev.title || '',
        start: cut(ev.start),
        end: cut(ev.end || ev.start),
        allDay,
        category: ev.category || '',
        calendarId: ev.calendarId || '',
        description: ev.description || '',
        location: ev.location || '',
        url: ev.url || '',
        carry: {
            ...(ev.color ? { color: ev.color } : {}),
            ...(ev.status ? { status: ev.status } : {}),
            ...(ev.display ? { display: ev.display } : {}),
            ...(ev.busy !== undefined ? { busy: ev.busy } : {})
        },
        opened: ev,
        ...(series ? { openedSeries: series } : {}),
        repeatFreq: rr ? rr.freq : '',
        repeatInterval: rr && rr.interval ? rr.interval : 1,
        repeatByweekday: rr && rr.byweekday ? rr.byweekday.slice() : [],
        repeatEndMode: rr ? (rr.until ? 'until' : (rr.count ? 'count' : 'never')) : 'never',
        repeatUntil: rr && rr.until ? rr.until : '',
        repeatCount: rr && rr.count ? rr.count : 10,
        seriesId,
        occurrenceDate,
        scope: occ ? 'occurrence' : 'series'
    };
}

/** Whether `end` is a later instant than `start` once both are resolved in the
 *  zone. Wall strings can't answer this: a DST gap moves a time forward, so
 *  New York 02:30 to 03:00 on spring-forward day is really 03:30 to 03:00. */
export function resolvesForward(start: string, end: string, timezone: string): boolean {
    const s = toEpochMs(start, timezone);
    const e = toEpochMs(end, timezone);
    return s !== null && e !== null && e > s;
}

/** The start and end walls saving the editor writes: a whole-series edit moves
 *  the series by the days the opened occurrence moved and takes the editor's
 *  times (see seriesWrite); anything else writes the editor's walls as they are. */
function writtenWalls(ed: Editor, timezone: string, baseEventById: BaseEventLookup): SeriesWrite {
    if (ed.seriesId && ed.scope === 'series') {
        const w = seriesWrite(baseEventById(ed.seriesId), ed.occurrenceDate, ed.start, ed.end, ed.allDay, timezone);
        // A save that drops the rule makes a one-off, which is checked like any other.
        return { ...w, unchanged: w.unchanged && !!ed.repeatFreq };
    }
    return { start: ed.start, end: ed.end, unchanged: false };
}

/** Whether the calendars let the editor write what it holds (always, without
 *  calendars): the event it was opened on must still be on an editable calendar,
 *  read from its row as bound now (a binding can make the calendar read-only, or
 *  move the row to another calendar, while the editor is open), and a save must
 *  go to a writable calendar. `saving` false = a delete, which lands nowhere. */
export function editorCalendarsAllow(
    ed: Editor, calendars: ReadonlyArray<CalendarDef>, saving: boolean, baseEventById: BaseEventLookup = () => undefined
): boolean {
    if (calendars.length === 0) {
        return true;
    }
    if (ed.opened && !calendarAllowsEdit(calendars, liveRowOf(ed.opened, baseEventById))) {
        return false;
    }
    return !saving || writableCalendars(calendars).some((c) => c.id === ed.calendarId);
}

/** Why the editor can't save, or null when it can: 'parse' = a time field is
 *  empty/incomplete; 'range' = the end is not after the start, compared as the
 *  instants that would be written (all-day events may end on their start date —
 *  the end is inclusive in the editor); 'gap' = the same, because a DST gap
 *  skips one of the times (see editorGapWall). A whole-series edit is checked
 *  where it is written, on the series' own (possibly moved) date, not on the
 *  occurrence that was opened; one that keeps the series' stored times is
 *  always allowed, so a series created in a gap can still be renamed.
 *  'calendar' = the times are fine, but the calendars no longer allow the save
 *  (see editorCalendarsAllow). */
export function editorProblem(
    ed: Editor, timezone: string, baseEventById: BaseEventLookup = () => undefined,
    calendars: ReadonlyArray<CalendarDef> = []
): 'parse' | 'range' | 'gap' | 'calendar' | null {
    const problem = timeProblem(ed, timezone, baseEventById);
    return problem || (editorCalendarsAllow(ed, calendars, true, baseEventById) ? null : 'calendar');
}

function timeProblem(ed: Editor, timezone: string, baseEventById: BaseEventLookup): 'parse' | 'range' | 'gap' | null {
    if (ed.allDay) {
        if (ed.start.length < 10 || ed.end.length < 10) {
            return 'parse';
        }
        return ed.end.slice(0, 10) >= ed.start.slice(0, 10) ? null : 'range';
    }
    if (ed.start.length < 16 || ed.end.length < 16) {
        return 'parse';
    }
    if (toEpochMs(ed.start, timezone) === null || toEpochMs(ed.end, timezone) === null) {
        return 'parse';
    }
    const w = writtenWalls(ed, timezone, baseEventById);
    return writtenRangeProblem(w.start, w.end, timezone, w.unchanged);
}

/** The time a save would write that a DST gap skips, as 'YYYY-MM-DDTHH:mm…'
 *  (for the 'gap' message), or null. */
export function editorGapWall(ed: Editor, timezone: string, baseEventById: BaseEventLookup = () => undefined): string | null {
    if (ed.allDay) {
        return null;
    }
    const w = writtenWalls(ed, timezone, baseEventById);
    return firstGapWall([w.start, w.end], timezone);
}

/** The editor patch for flipping the all-day toggle: trim to dates, or restore
 *  default working-hour times where the value has none. */
export function toggleAllDayPatch(ed: Editor, allDay: boolean): Partial<Editor> {
    if (allDay) {
        return { allDay: true, start: ed.start.slice(0, 10), end: ed.end.slice(0, 10) };
    }
    return {
        allDay: false,
        start: ed.start.length >= 16 ? ed.start : `${ed.start.slice(0, 10)}T09:00`,
        end: ed.end.length >= 16 ? ed.end : `${ed.end.slice(0, 10)}T10:00`
    };
}

/** Build an RRule from the editor's repeat fields (undefined = does not repeat).
 *  Preserves an existing series' exdate list (and weekly wkst) when re-saving the whole series. */
export function buildRRule(ed: Editor, baseEventById: BaseEventLookup): RRule | undefined {
    if (!ed.repeatFreq) {
        return undefined;
    }
    const rr: RRule = { freq: ed.repeatFreq };
    if (ed.repeatInterval > 1) {
        rr.interval = ed.repeatInterval;
    }
    if (ed.repeatFreq === 'weekly' && ed.repeatByweekday.length) {
        rr.byweekday = ed.repeatByweekday.slice().sort((a, b) => a - b);
    }
    if (ed.repeatEndMode === 'until' && ed.repeatUntil) {
        rr.until = ed.repeatUntil;
    } else if (ed.repeatEndMode === 'count' && ed.repeatCount > 0) {
        rr.count = ed.repeatCount;
    }
    const base = ed.seriesId ? baseEventById(ed.seriesId) : undefined;
    if (rr.byweekday && base && base.rrule && base.rrule.wkst !== undefined) {
        rr.wkst = base.rrule.wkst;               // the editor has no week-start field; keep the series'
    }
    if (base && base.rrule && base.rrule.exdate && base.rrule.exdate.length) {
        rr.exdate = base.rrule.exdate.slice();   // keep prior exceptions across a series edit
    }
    // A whole-series edit that moved the start date moves the rule with it.
    const shift = base && ed.scope === 'series' ? seriesShiftDays(ed.occurrenceDate, ed.start) : 0;
    return shiftRule(rr, shift, base && base.rrule);
}

/**
 * Decide what saving the editor should fire:
 *  (1) one occurrence of a series -> a detached standalone override (the series gets an EXDATE);
 *  (2) the whole series -> the base event, moved by the days the opened
 *      occurrence's start date moved (0 when only times changed), keeping the
 *      edited span in days, with the (possibly removed) rule, whose exdates
 *      move with it. A save that keeps the series' times writes its stored
 *      start/end back where a DST gap skips them, instead of resolving them;
 *  (3) a plain create / edit of a standalone event.
 */
export function editorSaveSpec(
    ed: Editor,
    timezone: string,
    baseEventById: BaseEventLookup,
    newId: () => string = () => `evt-${new Date().getTime()}`
): ChangeSpec {
    const norm = (v: string) => (ed.allDay ? v.slice(0, 10) : (v.length === 16 ? `${v}:00` : v));
    // carry = fields the editor doesn't edit (colour/status/display), so a verbatim
    // write-back never strips them from the row.
    const common = {
        title: ed.title || 'New event', allDay: ed.allDay, category: ed.category,
        // Only when set, so a calendar without data.calendars sends what it always did.
        ...(ed.calendarId ? { calendarId: ed.calendarId } : {}),
        description: ed.description, location: ed.location.trim(), url: ed.url.trim(), ...(ed.carry || {})
    };

    if (ed.seriesId && ed.scope === 'occurrence') {
        const id = `${ed.seriesId}-x-${ed.occurrenceDate}`;
        return {
            action: 'edit',
            event: {
                id,
                ...common,
                start: emitWall(norm(ed.start), ed.allDay, timezone),
                end: emitWall(norm(ed.end), ed.allDay, timezone)
            },
            ...previousOf(ed, timezone, baseEventById),
            extra: { scope: 'occurrence', seriesId: ed.seriesId, occurrenceDate: ed.occurrenceDate }
        };
    }

    const rr = buildRRule(ed, baseEventById);

    if (ed.seriesId && ed.scope === 'series') {
        const w = writtenWalls({ ...ed, start: norm(ed.start), end: norm(ed.end) }, timezone, baseEventById);
        const base = baseEventById(ed.seriesId);
        // Unchanged times: a stored time a gap skips stays as written, not resolved.
        const keep = (wall: string, raw: string | undefined): string =>
            (w.unchanged && raw && !ed.allDay && wallInGap(wall, timezone) ? raw : emitWall(wall, ed.allDay, timezone));
        return {
            action: 'edit',
            event: {
                id: ed.seriesId,
                ...common,
                start: keep(w.start, base && base.start),
                end: keep(w.end, base && base.end),
                rrule: rr || null   // null = recurrence removed from the series
            },
            ...previousOf(ed, timezone, baseEventById),
            extra: { scope: 'series', seriesId: ed.seriesId }
        };
    }

    const isEdit = ed.id !== null;
    return {
        action: isEdit ? 'edit' : 'create',
        event: {
            id: isEdit ? ed.id : newId(),
            ...common,
            start: emitWall(norm(ed.start), ed.allDay, timezone),
            end: emitWall(norm(ed.end), ed.allDay, timezone),
            rrule: rr || null
        },
        ...(isEdit ? previousOf(ed, timezone, baseEventById) : {})
    };
}

/** Decide what deleting from the editor should fire (null = nothing to delete). */
export function editorDeleteSpec(
    ed: Editor, timezone = '', baseEventById: BaseEventLookup = () => undefined
): ChangeSpec | null {
    if (ed.id === null) {
        return null;
    }
    const previous = previousOf(ed, timezone, baseEventById);
    // One occurrence of a series -> EXDATE (and drop any override for that date).
    if (ed.seriesId && ed.scope === 'occurrence') {
        return {
            action: 'delete',
            event: { id: `${ed.seriesId}-x-${ed.occurrenceDate}` },
            ...previous,
            extra: { scope: 'occurrence', seriesId: ed.seriesId, occurrenceDate: ed.occurrenceDate }
        };
    }
    // Whole series.
    if (ed.seriesId && ed.scope === 'series') {
        return {
            action: 'delete', event: { id: ed.seriesId }, ...previous, extra: { scope: 'series', seriesId: ed.seriesId }
        };
    }
    // Plain standalone delete.
    return { action: 'delete', event: { id: ed.id, title: ed.title || '' }, ...previous };
}

/**
 * onChange's `previous` for an editor save or delete, as `{ previous }` ({} when
 * there is nothing to report). It describes the same row `event` does, before
 * the change, as it was when the editor opened: "All events" = the series row
 * (with its rule); "This event" = the occurrence as it was shown, under the
 * override id `event` carries; a standalone event = the event as it was opened.
 * The editor's own fields are never used: they already hold the user's edits.
 */
function previousOf(ed: Editor, timezone: string, baseEventById: BaseEventLookup): { previous?: object } {
    if (ed.seriesId && ed.scope === 'series') {
        // The live lookup is only a fallback for an editor built without editorForEvent.
        const base = ed.openedSeries || baseEventById(ed.seriesId);
        return base ? { previous: eventSnapshot(zonedEvent(base, timezone), timezone, true) } : {};
    }
    if (!ed.opened) {
        return {};
    }
    const id = ed.seriesId ? `${ed.seriesId}-x-${ed.occurrenceDate}` : ed.opened.id;
    return { previous: eventSnapshot({ ...ed.opened, id }, timezone) };
}

/** A bound (raw) event with its instants read as wall times in the zone, the
 *  way the grid shows it; what eventSnapshot expects. */
function zonedEvent(ev: CalEvent, timezone: string): CalEvent {
    return {
        ...ev,
        start: instantToZonedIso(ev.start, timezone),
        end: ev.end != null ? instantToZonedIso(ev.end, timezone) : undefined
    };
}

/** An event as onChange's `previous` reports it: the fields a gesture's `event`
 *  carries, with times in the same form, plus the rule of a series. For a
 *  stored series row (`stored`), a time a DST gap skips stays as written, as a
 *  whole-series save keeps it (#297); anything else (an occurrence, which no
 *  row holds, or a one-off event) is resolved exactly as `event` is. */
export function eventSnapshot(ev: CalEvent, timezone: string, stored = false): object {
    const allDay = !!ev.allDay;
    const wall = (v: string | undefined): string =>
        (stored && v && !allDay && wallInGap(v, timezone) ? v : emitWall(v ?? '', allDay, timezone));
    return {
        ...changedEvent(ev, {}, timezone),
        start: wall(ev.start),
        end: wall(ev.end),
        ...(ev.rrule ? { rrule: ev.rrule } : {})
    };
}

/** A complete event object (incl. category/notes, raw colour) with start/end overrides applied — for onChange. */
function changedEvent(ev: CalEvent, over: { start?: string; end?: string }, timezone: string): object {
    const allDay = !!ev.allDay;
    return {
        id: ev.id || '',
        title: ev.title || '',
        start: emitWall(over.start ?? ev.start ?? '', allDay, timezone),
        end: emitWall(over.end ?? ev.end ?? '', allDay, timezone),
        allDay,
        color: ev.color || '',         // raw override only (empty when category- or calendar-coloured)
        category: ev.category || '',
        ...(ev.calendarId ? { calendarId: ev.calendarId } : {}),
        description: ev.description || '',
        // Untouched-by-gestures fields ride along so verbatim write-backs keep them.
        ...(ev.status ? { status: ev.status } : {}),
        ...(ev.display ? { display: ev.display } : {}),
        // Always strings, as an editor save writes them, so event and previous
        // never differ by a missing key versus an empty one.
        location: ev.location || '',
        url: ev.url || '',
        ...(ev.busy !== undefined ? { busy: ev.busy } : {})
    };
}

/** Whether a committed move/resize may fire: false when a DST gap would turn the
 *  dragged range into one that ends at or before its start. The drag only refuses
 *  what the gap collapses: a range whose wall times already don't run forward
 *  (bound data can carry that, and the grid draws it with a fallback end) can
 *  still be moved. All-day and open-ended ranges have no times to collapse. Times
 *  are naive wall strings here, so comparing them directly is safe. */
export function gestureKeepsOrder(
    ev: CalEvent, over: { start?: string; end?: string }, timezone: string
): boolean {
    const end = over.end ?? ev.end;
    if (ev.allDay || !end) {
        return true;
    }
    const start = over.start ?? ev.start;
    return !(start < end) || resolvesForward(start, end, timezone);
}

/** What a committed move/resize should fire. Dragging a single recurring occurrence
 *  detaches it into a standalone override + an EXDATE on the series. */
export function moveResizeSpec(
    action: 'move' | 'resize',
    ev: CalEvent,
    over: { start?: string; end?: string },
    timezone: string
): ChangeSpec {
    // `previous` is the same event before the drag: for an occurrence, as it was
    // shown, under the override id the change creates.
    const occ = occurrenceOf(ev);
    if (occ) {
        const { seriesId, occurrenceDate } = occ;
        const target = { ...ev, id: `${seriesId}-x-${occurrenceDate}` };
        return {
            action,
            event: changedEvent(target, over, timezone),
            previous: eventSnapshot(target, timezone),
            extra: { scope: 'occurrence', seriesId, occurrenceDate }
        };
    }
    return { action, event: changedEvent(ev, over, timezone), previous: eventSnapshot(ev, timezone) };
}
