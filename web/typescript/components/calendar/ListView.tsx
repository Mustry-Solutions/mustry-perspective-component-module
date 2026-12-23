// Agenda list of the visible window's events, grouped by day.
import * as React from 'react';
import { intlFormat } from '../../shared/dateUtils';
import { CalEvent, DayCol, busyClass, groupEventsByDay, isOccurrence, timeMinutes } from './calendarLogic';
import { CalLabels, Category } from './calendarTypes';
import { EventIcon, resolveColor, statusClass } from '../../shared/eventStyle';

interface ListViewProps {
    cols: DayCol[];
    events: CalEvent[];
    locale: string;
    categories: Category[];
    emptyMessage: string;
    labels: CalLabels;
    enterClass: (ev: CalEvent) => string;
    hoverProps: (ev: CalEvent) => { onMouseEnter: (e: React.MouseEvent) => void; onMouseLeave: () => void };
    onEventClick: (ev: CalEvent, e: React.MouseEvent) => void;
}

export function ListView({ cols, events, locale, categories, emptyMessage, labels, enterClass, hoverProps, onEventClick }: ListViewProps): React.ReactElement {
    const byDay = groupEventsByDay(events);
    const dayFmt = intlFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    const timeFmt = intlFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
    const rows = cols
        .map((c) => ({ c, evs: byDay[c.iso] || [] }))
        .filter((r) => r.evs.length > 0);
    return (
        <div className="mustry-cal-list mustry-cal-anim-view" key="list">
            {rows.length === 0 && <div className="mustry-cal-list-empty">{emptyMessage || labels.noEvents}</div>}
            {rows.map(({ c, evs }) => (
                <div className="mustry-cal-list-day" key={c.iso}>
                    <div className={`mustry-cal-list-date${c.isToday ? ' mustry-cal-list-date--today' : ''}`}>{dayFmt.format(c.date)}</div>
                    {evs.map((ev, i) => {
                        const tm = timeMinutes(ev.start);
                        return (
                            <button
                                type="button" className={`mustry-cal-list-event${statusClass(ev)}${busyClass(ev)}${enterClass(ev)}`} key={ev.id || i}
                                onClick={(e) => onEventClick(ev, e)}
                                {...hoverProps(ev)}
                            >
                                <span className="mustry-cal-list-dot" style={{ background: resolveColor(categories, ev) || 'var(--cal-accent)' }} />
                                <span className="mustry-cal-list-time">
                                    {tm === null ? labels.allDayTime : timeFmt.format(new Date(2000, 0, 1, Math.floor(tm / 60), tm % 60))}
                                </span>
                                {isOccurrence(ev) && (
                                    <span className="mustry-cal-ev-recur" aria-hidden="true">↻</span>
                                )}
                                <EventIcon ev={ev} categories={categories} />
                                <span className="mustry-cal-list-title">{ev.title}</span>
                            </button>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
