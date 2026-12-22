// Legend (bottom footer): the calendar list (data.calendars) and the category legend.
// Click an item to show/hide that calendar's or category's events.
import * as React from 'react';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { CalendarDef } from './calendarLogic';
import { CalLabels, Category } from './calendarTypes';
import { UNCATEGORIZED_COLOR } from '../../shared/eventStyle';

interface LegendProps {
    calendars: CalendarDef[];   // the listed calendars (visible: false ones left out)
    hiddenCals: Set<string>;
    onToggleCalendar: (id: string) => void;
    categories: Category[];
    hiddenCats: Set<string>;
    onToggle: (id: string) => void;
    labels: CalLabels;
}

export function Legend(props: LegendProps): React.ReactElement | null {
    const { calendars, hiddenCals, onToggleCalendar, categories, hiddenCats, onToggle, labels } = props;
    const cats = (categories || []).map((c) => {
        const hidden = hiddenCats.has(c.id);
        return (
            <button
                type="button"
                key={c.id}
                className={`mustry-cal-legend-item${hidden ? ' is-hidden' : ''}`}
                onClick={() => onToggle(c.id)}
                aria-pressed={!hidden}
                title={hidden ? `Show ${c.label}` : `Hide ${c.label}`}
            >
                {c.icon
                    ? <span className="mustry-cal-ev-icon mustry-cal-legend-icon"><IconRenderer path={c.icon} color={c.color} /></span>
                    : <span className="mustry-cal-legend-dot" style={{ background: c.color }} />}
                <span className="mustry-cal-legend-label">{c.label}</span>
            </button>
        );
    });
    if (!calendars || calendars.length === 0) {
        // No calendars: exactly the category legend it always was.
        return cats.length ? <div className="mustry-cal-legend" role="group" aria-label="Categories">{cats}</div> : null;
    }
    return (
        <div className="mustry-cal-legend">
            <div className="mustry-cal-legend-group" role="group" aria-label={labels.calendars}>
                {calendars.map((c) => {
                    const hidden = hiddenCals.has(c.id);
                    const name = c.editable ? c.name : `${c.name}, ${labels.readOnly}`;
                    return (
                        <button
                            type="button"
                            key={c.id}
                            data-calendar={c.id}
                            className={`mustry-cal-legend-item mustry-cal-legend-cal${hidden ? ' is-hidden' : ''}${c.editable ? '' : ' is-readonly'}`}
                            onClick={() => onToggleCalendar(c.id)}
                            aria-pressed={!hidden}
                            aria-label={name}
                            title={name}
                        >
                            <span className="mustry-cal-legend-dot mustry-cal-legend-caldot" style={{ background: c.color || UNCATEGORIZED_COLOR }} />
                            <span className="mustry-cal-legend-label">{c.name}</span>
                            {!c.editable && (
                                // A padlock: the calendar's events can't be changed here.
                                <svg className="mustry-cal-legend-lock" viewBox="0 0 16 16" aria-hidden="true">
                                    <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
                                    <rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor" />
                                </svg>
                            )}
                        </button>
                    );
                })}
            </div>
            {cats.length > 0 && (
                <div className="mustry-cal-legend-group mustry-cal-legend-group--cats" role="group" aria-label="Categories">{cats}</div>
            )}
        </div>
    );
}
