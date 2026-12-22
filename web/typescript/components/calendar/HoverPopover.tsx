// Event detail popover shown on hover, portaled to escape the calendar's clipping.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { addDays, intlFormat, parseDate } from '../../shared/dateUtils';
import { isTimed, hhmm, popoverPlacement, safeEventUrl, timeMinutes } from './calendarLogic';
import { Category, HoverInfo, DEFAULT_DUR_MIN } from './calendarTypes';
import { resolveColor, eventIcon } from '../../shared/eventStyle';
import { CalLabels } from '../../shared/labelPacks';

interface HoverPopoverProps {
    hover: HoverInfo;
    locale: string;
    categories: Category[];
    labels: CalLabels;
    onEnter: () => void;   // the pointer reached the Join row: keep the popover open
    onLeave: () => void;
}

const WIDTH = 240;

/** Placed after it is measured, so its real height keeps it on screen; hidden
 *  until then (one layout pass, before the browser paints). */
export class HoverPopover extends React.Component<HoverPopoverProps, { spot: { top: number; left: number } | null }> {
    private ref = React.createRef<HTMLDivElement>();
    state = { spot: null as { top: number; left: number } | null };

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
        const was = this.state.spot;
        if (!was || spot.top !== was.top || spot.left !== was.left) {
            this.setState({ spot });
        }
    }

    render(): React.ReactElement {
        const { spot } = this.state;
        return renderPopover(this.props, this.ref, spot
            ? { ...spot, width: WIDTH }
            : { top: 0, left: 0, width: WIDTH, visibility: 'hidden' });
    }
}

function renderPopover(
    { hover, locale, categories, labels, onEnter, onLeave }: HoverPopoverProps,
    ref: React.RefObject<HTMLDivElement>, style: React.CSSProperties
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
            {ev.location ? (
                <div className="mustry-cal-popover-location">
                    <span className="mustry-cal-popover-key">{labels.location}</span> {ev.location}
                </div>
            ) : null}
            {link ? (
                // The only part that takes the pointer: the rest stays see-through, so
                // the popover never takes a click, a drag or a wheel meant for the grid.
                <div className="mustry-cal-popover-link" onMouseEnter={onEnter} onMouseLeave={onLeave}>
                    <a href={link} target="_blank" rel="noopener noreferrer">{labels.join}</a>
                    <span className="mustry-cal-popover-host">{new URL(link).host}</span>
                </div>
            ) : null}
            {ev.description ? <div className="mustry-cal-popover-desc">{ev.description}</div> : null}
        </div>,
        document.body
    );
}
