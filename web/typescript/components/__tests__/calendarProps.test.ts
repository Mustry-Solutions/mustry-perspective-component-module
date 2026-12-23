import { DEFAULT_LABELS, mapCalendarProps, parseCalendars } from '../calendar/calendarProps';
import { stubReader } from './_stubReader';
import { moveResizeSpec } from '../calendar/calendarEditorLogic';

describe('mapCalendarProps (calendar reducer)', () => {
    it('applies defaults when config/data/state are empty', () => {
        const p = mapCalendarProps(stubReader({}));
        expect(p.view).toBe('month');
        expect(p.showToolbar).toBe(true);
        expect(p.showMiniNav).toBe(true);
        expect(p.showExport).toBe(false);
        expect(p.showExportIcs).toBe(false);
        expect(p.showSearch).toBe(false);
        expect(p.showWorkWeek).toBe(false);
        expect(p.filter).toBe('');
        expect(p.showLegend).toBe(true);
        expect(p.editable).toBe(false);
        expect(p.selectable).toBe(false);
        expect(p.builtInEditor).toBe(false);
        expect(p.weekStart).toBe('monday');
        expect(p.locale).toBe('');
        expect(p.timezone).toBe('');
        expect(p.showWeekends).toBe(true);
        expect(p.showWeekNumbers).toBe(false);
        expect(p.workHours).toBeNull();
        expect(p.workDays).toEqual([1, 2, 3, 4, 5]);
        expect(p.dayStartHour).toBe(0);
        expect(p.dayEndHour).toBe(24);
        expect(p.scrollToHour).toBe(7);
        expect(p.scrollToNow).toBe(false);
        expect(p.refreshSeconds).toBe(0);
        expect(p.followNow).toBe(false);
        expect(p.hiddenCategories).toEqual([]);
        expect(p.emptyMessage).toBe('No events');
        expect(p.loading).toBe(false);
        expect(p.refetchDebounceMs).toBe(150);
        expect(p.categories).toEqual([]);
        expect(p.events).toEqual([]);
        expect(p.recurringEvents).toEqual([]);
        expect(p.labels).toEqual(DEFAULT_LABELS);   // full English label set by default
    });

    it('labels: individual keys override, the rest keep their English defaults', () => {
        const p = mapCalendarProps(stubReader({
            config: { labels: { today: "Aujourd'hui", allDayTime: 'journée', more: '+{n} autres' } }
        }));
        expect(p.labels.today).toBe("Aujourd'hui");
        expect(p.labels.allDayTime).toBe('journée');
        expect(p.labels.more).toBe('+{n} autres');
        expect(p.labels.month).toBe('Month');       // untouched keys fall back
        expect(p.labels.editEvent).toBe('Edit event');
    });

    it('reads showWeekNumbers, and the week label follows the locale pack (#271)', () => {
        const p = mapCalendarProps(stubReader({ config: { showWeekNumbers: true, locale: 'de-DE' } }));
        expect(p.showWeekNumbers).toBe(true);
        expect(p.labels.weekNumber).toBe('KW {n}');
        expect(mapCalendarProps(stubReader({})).labels.weekNumber).toBe('Week {n}');
    });

    it('reads the search box toggle and the two-way filter (#271)', () => {
        const p = mapCalendarProps(stubReader({ config: { showSearch: true }, state: { filter: 'pump' } }));
        expect(p.showSearch).toBe(true);
        expect(p.filter).toBe('pump');
    });

    it('reads the working hours and days (#271)', () => {
        const p = mapCalendarProps(stubReader({
            config: { workdayStart: '06:00', workdayEnd: '22:00', workDays: ['monday', 'tuesday', 'saturday'] }
        }));
        expect(p.workHours).toEqual({ startMin: 360, endMin: 1320 });
        expect(p.workDays).toEqual([1, 2, 6]);
    });

    it('reads the work week toggle and view (#271)', () => {
        const p = mapCalendarProps(stubReader({ config: { showWorkWeek: true, locale: 'nl' }, state: { view: 'workweek' } }));
        expect(p.showWorkWeek).toBe(true);
        expect(p.view).toBe('workweek');
        expect(p.labels.workWeek).toBe('Werkweek');
    });

    it('reads followNow (live follow mode, two-way)', () => {
        const p = mapCalendarProps(stubReader({ state: { followNow: true } }));
        expect(p.followNow).toBe(true);
    });

    it('labels: config.locale selects a built-in language pack', () => {
        const fr = mapCalendarProps(stubReader({ config: { locale: 'fr' } }));
        expect(fr.labels.today).toBe("Aujourd'hui");
        expect(fr.labels.followNow).toBe('En direct');
        expect(fr.labels.month).toBe('Mois');
        expect(fr.labels.editEvent).toBe("Modifier l'événement");
        const de = mapCalendarProps(stubReader({ config: { locale: 'de-AT' } }));   // region variants match the base language
        expect(de.labels.today).toBe('Heute');
        expect(de.labels.doesNotRepeat).toBe('Wiederholt sich nicht');
        const xx = mapCalendarProps(stubReader({ config: { locale: 'xx-YY' } }));   // unknown -> English
        expect(xx.labels.today).toBe('Today');
    });

    it('labels: materialized English defaults do not shadow the locale pack', () => {
        const p = mapCalendarProps(stubReader({
            config: { locale: 'fr', labels: { today: 'Today', month: 'Mes' } }
        }));
        expect(p.labels.today).toBe("Aujourd'hui");   // English default -> pack
        expect(p.labels.month).toBe('Mes');           // real override wins
    });

    it('labels: an explicit config.labels key beats the locale pack', () => {
        const p = mapCalendarProps(stubReader({
            config: { locale: 'fr', labels: { today: 'NU!' } }
        }));
        expect(p.labels.today).toBe('NU!');       // override wins
        expect(p.labels.month).toBe('Mois');      // the rest stay French
    });

    it('reads loading + refetchDebounceMs (clamped to >= 0) and the separate recurringEvents source', () => {
        const p = mapCalendarProps(stubReader({
            config: { loading: true, refetchDebounceMs: -50 },
            data: { recurringEvents: [{ id: 'r1', title: 'Standup', start: '2026-06-01T09:00:00', rrule: { freq: 'weekly' } }] }
        }));
        expect(p.loading).toBe(true);
        expect(p.refetchDebounceMs).toBe(0);   // negative clamped
        expect(p.recurringEvents).toHaveLength(1);
        expect(p.recurringEvents[0].rrule).toEqual({ freq: 'weekly' });
    });

    it('accepts valid slotMinutes (divisors of 60) and rejects the rest', () => {
        const slot = (v: any) => mapCalendarProps(stubReader({ config: { slotMinutes: v } })).slotMinutes;
        expect(slot(15)).toBe(15);
        expect(slot(5)).toBe(5);
        expect(slot(30)).toBe(30);
        expect(slot(7)).toBe(60);    // not a divisor -> fallback
        expect(slot(0)).toBe(60);    // out of range -> fallback
        expect(slot(90)).toBe(60);   // > 60 -> fallback
    });

    it('maps shifts: defaults to empty, drops malformed entries', () => {
        expect(mapCalendarProps(stubReader({})).shifts).toEqual([]);
        const p = mapCalendarProps(stubReader({
            config: { shifts: [
                { label: 'Early', start: '06:00' },
                { label: 'Broken', start: '99:00' },   // invalid -> dropped
                { label: 'Late', start: '14:00' }
            ] }
        }));
        expect(p.shifts).toEqual([
            { label: 'Early', start: '06:00' },
            { label: 'Late', start: '14:00' }
        ]);
    });

    it('reads a custom (or empty/opt-out) emptyMessage', () => {
        expect(mapCalendarProps(stubReader({ config: { emptyMessage: 'Nothing scheduled' } })).emptyMessage).toBe('Nothing scheduled');
        expect(mapCalendarProps(stubReader({ config: { emptyMessage: '' } })).emptyMessage).toBe('');
    });

    it('reads config overrides', () => {
        const p = mapCalendarProps(stubReader({
            state: { view: 'week' }, config: { editable: true, selectable: true, builtInEditor: true,
                timezone: 'America/Chicago', dayStartHour: 6, dayEndHour: 20,
                scrollToNow: true, refreshSeconds: 60, showWeekends: false, weekStart: 'sunday' }
        }));
        expect(p.view).toBe('week');
        expect(p.editable).toBe(true);
        expect(p.selectable).toBe(true);
        expect(p.builtInEditor).toBe(true);
        expect(p.timezone).toBe('America/Chicago');
        expect(p.dayStartHour).toBe(6);
        expect(p.dayEndHour).toBe(20);
        expect(p.slotMinutes).toBe(60);   // default
        expect(p.scrollToNow).toBe(true);
        expect(p.refreshSeconds).toBe(60);
        expect(p.showWeekends).toBe(false);
        expect(p.weekStart).toBe('sunday');
    });

    it('maps categories: label falls back to id, entries without an id are dropped', () => {
        const p = mapCalendarProps(stubReader({
            config: { categories: [
                { id: 'ops', label: 'Operations', color: '#0c7bb3', icon: 'material/settings' },
                { id: 'x', color: '#ffffff' },     // no label -> id
                { color: '#000000' }               // no id -> filtered
            ] }
        }));
        expect(p.categories).toEqual([
            { id: 'ops', label: 'Operations', color: '#0c7bb3', icon: 'material/settings' },
            { id: 'x', label: 'x', color: '#ffffff', icon: undefined }
        ]);
    });

    it('maps events: coerces start, drops empty end, keeps rrule only with a freq', () => {
        const p = mapCalendarProps(stubReader({
            data: { events: [
                { id: '1', title: 'A', start: 1782655200000 },                    // epoch -> string
                { id: '2', title: 'B', start: '2026-06-24T09:00:00', end: '2026-06-24T10:00:00',
                  color: '#fff', category: 'ops', status: 'done', description: 'n',
                  display: 'background', rrule: { freq: 'daily', exdate: ['2026-06-25'] } },
                { id: '3', title: 'C', start: '2026-06-24', rrule: { interval: 2 } }  // no freq -> undefined
            ] }
        }));
        expect(p.events[0].start).toBe('1782655200000');
        expect(p.events[0].end).toBeUndefined();
        expect(p.events[0].allDay).toBe(false);
        expect(p.events[1].rrule).toEqual({ freq: 'daily', exdate: ['2026-06-25'] });
        expect(p.events[1].display).toBe('background');
        expect(p.events[1].status).toBe('done');
        expect(p.events[2].rrule).toBeUndefined();
    });

    it('maps location, url and busy; only an explicit false (or a DB 0) marks an event free (#270)', () => {
        const busyOf = (busy: unknown) => mapCalendarProps(stubReader({
            data: { events: [{ id: '1', start: '2026-06-24', busy }] }
        })).events[0].busy;
        const p = mapCalendarProps(stubReader({
            data: { events: [{ id: '1', start: '2026-06-24', location: 'Line 3', url: 'https://x.example/' }] }
        }));
        expect(p.events[0]).toMatchObject({ location: 'Line 3', url: 'https://x.example/', busy: undefined });
        for (const v of [false, 0, '0', 'false', 'FALSE']) {
            expect(busyOf(v)).toBe(false);
        }
        for (const v of [true, 1, 'true', 'yes']) {
            expect(busyOf(v)).toBe(true);
        }
        for (const v of [undefined, null, '']) {
            expect(busyOf(v)).toBeUndefined();
        }
    });
});

describe('emptyMessageText (empty-badge localization guard)', () => {
    const { emptyMessageText } = require('../../shared/labelPacks');
    const { calendarLabelBase, timelineLabelBase } = require('../../shared/labelPacks');

    it('the English schema default follows the locale pack', () => {
        expect(emptyMessageText('No events', calendarLabelBase('fr').noEvents)).toBe('Aucun événement');
        expect(emptyMessageText('No events', timelineLabelBase('de').noEvents)).toBe('Keine Ereignisse');
    });

    it('any other value is an explicit author choice', () => {
        expect(emptyMessageText('Nothing here', 'Aucun événement')).toBe('Nothing here');
        expect(emptyMessageText('', 'Aucun événement')).toBe('');   // '' hides the badge
    });
});

describe('mapCalendarProps config.timezone', () => {
    it('keeps a zone the browser knows', () => {
        expect(mapCalendarProps(stubReader({ config: { timezone: 'America/Chicago' } })).timezone).toBe('America/Chicago');
    });
    it('reads an id the browser does not know (a Java-only gateway zone) as browser-local', () => {
        expect(mapCalendarProps(stubReader({ config: { timezone: 'GMT+01:00' } })).timezone).toBe('');
    });
});

describe('calendars (#272)', () => {
    it('no calendars by default, nothing hidden', () => {
        const p = mapCalendarProps(stubReader({}));
        expect(p.calendars).toEqual([]);
        expect(p.hiddenCalendars).toEqual([]);
    });

    it('reads data.calendars, event.calendarId and state.hiddenCalendars', () => {
        const p = mapCalendarProps(stubReader({
            data: {
                calendars: [{ id: 'prod', name: 'Production', color: '#2e86c1', editable: true }],
                events: [{ id: 'a', title: 'A', start: '2026-06-17', calendarId: 'prod' }, { id: 'b', title: 'B', start: '2026-06-17' }]
            },
            state: { hiddenCalendars: ['prod', '', null] }
        }));
        expect(p.calendars).toEqual([{ id: 'prod', name: 'Production', color: '#2e86c1', visible: true, editable: true }]);
        expect(p.events[0].calendarId).toBe('prod');
        expect(p.events[1].calendarId).toBeUndefined();
        expect(p.hiddenCalendars).toEqual(['prod']);
    });

    it('without calendars a row\'s calendarId column is dropped, so payloads stay as they were', () => {
        const row = { id: 'a', title: 'A', start: '2026-06-17T09:00:00', end: '2026-06-17T10:00:00', calendarId: 'prod' };
        const p = mapCalendarProps(stubReader({ data: { events: [row], recurringEvents: [{ ...row, id: 's', rrule: { freq: 'daily' } }] } }));
        expect(p.events[0]).not.toHaveProperty('calendarId', 'prod');
        expect(p.events[0].calendarId).toBeUndefined();
        expect(p.recurringEvents[0].calendarId).toBeUndefined();
        const spec = moveResizeSpec('move', p.events[0], { start: '2026-06-18T09:00:00', end: '2026-06-18T10:00:00' }, 'UTC');
        expect(spec.event).not.toHaveProperty('calendarId');
        expect(spec.previous).not.toHaveProperty('calendarId');
    });

    it('visible and editable read true unless explicitly off, also from a database', () => {
        const flags = parseCalendars([
            { id: 'a' },
            { id: 'b', editable: false, visible: false },
            { id: 'c', editable: 0, visible: '0' },
            { id: 'd', editable: 'FALSE', visible: 'false' },
            { id: 'e', editable: 1, visible: null }
        ]).map((c) => [c.id, c.visible, c.editable]);
        expect(flags).toEqual([['a', true, true], ['b', false, false], ['c', false, false], ['d', false, false], ['e', true, true]]);
    });

    it('drops entries without an id, keeps the first of a repeated id, names default to the id', () => {
        const cals = parseCalendars([{ name: 'No id' }, null, { id: 'x', editable: false }, { id: 'x', name: 'Again', editable: true }]);
        expect(cals).toEqual([{ id: 'x', name: 'x', color: '', visible: true, editable: false }]);
        expect(parseCalendars([{ id: 'y', name: '' }, { id: 'z', name: null }]).map((c) => c.name)).toEqual(['y', 'z']);
    });
});
