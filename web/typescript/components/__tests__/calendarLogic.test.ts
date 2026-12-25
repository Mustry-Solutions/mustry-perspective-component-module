import {
    buildMonthGrid, eventDays, groupEventsByDay, layoutWeekSegments, clampWeekLanes,
    weekDays, timeMinutes, isTimed, layoutDayEvents,
    snapMinutes, minuteFromOffset, isoDateTime, eventsToCsv, isOccurrence,
    backgroundBandsForDay, followTickMs, followDisarms, followCursorStale, colArrowTarget, colTabStop, cursorAfterZoneChange,
    toggleHiddenId, filterHiddenCategories,
    visibleRangeMs, monthTabStop, monthArrowTarget, safeEventUrl, busyClass, popoverPlacement, intersectBox, boxesOverlap,
    isoWeek, displayWeekNumber, filterEventsByText, searchHidEvents, parseWorkDays, parseWorkHours, offHoursBands, workWeekDays, CalEvent,
    CalendarDef, calendarAllowsEdit, writableCalendars, canCreateEvents, defaultCalendarId, listedCalendars,
    filterHiddenCalendars, withCalendarColor, liveRowOf
} from '../calendar/calendarLogic';
import { resolveColor } from '../../shared/eventColor';
import { expandEvents } from '../../shared/recurrence';
import * as fs from 'fs';
import * as path from 'path';

const td = new Date(2026, 5, 17); // fixed "today": Wed 2026-06-17 (Jun 1 2026 is a Monday)

describe('buildMonthGrid', () => {
    it('Monday-first June 2026 starts on Jun 1, spans 6 weeks', () => {
        const g = buildMonthGrid(new Date(2026, 5, 10), 1, true, td);
        expect(g.weeks.length).toBe(6);
        expect(g.weeks[0].length).toBe(7);
        expect(g.weeks[0][0].iso).toBe('2026-06-01');
        expect(g.visibleStart).toBe('2026-06-01');
        expect(g.visibleEnd).toBe('2026-07-13'); // 42 days from Jun 1
        expect(g.weeks[5][6].iso).toBe('2026-07-12');
    });

    it('Sunday-first shifts the grid start back to the prior Sunday', () => {
        const g = buildMonthGrid(new Date(2026, 5, 10), 0, true, td);
        expect(g.weeks[0][0].iso).toBe('2026-05-31');
        expect(g.visibleStart).toBe('2026-05-31');
    });

    it('flags inMonth / today / weekend correctly', () => {
        const g = buildMonthGrid(new Date(2026, 5, 10), 1, true, td);
        const all = g.weeks.flat();
        expect(all.find((c) => c.iso === '2026-06-17')!.isToday).toBe(true);
        expect(all.find((c) => c.iso === '2026-06-01')!.inMonth).toBe(true);
        expect(all.find((c) => c.iso === '2026-07-12')!.inMonth).toBe(false);
        expect(all.find((c) => c.iso === '2026-06-06')!.isWeekend).toBe(true); // a Saturday
    });

    it('hides weekends when showWeekends is false (5-day weeks)', () => {
        const g = buildMonthGrid(new Date(2026, 5, 10), 1, false, td);
        expect(g.weeks[0].length).toBe(5);
        expect(g.weeks.flat().every((c) => !c.isWeekend)).toBe(true);
    });
});

describe('eventDays', () => {
    it('single day for a dated event', () => {
        expect(eventDays({ id: '1', title: 'A', start: '2026-06-10' })).toEqual(['2026-06-10']);
    });

    it('uses only the start day for a timed event', () => {
        expect(eventDays({ id: '1', title: 'A', start: '2026-06-10T09:30:00' })).toEqual(['2026-06-10']);
    });

    it('all-day multi-day spans with an exclusive end', () => {
        expect(eventDays({ id: '1', title: 'A', start: '2026-06-10', end: '2026-06-13', allDay: true }))
            .toEqual(['2026-06-10', '2026-06-11', '2026-06-12']);
    });

    it('empty for a missing/invalid start', () => {
        expect(eventDays({ id: '1', title: 'A', start: '' })).toEqual([]);
    });
});

describe('groupEventsByDay', () => {
    const events: CalEvent[] = [
        { id: 'b', title: 'Bravo', start: '2026-06-10T10:00:00' },
        { id: 'a', title: 'Alpha', start: '2026-06-10T08:00:00' },
        { id: 'm', title: 'Multi', start: '2026-06-10', end: '2026-06-12', allDay: true }
    ];

    it('buckets by day and sorts each day by start then title', () => {
        const g = groupEventsByDay(events);
        expect(g['2026-06-10'].map((e) => e.id)).toEqual(['m', 'a', 'b']); // 'm' start is the bare date (earliest)
        expect(g['2026-06-11'].map((e) => e.id)).toEqual(['m']);
        expect(g['2026-06-12']).toBeUndefined(); // exclusive end
    });

    it('skips malformed events', () => {
        const g = groupEventsByDay([{ id: 'x', title: 'X', start: '' }]);
        expect(Object.keys(g)).toHaveLength(0);
    });
});

describe('layoutWeekSegments / clampWeekLanes', () => {
    // Mon 2026-06-22 .. Sun 2026-06-28
    const week = ['2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26', '2026-06-27', '2026-06-28'];

    it('a single-day event is a one-column bar', () => {
        const segs = layoutWeekSegments(week, [{ id: 'a', title: 'a', start: '2026-06-24' }]);
        expect(segs[0]).toMatchObject({ startCol: 2, endCol: 2, lane: 0, continuesLeft: false, continuesRight: false });
    });

    it('a multi-day all-day event spans columns (exclusive end)', () => {
        // 22 -> 25 exclusive = 22,23,24
        const segs = layoutWeekSegments(week, [{ id: 'm', title: 'm', start: '2026-06-22', end: '2026-06-25', allDay: true }]);
        expect(segs[0]).toMatchObject({ startCol: 0, endCol: 2, continuesLeft: false, continuesRight: false });
    });

    it('marks continuesLeft/Right when the event overflows the week', () => {
        const segs = layoutWeekSegments(week, [{ id: 'x', title: 'x', start: '2026-06-20', end: '2026-07-02', allDay: true }]);
        expect(segs[0]).toMatchObject({ startCol: 0, endCol: 6, continuesLeft: true, continuesRight: true });
    });

    it('overlapping spans get separate lanes; longer span on top', () => {
        const segs = layoutWeekSegments(week, [
            { id: 'long', title: 'long', start: '2026-06-23', end: '2026-06-26', allDay: true }, // 23,24,25
            { id: 'short', title: 'short', start: '2026-06-24', allDay: true }                    // 24
        ]);
        expect(segs.find((s) => s.event.id === 'long')!.lane).toBe(0);
        expect(segs.find((s) => s.event.id === 'short')!.lane).toBe(1);
    });

    it('reuses a lane when spans do not overlap in columns', () => {
        const segs = layoutWeekSegments(week, [
            { id: 'a', title: 'a', start: '2026-06-22', end: '2026-06-24', allDay: true }, // 22,23
            { id: 'b', title: 'b', start: '2026-06-25', end: '2026-06-27', allDay: true }  // 25,26
        ]);
        expect(segs.every((s) => s.lane === 0)).toBe(true);
    });

    it('clampWeekLanes reserves the last lane for "+N more" and counts per day', () => {
        const segs = layoutWeekSegments(week, [
            { id: 'a', title: 'a', start: '2026-06-24', allDay: true },
            { id: 'b', title: 'b', start: '2026-06-24', allDay: true },
            { id: 'c', title: 'c', start: '2026-06-24', allDay: true }
        ]);
        const { visible, more } = clampWeekLanes(segs, 7, 2);   // cap 2 -> 1 visible lane + a more row
        expect(visible).toHaveLength(1);
        expect(more[2]).toBe(2);   // Wed (col 2) hides 2
    });

    it('clampWeekLanes shows all when within capacity', () => {
        const segs = layoutWeekSegments(week, [{ id: 'a', title: 'a', start: '2026-06-24' }]);
        const { visible, more } = clampWeekLanes(segs, 3, 3);
        expect(visible).toHaveLength(1);
        expect(more.every((n) => n === 0)).toBe(true);
    });
});

describe('weekDays', () => {
    it('Monday-first week of Wed 2026-06-24 is Mon 22 .. Sun 28', () => {
        const cols = weekDays(new Date(2026, 5, 24), 1, true, td);
        expect(cols.map((c) => c.iso)).toEqual([
            '2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26', '2026-06-27', '2026-06-28'
        ]);
    });

    it('hides weekends -> Mon..Fri', () => {
        const cols = weekDays(new Date(2026, 5, 24), 1, false, td);
        expect(cols.map((c) => c.iso)).toEqual([
            '2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26'
        ]);
    });
});

describe('timeMinutes / isTimed', () => {
    it('parses the time part', () => {
        expect(timeMinutes('2026-06-10T09:30:00')).toBe(570);
        expect(timeMinutes('2026-06-10')).toBeNull();
    });
    it('classifies timed vs all-day', () => {
        expect(isTimed({ id: '1', title: 'A', start: '2026-06-10T09:00:00' })).toBe(true);
        expect(isTimed({ id: '1', title: 'A', start: '2026-06-10' })).toBe(false);
        expect(isTimed({ id: '1', title: 'A', start: '2026-06-10T09:00:00', allDay: true })).toBe(false);
    });
});

describe('layoutDayEvents (overlap packing)', () => {
    const day = '2026-06-24';
    const ev = (id: string, s: string, e?: string): CalEvent => ({ id, title: id, start: `${day}T${s}`, end: e ? `${day}T${e}` : undefined });
    const lay = (evs: CalEvent[]) => layoutDayEvents(evs, day, 0, 1440, 30);

    it('non-overlapping events each get a single lane', () => {
        const r = lay([ev('a', '09:00', '10:00'), ev('b', '11:00', '12:00')]);
        expect(r.map((x) => [x.event.id, x.lane, x.lanes])).toEqual([['a', 0, 1], ['b', 0, 1]]);
    });

    it('two overlapping events split into two lanes', () => {
        const r = lay([ev('a', '09:00', '10:30'), ev('b', '10:00', '11:00')]);
        expect(r.find((x) => x.event.id === 'a')).toMatchObject({ lane: 0, lanes: 2 });
        expect(r.find((x) => x.event.id === 'b')).toMatchObject({ lane: 1, lanes: 2 });
    });

    it('transitive overlap forms one cluster; a freed lane is reused', () => {
        // c[0-30] & a[0-60] overlap; b[30-90] overlaps a -> all one cluster, 2 lanes
        const r = lay([ev('a', '00:00', '01:00'), ev('b', '00:30', '01:30'), ev('c', '00:00', '00:30')]);
        expect(r.every((x) => x.lanes === 2)).toBe(true);
        const b = r.find((x) => x.event.id === 'b')!;
        const c = r.find((x) => x.event.id === 'c')!;
        expect(b.lane).toBe(c.lane); // b reuses c's lane after c ends
    });

    it('uses the default duration when an event has no end', () => {
        const r = layoutDayEvents([ev('a', '09:00')], day, 0, 1440, 45);
        expect(r[0]).toMatchObject({ startMin: 540, endMin: 585 });
    });

    it('clamps to the window and drops events outside it', () => {
        const r = layoutDayEvents([ev('a', '06:00', '10:00'), ev('z', '23:00', '23:30')], day, 8 * 60, 18 * 60, 30);
        expect(r.map((x) => x.event.id)).toEqual(['a']); // 'z' is outside 08:00-18:00
        expect(r[0].startMin).toBe(8 * 60); // clamped from 06:00 to the window start
    });

    it('ignores all-day events', () => {
        const r = lay([{ id: 'all', title: 'all', start: day, allDay: true }, ev('a', '09:00', '10:00')]);
        expect(r.map((x) => x.event.id)).toEqual(['a']);
    });

    describe('timed multi-day segments', () => {
        // overnight: 2026-06-24 22:00 -> 2026-06-25 06:00
        const overnight: CalEvent = { id: 'on', title: 'on', start: '2026-06-24T22:00', end: '2026-06-25T06:00' };

        it('start day: from start to the window end, marked continuesDown', () => {
            const r = layoutDayEvents([overnight], '2026-06-24', 0, 1440, 30);
            expect(r[0]).toMatchObject({ startMin: 22 * 60, endMin: 1440, continuesDown: true });
            expect(r[0].continuesUp).toBeFalsy();
        });

        it('end day: from the window start to the end time, marked continuesUp', () => {
            const r = layoutDayEvents([overnight], '2026-06-25', 0, 1440, 30);
            expect(r[0]).toMatchObject({ startMin: 0, endMin: 6 * 60, continuesUp: true });
            expect(r[0].continuesDown).toBeFalsy();
        });

        it('middle day: spans the whole window, continues both ways', () => {
            const threeDay: CalEvent = { id: '3', title: '3', start: '2026-06-24T10:00', end: '2026-06-26T11:00' };
            const r = layoutDayEvents([threeDay], '2026-06-25', 0, 1440, 30);
            expect(r[0]).toMatchObject({ startMin: 0, endMin: 1440, continuesUp: true, continuesDown: true });
        });

        it('does not render on days outside the span', () => {
            expect(layoutDayEvents([overnight], '2026-06-26', 0, 1440, 30)).toHaveLength(0);
            expect(layoutDayEvents([overnight], '2026-06-23', 0, 1440, 30)).toHaveLength(0);
        });

        it('skips the end day when the event ends exactly at midnight', () => {
            const tilMidnight: CalEvent = { id: 'm', title: 'm', start: '2026-06-24T20:00', end: '2026-06-25T00:00' };
            expect(layoutDayEvents([tilMidnight], '2026-06-25', 0, 1440, 30)).toHaveLength(0);
            expect(layoutDayEvents([tilMidnight], '2026-06-24', 0, 1440, 30)[0]).toMatchObject({ endMin: 1440, continuesDown: true });
        });
    });
});

describe('editing gesture math', () => {
    it('snapMinutes rounds to the nearest step', () => {
        expect(snapMinutes(7, 15)).toBe(0);
        expect(snapMinutes(8, 15)).toBe(15);
        expect(snapMinutes(547, 15)).toBe(540);
        expect(snapMinutes(548, 15)).toBe(555);
    });

    it('minuteFromOffset maps pixels to snapped, clamped minutes', () => {
        // 42px/hour, window 0..1440, snap 15
        expect(minuteFromOffset(0, 42, 0, 1440, 15)).toBe(0);
        expect(minuteFromOffset(42, 42, 0, 1440, 15)).toBe(60);     // one hour down
        expect(minuteFromOffset(63, 42, 0, 1440, 15)).toBe(90);     // 1.5h
        expect(minuteFromOffset(-100, 42, 0, 1440, 15)).toBe(0);    // clamped to window start
        expect(minuteFromOffset(99999, 42, 0, 1440, 15)).toBe(1440); // clamped to window end
    });

    it('minuteFromOffset respects a non-zero window start', () => {
        // window 8:00..18:00; offset 0 is the top = 480 min
        expect(minuteFromOffset(0, 42, 480, 1080, 15)).toBe(480);
        expect(minuteFromOffset(42, 42, 480, 1080, 15)).toBe(540);
    });

    it('isoDateTime builds a zero-padded ISO datetime', () => {
        expect(isoDateTime('2026-06-24', 540)).toBe('2026-06-24T09:00:00');
        expect(isoDateTime('2026-06-24', 9 * 60 + 5)).toBe('2026-06-24T09:05:00');
        expect(isoDateTime('2026-06-24', 0)).toBe('2026-06-24T00:00:00');
    });
});

describe('backgroundBandsForDay', () => {
    it('returns timed background events as clamped bands, excludes normal events', () => {
        const events: CalEvent[] = [
            { id: 'dt', title: 'Downtime', start: '2026-06-24T02:00:00', end: '2026-06-24T04:00:00', color: '#fee', display: 'background' },
            { id: 'n', title: 'Normal', start: '2026-06-24T09:00:00' }
        ];
        const bands = backgroundBandsForDay(events, '2026-06-24', 0, 1440);
        expect(bands).toEqual([{ id: 'dt', startMin: 120, endMin: 240, color: '#fee' }]);
    });

    it('draws a multi-day background event on every day it covers (#146)', () => {
        const events: CalEvent[] = [
            { id: 'mw', title: 'Maintenance', start: '2026-09-21T20:00:00', end: '2026-09-23T06:00:00', display: 'background' }
        ];
        const band = (day: string) => backgroundBandsForDay(events, day, 0, 1440).map((b) => [b.startMin, b.endMin]);
        expect(band('2026-09-20')).toEqual([]);
        expect(band('2026-09-21')).toEqual([[1200, 1440]]);   // 20:00-24:00
        expect(band('2026-09-22')).toEqual([[0, 1440]]);      // the whole day
        expect(band('2026-09-23')).toEqual([[0, 360]]);       // 00:00-06:00
        expect(band('2026-09-24')).toEqual([]);
    });

    it('clamps each day of a multi-day background event to the visible window', () => {
        const events: CalEvent[] = [
            { id: 'mw', title: 'Maintenance', start: '2026-09-21T20:00:00', end: '2026-09-23T06:00:00', display: 'background' }
        ];
        // window 06:00-18:00: the first day starts after it, the last day ends at its top
        expect(backgroundBandsForDay(events, '2026-09-21', 360, 1080)).toEqual([]);
        expect(backgroundBandsForDay(events, '2026-09-22', 360, 1080).map((b) => [b.startMin, b.endMin])).toEqual([[360, 1080]]);
        expect(backgroundBandsForDay(events, '2026-09-23', 360, 1080)).toEqual([]);
    });

    it('keeps the single-day fallbacks: no end runs to the window end, a bad end gets an hour', () => {
        const events: CalEvent[] = [
            { id: 'open', title: 'Open', start: '2026-06-24T02:00:00', display: 'background' },
            { id: 'bad', title: 'Bad', start: '2026-06-24T10:00:00', end: '2026-06-24T09:00:00', display: 'background' }
        ];
        expect(backgroundBandsForDay(events, '2026-06-24', 0, 1080).map((b) => [b.id, b.startMin, b.endMin]))
            .toEqual([['open', 120, 1080], ['bad', 600, 660]]);
    });

    it('excludes background events from the packed layout', () => {
        const events: CalEvent[] = [
            { id: 'dt', title: 'Downtime', start: '2026-06-24T02:00:00', end: '2026-06-24T04:00:00', display: 'background' }
        ];
        expect(layoutDayEvents(events, '2026-06-24', 0, 1440, 30)).toEqual([]);
    });
});

describe('expandEvents (recurrence)', () => {
    const win = (a: string, b: string) => [new Date(a + 'T00:00:00'), new Date(b + 'T00:00:00')] as [Date, Date];

    it('passes through non-recurring events unchanged', () => {
        const e: CalEvent = { id: '1', title: 'One', start: '2026-06-10T09:00:00' };
        const [s, en] = win('2026-06-01', '2026-07-01');
        expect(expandEvents([e], s, en)).toEqual([e]);
    });

    it('daily with interval + count preserves the time of day', () => {
        const e: CalEvent = { id: 'd', title: 'Daily', start: '2026-06-01T09:00:00', end: '2026-06-01T09:30:00', rrule: { freq: 'daily', interval: 2, count: 3 } };
        const [s, en] = win('2026-06-01', '2026-07-01');
        const occ = expandEvents([e], s, en);
        expect(occ.map((o) => o.start)).toEqual(['2026-06-01T09:00:00', '2026-06-03T09:00:00', '2026-06-05T09:00:00']);
        expect(occ.map((o) => o.end)).toEqual(['2026-06-01T09:30:00', '2026-06-03T09:30:00', '2026-06-05T09:30:00']);
        expect(occ.every((o) => o.rrule === undefined)).toBe(true);
        expect(new Set(occ.map((o) => o.id)).size).toBe(3); // unique per occurrence
    });

    it('weekly byweekday emits each listed weekday', () => {
        // base Mon 2026-06-01; Mondays(1) and Wednesdays(3)
        const e: CalEvent = { id: 'w', title: 'WK', start: '2026-06-01', allDay: true, rrule: { freq: 'weekly', byweekday: [1, 3], until: '2026-06-14' } };
        const [s, en] = win('2026-06-01', '2026-07-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual([
            '2026-06-01', '2026-06-03', '2026-06-08', '2026-06-10'
        ]); // Mon/Wed of weeks 1 & 2, stopped by until 06-14
    });

    it('weekly byweekday with interval > 1 buckets weeks Monday-first (RFC 5545 WKST default)', () => {
        // #141: a biweekly Sat+Sun on-call series from Sat 2026-09-05 must keep each
        // weekend together (Sunday-first buckets split it into Sat 5, Sun 13, Sat 19, ...).
        const e: CalEvent = { id: 'oc', title: 'On call', start: '2026-09-05', allDay: true, rrule: { freq: 'weekly', interval: 2, byweekday: [6, 0], count: 4 } };
        const [s, en] = win('2026-09-01', '2026-11-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual([
            '2026-09-05', '2026-09-06', '2026-09-19', '2026-09-20'
        ]);
    });

    it('wkst picks the week start: 0 = Sunday-first buckets', () => {
        const e: CalEvent = { id: 'oc', title: 'On call', start: '2026-09-05', allDay: true, rrule: { freq: 'weekly', interval: 2, byweekday: [0, 6], wkst: 0, count: 4 } };
        const [s, en] = win('2026-09-01', '2026-11-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual([
            '2026-09-05', '2026-09-13', '2026-09-19', '2026-09-27'
        ]);
    });

    it('count takes occurrences in date order within a week that spans Sunday', () => {
        // base Mon 2026-06-01, biweekly Mon+Sun: the Sunday is the LAST day of the Monday-first week
        const e: CalEvent = { id: 'w', title: 'W', start: '2026-06-01', allDay: true, rrule: { freq: 'weekly', interval: 2, byweekday: [0, 1], count: 3 } };
        const [s, en] = win('2026-05-01', '2026-08-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-06-01', '2026-06-07', '2026-06-15']);
    });

    it('an unbounded biweekly weekend series keeps Sat+Sun together far in the future', () => {
        const e: CalEvent = { id: 'oc', title: 'On call', start: '2026-09-05', allDay: true, rrule: { freq: 'weekly', interval: 2, byweekday: [6, 0] } };
        const [s, en] = win('2031-03-01', '2031-04-01');
        const days = expandEvents([e], s, en).map((o) => new Date(o.start + 'T00:00:00'));
        expect(days.length).toBeGreaterThan(0);
        for (const d of days) {
            const partner = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getDay() === 6 ? 1 : -1));
            const inWin = partner >= s && partner < en;
            expect(!inWin || days.some((x) => x.getTime() === partner.getTime())).toBe(true);
        }
    });

    it('monthly keeps the day-of-month and respects until', () => {
        const e: CalEvent = { id: 'm', title: 'M', start: '2026-01-15', allDay: true, rrule: { freq: 'monthly', until: '2026-04-30' } };
        const [s, en] = win('2026-01-01', '2027-01-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual([
            '2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15'
        ]);
    });

    it('only emits occurrences inside the window', () => {
        const e: CalEvent = { id: 'd', title: 'D', start: '2026-06-01', allDay: true, rrule: { freq: 'daily' } };
        const [s, en] = win('2026-06-10', '2026-06-13');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-06-10', '2026-06-11', '2026-06-12']);
    });

    it('yearly keeps the month/day and respects interval', () => {
        const e: CalEvent = { id: 'y', title: 'Y', start: '2026-03-04', allDay: true, rrule: { freq: 'yearly', count: 3 } };
        const [s, en] = win('2026-01-01', '2031-01-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-03-04', '2027-03-04', '2028-03-04']);
    });

    it('yearly on Feb 29 skips common years', () => {
        const e: CalEvent = { id: 'leap', title: 'Leap', start: '2024-02-29', allDay: true, rrule: { freq: 'yearly', count: 2 } };
        const [s, en] = win('2024-01-01', '2033-01-01');
        // next Feb-29 after 2024 is 2028 (2025-2027 are skipped)
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2024-02-29', '2028-02-29']);
    });

    it('an unbounded daily series still renders far past the MAX_OCC horizon', () => {
        // ~9 years out — well over MAX_OCC (1000) days from the base; the old from-base
        // generator would cap out before reaching the window and the event would vanish.
        const e: CalEvent = { id: 'd', title: 'D', start: '2026-01-01', allDay: true, rrule: { freq: 'daily' } };
        const [s, en] = win('2035-06-01', '2035-06-04');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2035-06-01', '2035-06-02', '2035-06-03']);
    });

    it('an unbounded weekly series stays on its weekday far in the future', () => {
        const e: CalEvent = { id: 'w', title: 'W', start: '2026-01-05', allDay: true, rrule: { freq: 'weekly' } }; // Mon
        const [s, en] = win('2033-01-01', '2033-02-01');
        const days = expandEvents([e], s, en).map((o) => o.start);
        expect(days.length).toBeGreaterThan(0);
        days.forEach((ds) => expect(new Date(ds + 'T00:00:00').getDay()).toBe(1)); // all Mondays
    });

    it('an unbounded monthly series renders far in the future on the same day-of-month', () => {
        const e: CalEvent = { id: 'm', title: 'M', start: '2026-01-15', allDay: true, rrule: { freq: 'monthly' } };
        const [s, en] = win('2040-03-01', '2040-04-01');
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2040-03-15']);
    });

    it('exdate removes the listed occurrences (and does not extend a count series)', () => {
        const e: CalEvent = {
            id: 'd', title: 'D', start: '2026-06-01', allDay: true,
            rrule: { freq: 'daily', count: 4, exdate: ['2026-06-02', '2026-06-03'] }
        };
        const [s, en] = win('2026-06-01', '2026-06-30');
        // count=4 generates Jun 1..4; exdate removes 2 and 3 -> only 1 and 4 remain
        expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-06-01', '2026-06-04']);
    });

    // #142: an occurrence that starts before the window but ends inside it overlaps
    // the window and must be kept, like a non-recurring event of the same shape.
    describe('occurrences that start before the window (#142)', () => {
        const [s, en] = win('2026-09-21', '2026-09-28'); // week of Mon 09-21

        it('keeps the Monday 00:00-06:00 part of a daily 22:00-06:00 night shift', () => {
            const e: CalEvent = { id: 'n', title: 'Night', start: '2026-09-01T22:00:00', end: '2026-09-02T06:00:00', rrule: { freq: 'daily' } };
            const occ = expandEvents([e], s, en);
            expect(occ[0]).toMatchObject({ start: '2026-09-20T22:00:00', end: '2026-09-21T06:00:00' });
            expect(occ).toHaveLength(8); // Sun 20 through Sun 27
        });

        it('keeps a count-bounded night shift that started the day before the window', () => {
            const e: CalEvent = { id: 'n', title: 'Night', start: '2026-09-18T22:00:00', end: '2026-09-19T06:00:00', rrule: { freq: 'daily', count: 3 } };
            expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-09-20T22:00:00']);
        });

        it('shows a weekly Sat 08:00 to Mon 08:00 event on Monday', () => {
            const e: CalEvent = { id: 'w', title: 'Weekend', start: '2026-09-05T08:00:00', end: '2026-09-07T08:00:00', rrule: { freq: 'weekly' } };
            expect(expandEvents([e], s, en).map((o) => [o.start, o.end])).toEqual([
                ['2026-09-19T08:00:00', '2026-09-21T08:00:00'],
                ['2026-09-26T08:00:00', '2026-09-28T08:00:00']
            ]);
        });

        it('same for a weekly byweekday series', () => {
            const e: CalEvent = { id: 'w', title: 'Weekend', start: '2026-09-05T08:00:00', end: '2026-09-07T08:00:00', rrule: { freq: 'weekly', byweekday: [6] } };
            expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-09-19T08:00:00', '2026-09-26T08:00:00']);
        });

        it('keeps an occurrence that spans the whole window', () => {
            const e: CalEvent = { id: 'm', title: 'Shutdown', start: '2026-09-15', end: '2026-10-05', allDay: true, rrule: { freq: 'monthly' } };
            expect(expandEvents([e], s, en).map((o) => o.start)).toEqual(['2026-09-15']);
        });

        it('drops an occurrence that ends exactly at the window start', () => {
            const timed: CalEvent = { id: 't', title: 'Late', start: '2026-09-01T22:00:00', end: '2026-09-02T00:00:00', rrule: { freq: 'daily' } };
            expect(expandEvents([timed], s, en)[0].start).toBe('2026-09-21T22:00:00');
            // all-day end is exclusive: a Sat+Sun block ending "Mon" does not reach Monday
            const allDay: CalEvent = { id: 'a', title: 'Weekend', start: '2026-09-05', end: '2026-09-07', allDay: true, rrule: { freq: 'weekly' } };
            expect(expandEvents([allDay], s, en).map((o) => o.start)).toEqual(['2026-09-26']);
        });

        it('respects exdate on the overlapping occurrence', () => {
            const e: CalEvent = { id: 'n', title: 'Night', start: '2026-09-01T22:00:00', end: '2026-09-02T06:00:00', rrule: { freq: 'daily', exdate: ['2026-09-20'] } };
            expect(expandEvents([e], s, en)[0].start).toBe('2026-09-21T22:00:00');
        });
    });
});

describe('eventsToCsv', () => {
    it('emits a header and one row per event', () => {
        const csv = eventsToCsv([
            { id: '1', title: 'Standup', start: '2026-06-24T09:00', end: '2026-06-24T09:30', category: 'meeting' },
            { id: '2', title: 'Lunch', start: '2026-06-24T12:00', allDay: false, status: 'done' }
        ]);
        const lines = csv.split('\r\n');
        expect(lines[0]).toBe('id,title,start,end,allDay,category,status,color,description,rrule,calendarId,location,url,busy');
        expect(lines[1]).toBe('1,Standup,2026-06-24T09:00,2026-06-24T09:30,false,meeting,,,,,,,,true');
        expect(lines[2]).toBe('2,Lunch,2026-06-24T12:00,,false,,done,,,,,,,true');
        expect(lines).toHaveLength(3);
    });

    it('quotes and escapes cells with commas, quotes, or newlines', () => {
        const csv = eventsToCsv([
            { id: '1', title: 'A, B', start: 's', description: 'has "quotes"\nand newline' }
        ]);
        const row = csv.split('\r\n')[1];
        expect(row).toContain('"A, B"');
        expect(row).toContain('"has ""quotes""\nand newline"');
    });

    it('serialises rrule as JSON and handles an empty list', () => {
        expect(eventsToCsv([]).split('\r\n')).toHaveLength(1);   // header only
        const csv = eventsToCsv([{ id: '1', title: 'R', start: 's', rrule: { freq: 'daily', count: 3 } }]);
        expect(csv.split('\r\n')[1]).toContain('"{""freq"":""daily"",""count"":3}"');
    });

    it('guards formula-looking cells against CSV injection', () => {
        const csv = eventsToCsv([{ id: '=HYPERLINK("http://x")', title: '@cmd', start: 's', description: '-run' }]);
        const row = csv.split('\r\n')[1];
        expect(row).toContain('"\'=HYPERLINK(""http://x"")"');
        expect(row).toContain("'@cmd");
        expect(row).toContain("'-run");
    });

    it('appends recurring series definitions as-is (not expanded occurrences)', () => {
        const csv = eventsToCsv(
            [{ id: '1', title: 'Standup', start: '2026-06-24T09:00' }],
            [{ id: 'r1', title: 'Handover', start: '2026-06-01T06:00:00', rrule: { freq: 'daily' } }]
        );
        const lines = csv.split('\r\n');
        expect(lines).toHaveLength(3);   // header + windowed event + series definition
        expect(lines[2]).toBe('r1,Handover,2026-06-01T06:00:00,,false,,,,,"{""freq"":""daily""}",,,,true');
    });

    it('exports the calendar, location, link and busy at the end of the row (#368)', () => {
        const csv = eventsToCsv([
            { id: '1', title: 'Audit', start: '2026-06-24', calendarId: 'line-1', location: 'Room 2', url: 'https://example.com/join', busy: false },
            { id: '2', title: 'Run', start: '2026-06-24', busy: true }
        ], [{ id: 'r1', title: 'Handover', start: '2026-06-01', calendarId: 'line-2', rrule: { freq: 'daily' } }]);
        const lines = csv.split('\r\n');
        expect(lines[1]).toBe('1,Audit,2026-06-24,,false,,,,,,line-1,Room 2,https://example.com/join,false');
        expect(lines[2]).toBe('2,Run,2026-06-24,,false,,,,,,,,,true');
        expect(lines[3]).toBe('r1,Handover,2026-06-01,,false,,,,,"{""freq"":""daily""}",line-2,,,true');
    });

    it('exports a background band as free, like the .ics (#368)', () => {
        const csv = eventsToCsv([{ id: '1', title: 'Shift', start: '2026-06-24T06:00', display: 'background' }]);
        expect(csv.split('\r\n')[1]).toMatch(/,false$/);
    });

    it('quotes and formula-guards the calendar, location and link (#368)', () => {
        const csv = eventsToCsv([{ id: '1', title: 'A', start: 's', calendarId: '@cal', location: '=1+1, "Hall"', url: '-x' }]);
        expect(csv.split('\r\n')[1]).toBe(`1,A,s,,false,,,,,,'@cal,"'=1+1, ""Hall""",'-x,true`);
    });

    it('dedupes by id when a series is bound via both sources', () => {
        const series: CalEvent = { id: 'r1', title: 'R', start: '2026-06-01', rrule: { freq: 'weekly' } };
        const csv = eventsToCsv([series, { id: '1', title: 'A', start: '2026-06-02' }], [series]);
        expect(csv.split('\r\n')).toHaveLength(3);   // header + two unique rows
    });
});

describe('isOccurrence', () => {
    it('detects an expanded occurrence by its series tag, not its id', () => {
        expect(isOccurrence({ id: 'r1::2026-06-24', title: 'R', start: '2026-06-24T06:00:00', __seriesId: 'r1', __occDate: '2026-06-24' })).toBe(true);
        expect(isOccurrence({ id: 'r1', title: 'R', start: '2026-06-24T06:00:00' })).toBe(false);
        expect(isOccurrence({ id: '', title: 'R', start: '2026-06-24' })).toBe(false);
    });

    it('a plain event whose id contains "::" is not an occurrence (#143)', () => {
        expect(isOccurrence({ id: 'WO::1234', title: 'Work order', start: '2026-06-24T06:00:00' })).toBe(false);
    });

    it('tags occurrences of a series whose own id contains "::" with the full series id (#143)', () => {
        const out = expandEvents<CalEvent>([
            { id: 'line::A', title: 'R', start: '2026-06-22T06:00:00', rrule: { freq: 'daily' } }
        ], new Date(2026, 5, 22), new Date(2026, 5, 23));
        expect(out).toHaveLength(1);
        expect(out[0]).toMatchObject({ id: 'line::A::2026-06-22', __seriesId: 'line::A', __occDate: '2026-06-22' });
        expect(isOccurrence(out[0])).toBe(true);
    });

    it('flags exactly the events expandEvents produced from a series', () => {
        const out = expandEvents<CalEvent>([
            { id: 'r1', title: 'R', start: '2026-06-22T06:00:00', rrule: { freq: 'daily' } },
            { id: 'p1', title: 'P', start: '2026-06-22T10:00:00' }
        ], new Date(2026, 5, 22), new Date(2026, 5, 24));
        expect(out.filter(isOccurrence).map((e) => e.id)).toEqual(['r1::2026-06-22', 'r1::2026-06-23']);
        expect(isOccurrence(out.find((e) => e.id === 'p1')!)).toBe(false);
    });
});

describe('follow-now (live) mode', () => {
    it('followTickMs: refreshSeconds when > 0, 60s fallback, 1s floor', () => {
        expect(followTickMs(30)).toBe(30000);
        expect(followTickMs(1)).toBe(1000);
        expect(followTickMs(0)).toBe(60000);       // unset -> one minute
        expect(followTickMs(-5)).toBe(60000);
        expect(followTickMs(0.2)).toBe(1000);      // clamped to the 1s minimum
    });

    it('followDisarms: paging and mini-nav picks disarm; Today / view / legend / edits do not', () => {
        expect(followDisarms('page')).toBe(true);
        expect(followDisarms('miniPick')).toBe(true);
        expect(followDisarms('today')).toBe(false);
        expect(followDisarms('view')).toBe(false);
        expect(followDisarms('legend')).toBe(false);
        expect(followDisarms('edit')).toBe(false);
    });

    it('followCursorStale: only a day change re-anchors (the no-op guard)', () => {
        expect(followCursorStale(new Date(2026, 5, 17), new Date(2026, 5, 17))).toBe(false);
        expect(followCursorStale(new Date(2026, 5, 17), new Date(2026, 5, 18))).toBe(true);   // rolled past midnight
        expect(followCursorStale(new Date(2026, 5, 17), new Date(2026, 6, 17))).toBe(true);   // different month
        // Time-of-day on the cursor is irrelevant — only the day matters.
        expect(followCursorStale(new Date(2026, 5, 17, 14, 30), new Date(2026, 5, 17))).toBe(false);
    });
});

describe('legend category filter (state.hiddenCategories, two-way)', () => {
    const evs: CalEvent[] = [
        { id: '1', title: 'Ops', start: '2026-06-01T09:00:00', category: 'ops' },
        { id: '2', title: 'Maint', start: '2026-06-01T10:00:00', category: 'maint' },
        { id: '3', title: 'Plain', start: '2026-06-01T11:00:00' }   // no category: never filtered
    ];

    it('a pre-set hidden array filters from the first render', () => {
        expect(filterHiddenCategories(evs, ['maint']).map((e) => e.id)).toEqual(['1', '3']);
        expect(filterHiddenCategories(evs, ['ops', 'maint']).map((e) => e.id)).toEqual(['3']);
        expect(filterHiddenCategories(evs, [])).toBe(evs);   // nothing hidden -> untouched
    });

    it('the legend toggle round-trips through the prop array', () => {
        const once = toggleHiddenId([], 'ops');
        expect(once).toEqual(['ops']);
        expect(filterHiddenCategories(evs, once).map((e) => e.id)).toEqual(['2', '3']);
        // Toggling the same id again writes the category back visible.
        const twice = toggleHiddenId(once, 'ops');
        expect(twice).toEqual([]);
        expect(filterHiddenCategories(evs, twice).map((e) => e.id)).toEqual(['1', '2', '3']);
        // Other hidden ids survive a toggle (the array is the source of truth).
        expect(toggleHiddenId(['maint'], 'ops')).toEqual(['maint', 'ops']);
        expect(toggleHiddenId(['maint', 'ops'], 'maint')).toEqual(['ops']);
    });

    it('toggle does not mutate the input array (a fresh write every time)', () => {
        const hidden = ['ops'];
        toggleHiddenId(hidden, 'maint');
        toggleHiddenId(hidden, 'ops');
        expect(hidden).toEqual(['ops']);
    });
});

describe('visibleRangeMs (epoch-ms window outputs)', () => {
    it('resolves each ISO date to its zone-local midnight UTC instant (half-open)', () => {
        const r = visibleRangeMs('2026-06-01', '2026-07-13', 'UTC');
        expect(r.startMs).toBe(Date.UTC(2026, 5, 1));
        expect(r.endMs).toBe(Date.UTC(2026, 6, 13));
        expect(r.endMs - r.startMs).toBe(42 * 86400000);   // a 6-week month grid
        // Zone-aware: midnight in Chicago is 05:00Z during CDT.
        expect(visibleRangeMs('2026-06-01', '2026-06-02', 'America/Chicago').startMs)
            .toBe(Date.UTC(2026, 5, 1, 5));
    });

    it('is DST-correct: spring-forward day is 23h, fall-back day is 25h (America/Chicago)', () => {
        // DST starts 2026-03-08: midnight is still CST (-6), the next midnight is CDT (-5).
        const spring = visibleRangeMs('2026-03-08', '2026-03-09', 'America/Chicago');
        expect(spring.startMs).toBe(Date.UTC(2026, 2, 8, 6));
        expect(spring.endMs).toBe(Date.UTC(2026, 2, 9, 5));
        expect(spring.endMs - spring.startMs).toBe(23 * 3600000);
        // DST ends 2026-11-01: midnight is CDT (-5), the next midnight CST (-6).
        const fall = visibleRangeMs('2026-11-01', '2026-11-02', 'America/Chicago');
        expect(fall.startMs).toBe(Date.UTC(2026, 10, 1, 5));
        expect(fall.endMs).toBe(Date.UTC(2026, 10, 2, 6));
        expect(fall.endMs - fall.startMs).toBe(25 * 3600000);
    });

    it('unparseable input maps to 0 (defensive; the component only feeds it fmtDate output)', () => {
        expect(visibleRangeMs('', 'nope', 'UTC')).toEqual({ startMs: 0, endMs: 0 });
    });
});

describe('followScrollStale (armed + scrollToNow keeps the indicator in view)', () => {
    const { followScrollStale } = require('../calendar/calendarLogic');

    it('fresh while the indicator is inside the visible band', () => {
        expect(followScrollStale(0, 600, 300)).toBe(false);
    });

    it('stale when it drifts below or above the band (24px margins)', () => {
        expect(followScrollStale(0, 600, 590)).toBe(true);   // near the bottom edge
        expect(followScrollStale(400, 600, 410)).toBe(true); // near the top edge
        expect(followScrollStale(400, 600, 300)).toBe(true); // scrolled past it
    });
});

describe('month keyboard tab stop', () => {
    const june = buildMonthGrid(new Date(2026, 5, 10), 1, true, td);   // today (Jun 17) is in the month

    it('defaults to today when today is in the visible month', () => {
        expect(monthTabStop(june, '')).toBe('2026-06-17');
    });

    it('falls back to the 1st, ignoring a today shown only as an out-of-month cell', () => {
        // July's grid starts Jun 29; today Jun 30 is on screen, but not in the month.
        const july = buildMonthGrid(new Date(2026, 6, 10), 1, true, new Date(2026, 5, 30));
        expect(july.weeks[0][1].isToday).toBe(true);
        expect(monthTabStop(july, '')).toBe('2026-07-01');
    });

    it('keeps the last-focused day while it is on screen, and forgets it after paging away', () => {
        expect(monthTabStop(june, '2026-06-03')).toBe('2026-06-03');
        expect(monthTabStop(june, '2026-01-15')).toBe('2026-06-17');
    });
});

describe('monthArrowTarget', () => {
    const june = buildMonthGrid(new Date(2026, 5, 10), 1, true, td);
    const lastCell = june.weeks[june.weeks.length - 1][6].iso;

    it('moves one day sideways and one week vertically', () => {
        expect(monthArrowTarget(june, '2026-06-17', 'ArrowRight')).toBe('2026-06-18');
        expect(monthArrowTarget(june, '2026-06-17', 'ArrowLeft')).toBe('2026-06-16');
        expect(monthArrowTarget(june, '2026-06-17', 'ArrowDown')).toBe('2026-06-24');
        expect(monthArrowTarget(june, '2026-06-17', 'ArrowUp')).toBe('2026-06-10');
    });

    it('wraps sideways between week rows', () => {
        expect(monthArrowTarget(june, '2026-06-07', 'ArrowRight')).toBe('2026-06-08');
        expect(monthArrowTarget(june, '2026-06-08', 'ArrowLeft')).toBe('2026-06-07');
    });

    it('stays put at the edges of the grid', () => {
        expect(monthArrowTarget(june, '2026-06-01', 'ArrowLeft')).toBe('2026-06-01');
        expect(monthArrowTarget(june, '2026-06-03', 'ArrowUp')).toBe('2026-06-03');
        expect(monthArrowTarget(june, lastCell, 'ArrowRight')).toBe(lastCell);
        expect(monthArrowTarget(june, lastCell, 'ArrowDown')).toBe(lastCell);
    });

    it('moves a week vertically with weekends hidden (five columns)', () => {
        const noWeekends = buildMonthGrid(new Date(2026, 5, 10), 1, false, td);
        expect(monthArrowTarget(noWeekends, '2026-06-17', 'ArrowDown')).toBe('2026-06-24');
    });

    it('ignores every other key, including the ones that activate the button', () => {
        expect(monthArrowTarget(june, '2026-06-17', 'Enter')).toBeNull();
        expect(monthArrowTarget(june, '2026-06-17', ' ')).toBeNull();
        expect(monthArrowTarget(june, '2026-06-17', 'Tab')).toBeNull();
    });
});

describe('cursorAfterZoneChange (a bound config.timezone arriving after mount)', () => {
    const d = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    it('moves a cursor on the old zone\'s today to the new zone\'s today', () => {
        // A UTC-11 browser on Oct 31 while a UTC gateway is already on Nov 1.
        expect(cursorAfterZoneChange(d('2026-10-31'), d('2026-10-31'), d('2026-11-01'))).toEqual(d('2026-11-01'));
    });
    it('leaves any other date where it is', () => {
        expect(cursorAfterZoneChange(d('2026-10-20'), d('2026-10-31'), d('2026-11-01'))).toEqual(d('2026-10-20'));
    });
});

describe('week/day column create buttons (#250)', () => {
    const col = (iso: string, isToday = false) => ({ iso, date: new Date(iso), isToday, isWeekend: false });
    const cols = [col('2026-06-15'), col('2026-06-16'), col('2026-06-17', true), col('2026-06-18')];
    it('colTabStop: the last focused column, else today, else the first', () => {
        expect(colTabStop(cols, '2026-06-16')).toBe('2026-06-16');
        expect(colTabStop(cols, '2026-06-30')).toBe('2026-06-17');
        expect(colTabStop([col('2026-06-15'), col('2026-06-16')], '')).toBe('2026-06-15');
    });
    it('colArrowTarget: Left/Right move a column and stop at the ends; other keys are not ours', () => {
        expect(colArrowTarget(cols, '2026-06-16', 'ArrowRight')).toBe('2026-06-17');
        expect(colArrowTarget(cols, '2026-06-16', 'ArrowLeft')).toBe('2026-06-15');
        expect(colArrowTarget(cols, '2026-06-15', 'ArrowLeft')).toBe('2026-06-15');
        expect(colArrowTarget(cols, '2026-06-18', 'ArrowRight')).toBe('2026-06-18');
        expect(colArrowTarget(cols, '2026-06-16', 'ArrowDown')).toBeNull();
        expect(colArrowTarget(cols, '2026-06-16', 'Enter')).toBeNull();
    });
});

describe('safeEventUrl (#270)', () => {
    it('allows http and https, normalised', () => {
        expect(safeEventUrl('https://teams.example.com/l/meetup-join/19%3a1')).toBe('https://teams.example.com/l/meetup-join/19%3a1');
        expect(safeEventUrl('  HTTP://Example.COM/a b ')).toBe('http://example.com/a%20b');
    });

    it('refuses every other scheme, however it is spelled', () => {
        for (const url of [
            'javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)',
            'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///C:/secret.txt',
            'mailto:ops@example.com', 'msteams://join', 'ftp://example.com/x'
        ]) {
            expect(safeEventUrl(url)).toBeNull();
        }
    });

    it('refuses relative and empty values', () => {
        for (const url of ['/plant/line3', 'example.com', '//example.com/x', '', undefined]) {
            expect(safeEventUrl(url)).toBeNull();
        }
    });
});

describe('busyClass (#270)', () => {
    const ev = (busy?: boolean): CalEvent => ({ id: '1', title: 'T', start: '2026-06-17', busy });
    it('fades only an event marked free', () => {
        expect(busyClass(ev(false))).toBe(' mustry-cal-ev--free');
        expect(busyClass(ev(true))).toBe('');
        expect(busyClass(ev(undefined))).toBe('');
    });
});

describe('popoverPlacement (#270)', () => {
    const size = { width: 240, height: 120 };
    const vp = { width: 820, height: 800 };
    const rect = (left: number, top: number, width: number, height: number) =>
        ({ left, top, right: left + width, bottom: top + height });
    const covers = (r: ReturnType<typeof rect>, p: { top: number; left: number }) =>
        p.left < r.right && p.left + size.width > r.left && p.top < r.bottom && p.top + size.height > r.top;

    it('goes right of the event when there is room, else left', () => {
        expect(popoverPlacement(rect(100, 300, 80, 40), size, vp)).toEqual({ left: 188, top: 300 });
        expect(popoverPlacement(rect(500, 300, 80, 40), size, vp)).toEqual({ left: 252, top: 300 });
    });

    it('goes below a wide event, or above it near the bottom, never over it', () => {
        const wide = rect(70, 328, 602, 42);   // a day-view chip at 820 px
        expect(popoverPlacement(wide, size, vp)).toEqual({ left: 70, top: 378 });
        const low = rect(70, 700, 602, 42);
        expect(popoverPlacement(low, size, vp)).toEqual({ left: 70, top: 572 });
        expect(covers(wide, popoverPlacement(wide, size, vp))).toBe(false);
    });

    it('keeps its measured height on screen', () => {
        const tall = { width: 240, height: 300 };
        expect(popoverPlacement(rect(100, 700, 80, 40), tall, vp)).toEqual({ left: 188, top: 492 });
    });

    it('covers the event as little as it can when nothing is free', () => {
        // Covered area per spot: right 88x120, left 228x120, below and above 240x108.
        const big = rect(20, 20, 640, 760);
        expect(popoverPlacement(big, size, vp)).toEqual({ left: 572, top: 20 });
    });
});

describe('intersectBox / boxesOverlap (#270)', () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

    it('cuts an event down to what a scroller shows', () => {
        expect(intersectBox(box(70, -200, 670, 900), box(16, 200, 676, 740))).toEqual(box(70, 200, 670, 740));
    });

    it('gives an empty box, not an inverted one, when they do not meet', () => {
        const none = intersectBox(box(0, 0, 10, 10), box(20, 20, 30, 30));
        expect(none.right - none.left).toBe(0);
        expect(none.bottom - none.top).toBe(0);
    });

    it('overlap needs shared area: touching edges do not count', () => {
        expect(boxesOverlap(box(0, 0, 10, 10), box(5, 5, 15, 15))).toBe(true);
        expect(boxesOverlap(box(0, 0, 10, 10), box(10, 0, 20, 10))).toBe(false);
    });
});

describe('isoWeek (#271)', () => {
    const wk = (y: number, m: number, d: number): number => isoWeek(new Date(y, m - 1, d));

    it('numbers an ordinary mid-year week', () => {
        expect(wk(2026, 6, 15)).toBe(25);   // Monday
        expect(wk(2026, 6, 17)).toBe(25);
        expect(wk(2026, 6, 21)).toBe(25);   // Sunday ends the ISO week
        expect(wk(2026, 6, 22)).toBe(26);
    });

    it('gives a 53-week year its week 53, across New Year (2026 starts on a Thursday)', () => {
        expect(wk(2026, 1, 1)).toBe(1);
        expect(wk(2025, 12, 29)).toBe(1);    // the Monday before belongs to 2026-W01
        expect(wk(2026, 12, 27)).toBe(52);
        expect(wk(2026, 12, 28)).toBe(53);
        expect(wk(2026, 12, 31)).toBe(53);
        expect(wk(2027, 1, 3)).toBe(53);     // Sunday: still 2026-W53
        expect(wk(2027, 1, 4)).toBe(1);
    });

    it('handles the leap 53-week year 2020 and the 2032 one', () => {
        expect(wk(2020, 12, 31)).toBe(53);
        expect(wk(2021, 1, 1)).toBe(53);
        expect(wk(2021, 1, 3)).toBe(53);
        expect(wk(2021, 1, 4)).toBe(1);
        expect(wk(2032, 12, 31)).toBe(53);
    });

    it('ends a 52-week year on week 52 and lets early January days belong to it', () => {
        expect(wk(2027, 12, 31)).toBe(52);
        expect(wk(2028, 1, 2)).toBe(52);     // Sunday 2 Jan 2028 is 2027-W52
        expect(wk(2028, 1, 3)).toBe(1);
        expect(wk(2023, 1, 1)).toBe(52);     // Sunday 1 Jan 2023 is 2022-W52
        expect(wk(2023, 1, 2)).toBe(1);
    });

    it('puts late December days in week 1 of the next year', () => {
        expect(wk(2024, 12, 29)).toBe(52);   // Sunday
        expect(wk(2024, 12, 30)).toBe(1);    // Monday 30 Dec 2024 is 2025-W01
        expect(wk(2024, 12, 31)).toBe(1);
        expect(wk(2019, 12, 30)).toBe(1);
    });
});

describe('displayWeekNumber (#271)', () => {
    const at = (y: number, m: number, d: number): Date => new Date(y, m - 1, d);

    it('is plain ISO for a Monday start, whichever day of the week is asked', () => {
        for (let d = 15; d <= 21; d++) {
            expect(displayWeekNumber(at(2026, 6, d), 1)).toBe(25);
        }
    });

    it('gives a Sunday-start week the ISO week of its Monday to Saturday, not of its Sunday', () => {
        // Sun 14 Jun 2026 is in ISO week 24, Mon 15 to Sat 20 in week 25.
        expect(isoWeek(at(2026, 6, 14))).toBe(24);
        expect(displayWeekNumber(at(2026, 6, 14), 0)).toBe(25);
        expect(displayWeekNumber(at(2026, 6, 20), 0)).toBe(25);
    });

    it('takes the ISO week holding most of the days for other week starts', () => {
        // Sat 13 to Fri 19 Jun 2026: two days in week 24, five in week 25.
        expect(displayWeekNumber(at(2026, 6, 13), 6)).toBe(25);
        // Thu 11 to Wed 17 Jun 2026: four days in week 24, three in week 25.
        expect(displayWeekNumber(at(2026, 6, 11), 4)).toBe(24);
        expect(displayWeekNumber(at(2026, 6, 17), 4)).toBe(24);
    });

    it('crosses New Year with a Sunday start', () => {
        // Sun 27 Dec 2026 (W52) to Sat 2 Jan 2027 (W53): six days in W53.
        expect(displayWeekNumber(at(2026, 12, 27), 0)).toBe(53);
        expect(displayWeekNumber(at(2027, 1, 2), 0)).toBe(53);
        // Sun 3 Jan 2027 (W53) to Sat 9 Jan (W1).
        expect(displayWeekNumber(at(2027, 1, 3), 0)).toBe(1);
        // Sun 29 Dec 2024 (W52) to Sat 4 Jan 2025 (2025-W01).
        expect(displayWeekNumber(at(2024, 12, 29), 0)).toBe(1);
    });
});

describe('filterEventsByText (#271)', () => {
    const evs: CalEvent[] = [
        { id: 'a', title: 'Pump overhaul', start: '2026-06-17T09:00:00' },
        { id: 'b', title: 'Standup', start: '2026-06-17T08:00:00', description: 'Daily PUMP status round' },
        { id: 'c', title: 'Line review', start: '2026-06-18T09:00:00', location: 'Hall 2, Line 3' },
        { id: 'd', title: 'Audit', start: '2026-06-19', allDay: true },
        { id: 'bg', title: 'Downtime', start: '2026-06-17T00:00:00', end: '2026-06-17T06:00:00', display: 'background' }
    ];
    const ids = (q: string): string[] => filterEventsByText(evs, q).map((e) => e.id);

    it('keeps everything for an empty or blank query', () => {
        expect(ids('')).toEqual(['a', 'b', 'c', 'd', 'bg']);
        expect(ids('   ')).toEqual(['a', 'b', 'c', 'd', 'bg']);
    });

    it('matches the title and the description, ignoring case and surrounding spaces', () => {
        expect(ids('pump')).toEqual(['a', 'b', 'bg']);
        expect(ids('  OVERHAUL ')).toEqual(['a', 'bg']);
    });

    it('matches the location', () => {
        expect(ids('hall 2')).toEqual(['c', 'bg']);
    });

    it('matches a phrase as typed, not its words separately', () => {
        expect(ids('pump review')).toEqual(['bg']);
    });

    it('keeps background bands for the time grid, even when nothing else matches', () => {
        expect(ids('zzz')).toEqual(['bg']);
    });

    it('matches background bands like any event where they show their title', () => {
        expect(filterEventsByText(evs, 'zzz', false)).toEqual([]);
        expect(filterEventsByText(evs, 'downtime', false).map((e) => e.id)).toEqual(['bg']);
        expect(filterEventsByText(evs, '', false)).toHaveLength(5);
    });

    it('combines with the legend filter: an event must pass both', () => {
        const tagged = evs.map((e) => (e.id === 'a' ? { ...e, category: 'maint' } : e));
        const shown = filterEventsByText(filterHiddenCategories(tagged, ['maint']), 'pump').map((e) => e.id);
        expect(shown).toEqual(['b', 'bg']);
    });

    it('filters expanded occurrences by their series text', () => {
        const series: CalEvent = {
            id: 's', title: 'Shift handover', start: '2026-06-15T06:00:00', end: '2026-06-15T06:30:00',
            rrule: { freq: 'daily', count: 3 }
        };
        const occ = expandEvents([series, evs[3]], new Date(2026, 5, 14), new Date(2026, 5, 21));
        expect(filterEventsByText(occ, 'handover')).toHaveLength(3);
        expect(filterEventsByText(occ, 'audit')).toHaveLength(1);
    });
});

describe('searchHidEvents (#271)', () => {
    // A Monday to Friday list window (showWeekends off).
    const days = ['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18', '2026-06-19'];
    const ev = (id: string, start: string, extra: Partial<CalEvent> = {}): CalEvent => ({ id, title: id, start, ...extra });

    it('is true when the shown days had events before the search', () => {
        expect(searchHidEvents('pump', [ev('a', '2026-06-17T09:00:00')], days)).toBe(true);
    });

    it('is false without a search, whatever the events', () => {
        expect(searchHidEvents('', [ev('a', '2026-06-17T09:00:00')], days)).toBe(false);
        expect(searchHidEvents('   ', [ev('a', '2026-06-17T09:00:00')], days)).toBe(false);
    });

    it('ignores events outside the shown days', () => {
        // Non-recurring events reach it unwindowed: one in another month is not on the list.
        expect(searchHidEvents('pump', [ev('june', '2026-06-08T09:00:00'), ev('aug', '2026-08-12')], days)).toBe(false);
    });

    it('ignores a weekend event when the weekend is not shown', () => {
        expect(searchHidEvents('pump', [ev('sat', '2026-06-20T09:00:00')], days)).toBe(false);
        expect(searchHidEvents('pump', [ev('sat', '2026-06-20T09:00:00')], [...days, '2026-06-20', '2026-06-21'])).toBe(true);
    });

    it('counts a multi-day all-day event that started before the shown days', () => {
        const shutdown = ev('shutdown', '2026-06-12', { allDay: true, end: '2026-06-17' });
        expect(searchHidEvents('pump', [shutdown], days)).toBe(true);
        expect(searchHidEvents('pump', [ev('done', '2026-06-10', { allDay: true, end: '2026-06-15' })], days)).toBe(false);
    });
});

describe('working hours (#271)', () => {
    it('reads workDays names as Date.getDay() indexes, sorted and deduplicated', () => {
        expect(parseWorkDays(['friday', 'monday', 'Monday', 'sunday'])).toEqual([0, 1, 5]);
        expect(parseWorkDays(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'])).toEqual([0, 1, 2, 3, 4]);
    });

    it('falls back to Monday to Friday when workDays names no valid day', () => {
        expect(parseWorkDays([])).toEqual([1, 2, 3, 4, 5]);
        expect(parseWorkDays(undefined)).toEqual([1, 2, 3, 4, 5]);
        expect(parseWorkDays(['funday', 3, null])).toEqual([1, 2, 3, 4, 5]);
    });

    it('reads the working day as wall minutes, with 24:00 allowed as the end', () => {
        expect(parseWorkHours('07:30', '16:00')).toEqual({ startMin: 450, endMin: 960 });
        expect(parseWorkHours('6:00', '24:00')).toEqual({ startMin: 360, endMin: 1440 });
    });

    it('turns shading off for an unset, malformed or empty working day', () => {
        expect(parseWorkHours('', '')).toBeNull();
        expect(parseWorkHours('08:00', '')).toBeNull();
        expect(parseWorkHours('8h', '17:00')).toBeNull();
        expect(parseWorkHours('08:00', '24:30')).toBeNull();
        expect(parseWorkHours('08:75', '17:00')).toBeNull();
        expect(parseWorkHours('17:00', '08:00')).toBeNull();
        expect(parseWorkHours('08:00', '08:00')).toBeNull();
    });

    const hours = { startMin: 8 * 60, endMin: 17 * 60 };
    const week = [1, 2, 3, 4, 5];

    it('dims before the start and after the end of a working day', () => {
        expect(offHoursBands(3, hours, week, 0, 1440)).toEqual([
            { startMin: 0, endMin: 480 }, { startMin: 1020, endMin: 1440 }
        ]);
    });

    it('dims the whole visible window on a day off', () => {
        expect(offHoursBands(6, hours, week, 360, 1320)).toEqual([{ startMin: 360, endMin: 1320 }]);
        expect(offHoursBands(0, hours, [0, 1, 2, 3, 4], 0, 1440)).toEqual([
            { startMin: 0, endMin: 480 }, { startMin: 1020, endMin: 1440 }
        ]);
    });

    it('clips the bands to the visible hours, dropping the ones outside', () => {
        expect(offHoursBands(1, hours, week, 9 * 60, 20 * 60)).toEqual([{ startMin: 1020, endMin: 1200 }]);
        expect(offHoursBands(1, hours, week, 6 * 60, 12 * 60)).toEqual([{ startMin: 360, endMin: 480 }]);
        expect(offHoursBands(1, hours, week, 9 * 60, 16 * 60)).toEqual([]);
    });

    it('dims nothing when shading is off', () => {
        expect(offHoursBands(6, null, week, 0, 1440)).toEqual([]);
    });
});

describe('workWeekDays (#271)', () => {
    const isos = (cols: { iso: string }[]): string[] => cols.map((c) => c.iso);
    const wed = new Date(2026, 5, 17);

    it('shows Monday to Friday of the cursor week', () => {
        expect(isos(workWeekDays(wed, 1, [1, 2, 3, 4, 5], td)))
            .toEqual(['2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18', '2026-06-19']);
    });

    it('keeps the week order of a Sunday start, with a Sunday to Thursday work week', () => {
        expect(isos(workWeekDays(wed, 0, [0, 1, 2, 3, 4], td)))
            .toEqual(['2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']);
    });

    it('shows a six-day or a gapped work week as configured', () => {
        expect(isos(workWeekDays(wed, 1, [1, 2, 3, 4, 5, 6], td))).toHaveLength(6);
        expect(isos(workWeekDays(wed, 1, [1, 3, 5], td))).toEqual(['2026-06-15', '2026-06-17', '2026-06-19']);
    });

    it('stays on the cursor week when the cursor is on a day off', () => {
        expect(isos(workWeekDays(new Date(2026, 5, 21), 1, [1, 2, 3, 4, 5], td))[0]).toBe('2026-06-15');
    });

    it('marks today', () => {
        expect(workWeekDays(wed, 1, [1, 2, 3, 4, 5], td).filter((c) => c.isToday).map((c) => c.iso)).toEqual(['2026-06-17']);
    });
});

describe('workdayStart / workdayEnd schema patterns (#271)', () => {
    // The Designer flags a value the pattern rejects, so the pattern must accept
    // exactly what parseWorkHours reads (or '' = off) and reject the rest.
    const schema = JSON.parse(fs.readFileSync(
        path.join(__dirname, '../../../../common/src/main/resources/calendar.props.json'), 'utf8'));
    const props = schema.properties.config.properties;
    const startRe = new RegExp(props.workdayStart.pattern);
    const endRe = new RegExp(props.workdayEnd.pattern);
    const samples = ['', ' ', '7:30', '07:30', ' 07:30 ', '0:00', '00:00', '23:59', '24:00', '24:30', '25:00',
        '7:5', '07:60', '7h30', '0730', '-1:00', '12:00:00', 'abc'];

    it('accepts a start exactly when the parser reads it as one (with 24:00 as the end)', () => {
        for (const v of samples) {
            expect([v, startRe.test(v)]).toEqual([v, v.trim() === '' || parseWorkHours(v, '24:00') !== null]);
        }
    });

    it('accepts an end exactly when the parser reads it as one (with 00:00 as the start)', () => {
        for (const v of samples.filter((x) => !/^\s*0?0:00\s*$/.test(x))) {
            expect([v, endRe.test(v)]).toEqual([v, v.trim() === '' || parseWorkHours('00:00', v) !== null]);
        }
        expect(endRe.test('00:00')).toBe(true);   // a valid time; only the pair 00:00 to 00:00 is empty
    });
});

describe('calendars (data.calendars, #272)', () => {
    const cal = (id: string, o: Partial<CalendarDef> = {}): CalendarDef =>
        ({ id, name: id, color: '', visible: true, editable: true, ...o });
    const prod = cal('prod', { color: '#2e86c1' });
    const hol = cal('hol', { color: '#27ae60', editable: false });
    const shifts = cal('shifts', { visible: false });
    const cals = [prod, hol, shifts];
    const ev = (id: string, calendarId?: string, o: Partial<CalEvent> = {}): CalEvent =>
        ({ id, title: id, start: '2026-06-17T09:00:00', end: '2026-06-17T10:00:00', ...(calendarId ? { calendarId } : {}), ...o });

    it('without calendars every event may be changed, with or without a calendarId', () => {
        expect(calendarAllowsEdit([], ev('a'))).toBe(true);
        expect(calendarAllowsEdit([], ev('a', 'anything'))).toBe(true);
    });

    it('with calendars only an event on a listed, editable calendar may be changed (fail closed)', () => {
        expect(calendarAllowsEdit(cals, ev('a', 'prod'))).toBe(true);
        expect(calendarAllowsEdit(cals, ev('a', 'hol'))).toBe(false);       // read-only
        expect(calendarAllowsEdit(cals, ev('a', 'ghost'))).toBe(false);     // not listed
        expect(calendarAllowsEdit(cals, ev('a'))).toBe(false);              // no calendar
    });

    it('liveRowOf finds the row as bound now: the series row for an occurrence, else its own', () => {
        const rows = [ev('a', 'hol'), ev('s', 'hol', { rrule: { freq: 'daily' } })];
        const lookup = (id: string) => rows.find((r) => r.id === id);
        expect(liveRowOf(ev('a', 'prod'), lookup).calendarId).toBe('hol');
        const occ = expandEvents([ev('s', 'prod', { rrule: { freq: 'daily' } })],
            new Date('2026-06-17T00:00:00Z'), new Date('2026-06-18T00:00:00Z'), 'UTC')[0];
        expect(liveRowOf(occ, lookup).calendarId).toBe('hol');
        const gone = ev('gone', 'prod');
        expect(liveRowOf(gone, lookup)).toBe(gone);
    });

    it('offers only visible, editable calendars, and creating stops when there are none', () => {
        expect(writableCalendars(cals).map((c) => c.id)).toEqual(['prod']);
        expect(canCreateEvents(cals)).toBe(true);
        expect(canCreateEvents([hol, cal('x', { editable: false })])).toBe(false);
        expect(canCreateEvents([shifts])).toBe(false);   // writable but not in this view
        expect(canCreateEvents([])).toBe(true);
    });

    it('a new event goes to the first writable calendar the user has not hidden', () => {
        const two = [hol, cal('a'), cal('b')];
        expect(defaultCalendarId(two, [])).toBe('a');
        expect(defaultCalendarId(two, ['a'])).toBe('b');
        expect(defaultCalendarId(two, ['a', 'b'])).toBe('a');   // all hidden: still a writable one
        expect(defaultCalendarId([hol], [])).toBe('');
        expect(defaultCalendarId([], [])).toBe('');
    });

    it('the legend lists every calendar except visible: false', () => {
        expect(listedCalendars(cals).map((c) => c.id)).toEqual(['prod', 'hol']);
    });

    it('hides the events of toggled-off and visible: false calendars, never those on no or an unlisted calendar', () => {
        const evs = [ev('1', 'prod'), ev('2', 'hol'), ev('3', 'shifts'), ev('4', 'ghost'), ev('5')];
        expect(filterHiddenCalendars(evs, cals, []).map((e) => e.id)).toEqual(['1', '2', '4', '5']);
        expect(filterHiddenCalendars(evs, cals, ['hol']).map((e) => e.id)).toEqual(['1', '4', '5']);
        expect(filterHiddenCalendars(evs, [], [])).toBe(evs);   // nothing hidden -> untouched
        // Only listed calendars can be toggled: an unlisted id in hidden hides nothing.
        expect(filterHiddenCalendars(evs, cals, ['ghost']).map((e) => e.id)).toEqual(['1', '2', '4', '5']);
        expect(filterHiddenCalendars(evs, [], ['ghost'])).toBe(evs);
        // A recurring series hides with its calendar, so none of its occurrences is drawn.
        const series = ev('s', 'hol', { rrule: { freq: 'daily' } });
        const shown = filterHiddenCalendars([series], cals, ['hol']);
        expect(expandEvents(shown, new Date(2026, 5, 15), new Date(2026, 5, 22))).toEqual([]);
    });

    it('colour: the event\'s own colour, then its calendar\'s, then its category\'s', () => {
        const categories = [{ id: 'maint', label: 'Maintenance', color: '#c0392b' }];
        const drawn = (e: CalEvent) => resolveColor(categories, withCalendarColor(e, cals));
        expect(drawn(ev('a', 'prod', { category: 'maint', color: '#000000' }))).toBe('#000000');
        expect(drawn(ev('a', 'prod', { category: 'maint' }))).toBe('#2e86c1');
        expect(drawn(ev('a', 'shifts', { category: 'maint' }))).toBe('#c0392b');   // calendar without a colour
        expect(drawn(ev('a', 'ghost', { category: 'maint' }))).toBe('#c0392b');
        expect(drawn(ev('a', 'prod'))).toBe('#2e86c1');
    });

    it('tags only the drawn copy, never the bound event', () => {
        const bound = ev('a', 'prod');
        const drawn = withCalendarColor(bound, cals);
        expect(drawn.__calendarColor).toBe('#2e86c1');
        expect(bound).not.toHaveProperty('__calendarColor');
        expect(drawn.color).toBeUndefined();
        const plain = ev('b', 'ghost');
        expect(withCalendarColor(plain, cals)).toBe(plain);
    });
});
