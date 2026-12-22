// Event detail popover shown on hover, portaled to escape the calendar's clipping.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { addDays, intlFormat, parseDate } from '../../shared/dateUtils';
import { isTimed, hhmm, safeEventUrl, timeMinutes } from './calendarLogic';
import { Category, HoverInfo, DEFAULT_DUR_MIN } from './calendarTypes';
import { resolveColor, eventIcon } from '../../shared/eventStyle';
import { CalLabels } from '../../shared/labelPacks';

interface HoverPopoverProps {
    hover: HoverInfo;
    locale: string;
    categories: Category[];
    labels: CalLabels;
    onEnter: () => void;   // the pointer reached the popover: keep it open (it may hold a link)
    onLeave: () => void;
}

export function HoverPopover({ hover, locale, categories, labels, onEnter, onLeave }: HoverPopoverProps): React.ReactElement {
    const ev = hover.event;
    const width = 240;
    let left = hover.rect.right + 8;
    if (left + width > window.innerWidth - 8) {
        left = Math.max(8, hover.rect.left - width - 8);
    }
    const top = Math.max(8, Math.min(hover.rect.top, window.innerHeight - 130));
    const dFmt = intlFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' });
    const sDate = parseDate(ev.start);
    const dateStr = sDate ? dFmt.format(sDate) : '';
    const sameDay = !ev.end || ev.end.slice(0, 10) === ev.start.slice(0, 10);
    let timeStr: string;
    if (isTimed(ev)) {
        const sMin = timeMinutes(ev.start) as number;
        const eDate = ev.end ? parseDate(ev.end) : null;
        const eMinRaw = ev.end ? timeMinutes(ev.end) : null;
        if (!sameDay && eDate && eMinRaw !== null) {
            // crosses midnight / spans days -> show the end date too
            timeStr = `${dateStr} ${hhmm(sMin)} – ${dFmt.format(eDate)} ${hhmm(eMinRaw)}`;
        } else {
            let eMin = eMinRaw !== null ? eMinRaw : null;
            if (eMin === null || eMin <= sMin) {
                eMin = sMin + DEFAULT_DUR_MIN;
            }
            timeStr = `${dateStr} · ${hhmm(sMin)} – ${hhmm(eMin)}`;
        }
    } else if (!sameDay && ev.end) {
        // multi-day all-day: end is exclusive, so the last shown day is end - 1
        const lastDate = addDays(parseDate(ev.end) as Date, -1);
        timeStr = `${labels.allDay} · ${dateStr} – ${dFmt.format(lastDate)}`;
    } else {
        timeStr = `${labels.allDay} · ${dateStr}`;
    }
    const statusLabel = ev.status === 'tentative' ? labels.statusTentative
        : ev.status === 'cancelled' ? labels.statusCancelled
            : ev.status === 'done' ? labels.statusDone : '';
    const icon = eventIcon(categories, ev);
    const color = resolveColor(categories, ev);
    const link = safeEventUrl(ev.url);
    return ReactDOM.createPortal(
        <div
            // Only a popover with a link takes the pointer; otherwise it stays see-through.
            className={'mustry-cal-popover' + (link ? ' mustry-cal-popover--link' : '')}
            style={{ top, left, width }}
            onMouseEnter={onEnter}
            onMouseLeave={onLeave}
        >
            <div className="mustry-cal-popover-title">
                {icon
                    ? <span className="mustry-cal-ev-icon"><IconRenderer path={icon} color={color || 'currentColor'} /></span>
                    : <span className="mustry-cal-popover-dot" style={{ background: color || 'var(--cal-accent)' }} />}
                <span className="mustry-cal-popover-name">{ev.title}</span>
                {statusLabel ? <span className="mustry-cal-popover-status">{statusLabel}</span> : null}
            </div>
            <div className="mustry-cal-popover-time">{ev.busy === false ? `${timeStr} · ${labels.free}` : timeStr}</div>
            {ev.location ? (
                <div className="mustry-cal-popover-location">
                    <span className="mustry-cal-popover-key">{labels.location}</span> {ev.location}
                </div>
            ) : null}
            {link ? (
                <div className="mustry-cal-popover-link">
                    <a href={link} target="_blank" rel="noopener noreferrer">{labels.join}</a>
                    <span className="mustry-cal-popover-host">{new URL(link).host}</span>
                </div>
            ) : null}
            {ev.description ? <div className="mustry-cal-popover-desc">{ev.description}</div> : null}
        </div>,
        document.body
    );
}
