// Mini month navigator — a compact month grid in a popover anchored under a
// component's title button. Shared by the calendar and the resource timeline;
// styles are the top-level .mustry-cal-mini classes.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { fmtDate, intlFormat, monthLabel, startOfMonth, todayInZone } from './dateUtils';
import { buildMonthGrid } from './monthGrid';

export interface MiniNav {
    rect: { top: number; bottom: number; left: number; right: number };  // anchor (title) rect
    month: Date;   // the month shown in the mini grid (independent of the main cursor)
}

/** The labels the navigator needs (both components' label sets satisfy this). */
export interface MiniNavLabels {
    previousMonth: string;
    nextMonth: string;
    today: string;
}

interface MiniMonthNavProps {
    mini: MiniNav;
    locale: string;
    timezone: string;   // the host's config.timezone: "today" is that zone's date
    firstDay: number;   // 0 = Sunday .. 6 = Saturday
    range: { start: string; end: string };
    cursorIso: string;
    showRange: boolean;   // highlight the visible range (multi-day windows)
    labels: MiniNavLabels;
    onStep: (dir: number) => void;
    onPick: (iso: string) => void;
}

export function MiniMonthNav(props: MiniMonthNavProps): React.ReactElement {
    const { mini, locale, timezone, firstDay, range, cursorIso, showRange, labels, onStep, onPick } = props;
    const grid = buildMonthGrid(startOfMonth(mini.month), firstDay, true, todayInZone(timezone));
    const wdFmt = intlFormat(locale, { weekday: 'narrow' });
    const MINI_W = 236;
    const left = Math.max(6, Math.min(mini.rect.left, window.innerWidth - MINI_W - 6));
    return ReactDOM.createPortal(
        // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- only keeps the press from the author's onMouseDown script on the component root
        <div className="mustry-cal-mini" style={{ top: mini.rect.bottom + 6, left, width: MINI_W }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="mustry-cal-mini-head">
                <button type="button" className="mustry-cal-mini-nav" onClick={() => onStep(-1)} aria-label={labels.previousMonth}>‹</button>
                <span className="mustry-cal-mini-title">{monthLabel(mini.month, locale)}</span>
                <button type="button" className="mustry-cal-mini-nav" onClick={() => onStep(1)} aria-label={labels.nextMonth}>›</button>
            </div>
            <div className="mustry-cal-mini-grid">
                {grid.weeks[0].map((c) => <div className="mustry-cal-mini-wd" key={`wd-${c.iso}`}>{wdFmt.format(c.date)}</div>)}
                {grid.weeks.flat().map((c) => {
                    const cls = ['mustry-cal-mini-day'];
                    if (!c.inMonth) { cls.push('mustry-cal-mini-day--other'); }
                    if (showRange && c.iso >= range.start && c.iso < range.end) { cls.push('mustry-cal-mini-day--range'); }
                    if (c.isToday) { cls.push('mustry-cal-mini-day--today'); }
                    if (c.iso === cursorIso) { cls.push('mustry-cal-mini-day--selected'); }
                    return (
                        <button type="button" key={c.iso} className={cls.join(' ')} onClick={() => onPick(c.iso)}>
                            {c.date.getDate()}
                        </button>
                    );
                })}
            </div>
            <div className="mustry-cal-mini-foot">
                <button type="button" className="mustry-cal-mini-today" onClick={() => onPick(fmtDate(todayInZone(timezone)))}>{labels.today}</button>
            </div>
        </div>,
        document.body
    );
}
