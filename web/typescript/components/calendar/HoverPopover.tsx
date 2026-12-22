// Event detail popover shown on hover, portaled to escape the calendar's clipping.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { addDays, intlFormat, parseDate } from '../../shared/dateUtils';
import { CalendarDef, boxesOverlap, isTimed, hhmm, popoverPlacement, safeEventUrl, timeMinutes } from './calendarLogic';
import { Category, HoverInfo, DEFAULT_DUR_MIN } from './calendarTypes';
import { resolveColor, eventIcon } from '../../shared/eventStyle';
import { CalLabels } from '../../shared/labelPacks';

interface HoverPopoverProps {
    hover: HoverInfo;
    locale: string;
    categories: Category[];
    labels: CalLabels;
    calendar: CalendarDef | undefined;   // the event's listed calendar, if any
    onEnter: () => void;   // the pointer reached the Join row: keep the popover open
    onLeave: () => void;
}

const WIDTH = 240;

/** Placed after it is measured, so its real height keeps it on screen; hidden
 *  until then (one layout pass, before the browser paints). */
interface PopoverState {
    spot: { top: number; left: number } | null;
    joinInert: boolean;   // the Join row landed on the event: it must not take the event's clicks
}

export class HoverPopover extends React.Component<HoverPopoverProps, PopoverState> {
    private ref = React.createRef<HTMLDivElement>();
    state: PopoverState = { spot: null, joinInert: false };

    componentDidMount(): void {
        this.place();
    }

    componentDidUpdate(prev: HoverPopoverProps): void {
        if (prev.hover !== this.props.hover) {
            this.place();
        }
    }

    private place(): void {
        const el = this.ref.current;
        if (!el) {
            return;
        }
        const spot = popoverPlacement(
            this.props.hover.rect, { width: WIDTH, height: el.offsetHeight },
            { width: window.innerWidth, height: window.innerHeight }
        );
        // Only when no spot is free does the popover sit on its event; then its
        // Join row (the one part that takes the pointer) may cover the event too.
        const row = el.querySelector('.mustry-cal-popover-link') as HTMLElement | null;
        const joinInert = !!row && boxesOverlap(this.props.hover.rect, {
            top: spot.top + row.offsetTop, bottom: spot.top + row.offsetTop + row.offsetHeight,
            left: spot.left + row.offsetLeft, right: spot.left + row.offsetLeft + row.offsetWidth
        });
        const was = this.state.spot;
        if (!was || spot.top !== was.top || spot.left !== was.left || joinInert !== this.state.joinInert) {
            this.setState({ spot, joinInert });
        }
    }

    render(): React.ReactElement {
        const { spot, joinInert } = this.state;
        return renderPopover(this.props, this.ref, joinInert, spot
            ? { ...spot, width: WIDTH }
            : { top: 0, left: 0, width: WIDTH, visibility: 'hidden' });
    }
}

function renderPopover(
    { hover, locale, categories, labels, calendar, onEnter, onLeave }: HoverPopoverProps,
    ref: React.RefObject<HTMLDivElement>, joinInert: boolean, style: React.CSSProperties
): React.ReactElement {
    const ev = hover.event;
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
        <div className="mustry-cal-popover" style={style} ref={ref}>
            <div className="mustry-cal-popover-title">
                {icon
                    ? <span className="mustry-cal-ev-icon"><IconRenderer path={icon} color={color || 'currentColor'} /></span>
                    : <span className="mustry-cal-popover-dot" style={{ background: color || 'var(--cal-accent)' }} />}
                <span className="mustry-cal-popover-name">{ev.title}</span>
                {statusLabel ? <span className="mustry-cal-popover-status">{statusLabel}</span> : null}
            </div>
            <div className="mustry-cal-popover-time">{ev.busy === false ? `${timeStr} · ${labels.free}` : timeStr}</div>
            {calendar ? (
                <div className="mustry-cal-popover-location mustry-cal-popover-calendar">
                    <span className="mustry-cal-popover-key">{labels.calendar}</span> {calendar.name}
                    {calendar.editable ? null : <span className="mustry-cal-popover-key"> · {labels.readOnly}</span>}
                </div>
            ) : null}
            {ev.location ? (
                <div className="mustry-cal-popover-location">
                    <span className="mustry-cal-popover-key">{labels.location}</span> {ev.location}
                </div>
            ) : null}
            {link ? (
                // The only part that takes the pointer: the rest stays see-through, so
                // the popover never takes a click, a drag or a wheel meant for the grid.
                <div
                    className={'mustry-cal-popover-link' + (joinInert ? ' mustry-cal-popover-link--inert' : '')}
                    onMouseEnter={onEnter} onMouseLeave={onLeave}
                >
                    {/* The portal still bubbles through the React tree to the component
                        root; a Join click is not a click on the calendar. */}
                    <a href={link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{labels.join}</a>
                    <span className="mustry-cal-popover-host">{new URL(link).host}</span>
                </div>
            ) : null}
            {ev.description ? <div className="mustry-cal-popover-desc">{ev.description}</div> : null}
        </div>,
        document.body
    );
}
