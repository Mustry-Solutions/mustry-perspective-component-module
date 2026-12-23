// Pure mapping from the component's PropertyTree to typed CalendarProps. Extracted from
// CalendarMeta.getPropsReducer so it can be unit-tested without perspective-client.
import { PropReader } from '../../shared/propReader';
import { knownTimeZone, toWeekStart } from '../../shared/dateUtils';
import { CalendarProps, CalLabels, CalView, Category } from './calendarTypes';
import { CalendarDef, CalEvent, parseWorkDays, parseWorkHours } from './calendarLogic';
import { calendarLabelBase, EN_CALENDAR_LABELS } from '../../shared/labelPacks';
import { parseShifts } from '../../shared/shifts';

/** The built-in English UI text; config.locale swaps the base language (labelPacks)
 *  and config.labels overrides individual keys. */
export const DEFAULT_LABELS: CalLabels = EN_CALENDAR_LABELS;

function mapLabels(tree: PropReader, locale: string): CalLabels {
    const base = calendarLabelBase(locale);
    const out = {} as Record<string, string>;
    (Object.keys(base) as Array<keyof CalLabels>).forEach((k) => {
        // A value equal to the built-in English text counts as "unset": gateways
        // that ran an older module version can have the then-current schema
        // defaults materialized into the property tree, and those must not
        // shadow the locale pack. (To force English under another locale, use
        // any different wording or set config.locale = ''.)
        const v = tree.readString(`config.labels.${k}`, '');
        out[k] = v === '' || v === EN_CALENDAR_LABELS[k] ? base[k] : v;
    });
    return out as unknown as CalLabels;
}

/** `busy` from bound data: only an explicit false (or a DB's 0 / 'false') marks
 *  an event free; anything else set reads busy, and unset stays unset. */
function readBusy(v: unknown): boolean | undefined {
    if (v === undefined || v === null || v === '') {
        return undefined;
    }
    return !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false');
}

/** A calendar's visible / editable flag: unset reads true, and only an explicit
 *  false (or a DB's 0 / 'false') turns it off, as `busy` reads free. */
function readOnFlag(v: unknown): boolean {
    return readBusy(v) !== false;
}

/** data.calendars: entries without an id are dropped, and a repeated id keeps
 *  its first entry, so one id never has two answers to "may I edit this?". */
export function parseCalendars(raw: ReadonlyArray<unknown> | null | undefined): CalendarDef[] {
    const out: CalendarDef[] = [];
    (raw || []).forEach((c: any) => {
        const id = String((c && c.id) ?? '');
        if (!id || out.some((d) => d.id === id)) {
            return;
        }
        out.push({
            id,
            name: c && c.name ? String(c.name) : id,   // an empty or missing name shows the id
            color: String((c && c.color) || ''),
            visible: readOnFlag(c && c.visible),
            editable: readOnFlag(c && c.editable)
        });
    });
    return out;
}

/** One bound row. `withCalendar` is false when data.calendars is empty: a row's
 *  calendarId column is then dropped, so a view without calendars sends exactly
 *  the payloads it sent before calendars existed. */
function mapEvent(e: any, withCalendar: boolean): CalEvent {
    return {
        id: String((e && e.id) || ''),
        title: String((e && e.title) || ''),
        start: String((e && e.start) || ''),
        end: e && e.end ? String(e.end) : undefined,
        allDay: !!(e && e.allDay),
        color: e && e.color ? String(e.color) : undefined,
        category: e && e.category ? String(e.category) : undefined,
        calendarId: withCalendar && e && e.calendarId ? String(e.calendarId) : undefined,
        status: e && e.status ? String(e.status) : undefined,
        description: e && e.description ? String(e.description) : undefined,
        display: e && e.display ? String(e.display) : undefined,
        location: e && e.location ? String(e.location) : undefined,
        url: e && e.url ? String(e.url) : undefined,
        busy: readBusy(e && e.busy),
        rrule: e && e.rrule && e.rrule.freq ? e.rrule : undefined
    };
}

export function mapCalendarProps(tree: PropReader): CalendarProps {
    const locale = tree.readString('config.locale', '');
    const calendars = parseCalendars(tree.readArray('data.calendars', []));
    const toEvent = (e: any): CalEvent => mapEvent(e, calendars.length > 0);
    return {
        view: tree.readString('state.view', 'month') as CalView,
        showToolbar: tree.readBoolean('config.showToolbar', true),
        showMiniNav: tree.readBoolean('config.showMiniNav', true),
        showExport: tree.readBoolean('config.showExport', false),
        showExportIcs: tree.readBoolean('config.showExportIcs', false),
        showSearch: tree.readBoolean('config.showSearch', false),
        showWorkWeek: tree.readBoolean('config.showWorkWeek', false),
        showLegend: tree.readBoolean('config.showLegend', true),
        categories: (tree.readArray('config.categories', []) || [])
            .map((c: any) => ({
                id: String((c && c.id) || ''),
                label: String((c && (c.label ?? c.id)) || ''),
                color: String((c && c.color) || ''),
                icon: c && c.icon ? String(c.icon) : undefined
            }))
            .filter((c: Category) => c.id),
        emptyMessage: tree.readString('config.emptyMessage', 'No events'),
        loading: tree.readBoolean('config.loading', false),
        refetchDebounceMs: Math.max(0, tree.readNumber('config.refetchDebounceMs', 150)),
        editable: tree.readBoolean('config.editable', false),
        selectable: tree.readBoolean('config.selectable', false),
        builtInEditor: tree.readBoolean('config.builtInEditor', false),
        weekStart: toWeekStart(tree.readString('config.weekStart', 'monday')),
        locale,
        // An unknown id (a Java-only gateway zone like GMT+01:00) reads browser-local:
        // every zone call would otherwise throw, and week/day view would not render.
        timezone: knownTimeZone(tree.readString('config.timezone', '')),
        showWeekends: tree.readBoolean('config.showWeekends', true),
        showWeekNumbers: tree.readBoolean('config.showWeekNumbers', false),
        dayStartHour: tree.readNumber('config.dayStartHour', 0),
        dayEndHour: tree.readNumber('config.dayEndHour', 24),
        slotMinutes: ((v) => (Number.isFinite(v) && v >= 5 && v <= 60 && 60 % v === 0 ? v : 60))(tree.readNumber('config.slotMinutes', 60)),
        shifts: parseShifts(tree.readArray('config.shifts', [])),
        workHours: parseWorkHours(tree.readString('config.workdayStart', ''), tree.readString('config.workdayEnd', '')),
        workDays: parseWorkDays(tree.readArray('config.workDays', [])),
        scrollToHour: tree.readNumber('config.scrollToHour', 7),
        scrollToNow: tree.readBoolean('config.scrollToNow', false),
        refreshSeconds: tree.readNumber('config.refreshSeconds', 0),
        followNow: tree.readBoolean('state.followNow', false),
        filter: tree.readString('state.filter', ''),
        hiddenCategories: (tree.readArray('state.hiddenCategories', []) || [])
            .map((id: any) => String(id ?? ''))
            .filter((id: string) => id),
        hiddenCalendars: (tree.readArray('state.hiddenCalendars', []) || [])
            .map((id: any) => String(id ?? ''))
            .filter((id: string) => id),
        calendars,
        labels: mapLabels(tree, locale),
        events: (tree.readArray('data.events', []) || []).map(toEvent),
        recurringEvents: (tree.readArray('data.recurringEvents', []) || []).map(toEvent)
    };
}
