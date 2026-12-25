// Calendar toolbar: title (optionally a mini-nav trigger), view switcher, export + nav.
import * as React from 'react';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { CalLabels, CalView } from './calendarTypes';

const VIEWS: CalView[] = ['month', 'week', 'workweek', 'day', 'list'];
const VIEW_LABEL: { [v in CalView]: keyof CalLabels } = {
    month: 'month', week: 'week', workweek: 'workWeek', day: 'day', list: 'list'
};

interface ToolbarProps {
    title: string;
    weekLabel: string;    // ISO week number shown after the title ('' = hidden)
    showWeekNumbers: boolean;   // config.showWeekNumbers: picks the wrapping layout in every view, not only where weekLabel shows (whether it wraps depends on the width)
    view: CalView;
    showMiniNav: boolean;
    miniOpen: boolean;
    showExport: boolean;
    showExportIcs: boolean;
    showSearch: boolean;
    showWorkWeek: boolean;   // offer the work week view in the switcher
    narrow: boolean;      // the calendar is too narrow for one row: picks the wrapping layout
    search: string;       // the search box text (the draft while typing, else state.filter)
    emptyLabel: string;   // shown as a muted badge by the title when no events are configured ('' = hidden)
    emptyHint: string;    // tooltip on that badge — a nutshell of how to use / add events
    followNow: boolean;   // live follow mode armed (state.followNow, two-way)
    labels: CalLabels;
    onToggleMini: (e: React.MouseEvent) => void;
    onSetView: (v: CalView) => void;
    onExport: () => void;
    onExportIcs: () => void;
    onSearch: (text: string) => void;
    onToggleFollow: () => void;
    onPrev: () => void;
    onToday: () => void;
    onNext: () => void;
}

/** The ISO week after the title. In the plain title the hidden ", " keeps it a
 *  separate phrase when read ("Jun 15 – Jun 21, 2026, Week 25"); on screen the
 *  margin separates them. The title button names itself with an aria-label
 *  instead: browsers put a space between its flex items, before the comma. */
function WeekLabel({ text }: { text: string }): React.ReactElement {
    return (
        <>
            <span className="mustry-cal-visually-hidden">, </span>
            <span className="mustry-cal-weeknum">{text}</span>
        </>
    );
}

export function Toolbar(props: ToolbarProps): React.ReactElement {
    const {
        title, weekLabel, showWeekNumbers, view, showMiniNav, miniOpen, showExport, showExportIcs, showSearch, showWorkWeek, narrow, search, emptyLabel, emptyHint, followNow, labels,
        onToggleMini, onSetView, onExport, onExportIcs, onSearch, onToggleFollow, onPrev, onToday, onNext
    } = props;
    return (
        <div className={`mustry-cal-toolbar${showSearch || showWorkWeek || showWeekNumbers || narrow ? ' mustry-cal-toolbar--wrap' : ''}`}>
            {showMiniNav ? (
                <button
                    type="button"
                    className={`mustry-cal-title mustry-cal-title--btn${miniOpen ? ' is-open' : ''}`}
                    onClick={onToggleMini}
                    aria-haspopup="true"
                    aria-expanded={miniOpen}
                    // Starts with the visible text, so voice control still matches it.
                    aria-label={weekLabel ? `${title}, ${weekLabel}` : undefined}
                >
                    {title}
                    {weekLabel && <WeekLabel text={weekLabel} />}
                    <span className="mustry-cal-title-caret" aria-hidden="true">▾</span>
                </button>
            ) : (
                <div className="mustry-cal-title">
                    {title}
                    {weekLabel && <WeekLabel text={weekLabel} />}
                </div>
            )}
            {emptyLabel && <span className="mustry-cal-empty-badge" title={emptyHint || emptyLabel}>{emptyLabel}</span>}
            <div className="mustry-cal-views">
                {VIEWS.filter((v) => v !== 'workweek' || showWorkWeek).map((v) => (
                    <button
                        type="button"
                        key={v}
                        className={`mustry-cal-view-btn${view === v ? ' mustry-cal-view-btn--active' : ''}`}
                        onClick={() => onSetView(v)}
                    >
                        {labels[VIEW_LABEL[v]]}
                    </button>
                ))}
            </div>
            <div className="mustry-cal-nav">
                {showSearch && (
                    <input
                        type="search" className="mustry-cal-search" value={search}
                        placeholder={labels.search} aria-label={labels.search}
                        onChange={(e) => onSearch(e.target.value)}
                    />
                )}
                {showExport && (
                    <button type="button" className="mustry-cal-nav-btn mustry-cal-export-btn" onClick={onExport} title={labels.exportCsv} aria-label={labels.exportCsv}>
                        <IconRenderer path="material/get_app" color="var(--cal-accent)" />
                    </button>
                )}
                {showExportIcs && (
                    <button type="button" className="mustry-cal-nav-btn mustry-cal-export-btn mustry-cal-export-ics-btn" onClick={onExportIcs} title={labels.exportIcs} aria-label={labels.exportIcs}>
                        <IconRenderer path="material/event" color="var(--cal-accent)" />
                    </button>
                )}
                <button
                    type="button"
                    className={`mustry-cal-live${followNow ? ' mustry-cal-live--on' : ''}`}
                    onClick={onToggleFollow}
                    aria-pressed={followNow}
                >
                    {followNow && <span className="mustry-cal-live-dot" aria-hidden="true" />}
                    {labels.followNow}
                </button>
                <button type="button" className="mustry-cal-nav-btn" onClick={onPrev} aria-label={labels.previous}>‹</button>
                <button type="button" className="mustry-cal-today" onClick={onToday}>{labels.today}</button>
                <button type="button" className="mustry-cal-nav-btn" onClick={onNext} aria-label={labels.next}>›</button>
            </div>
        </div>
    );
}
