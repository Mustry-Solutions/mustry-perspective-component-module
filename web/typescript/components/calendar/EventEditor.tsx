// Built-in new/edit-event editor (centered modal, portaled to document.body).
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { gapHintVars, intlFormat } from '../../shared/dateUtils';
import { fillLabel } from '../../shared/labels/common';
import { CalLabels, Category, Editor } from './calendarTypes';
import { BaseEventLookup, editorCalendarsAllow, editorGapWall, editorProblem } from './calendarEditorLogic';
import { CalendarDef, calendarOf, safeEventUrl, writableCalendars } from './calendarLogic';
import { UNCATEGORIZED_COLOR } from '../../shared/eventStyle';

interface EventEditorProps {
    editor: Editor;
    categories: Category[];
    calendars: CalendarDef[];   // data.calendars ([] = no calendar field); only the writable ones are offered
    timezone: string;   // display zone; shown as a hint since datetime-local is browser-local
    baseEventById: BaseEventLookup;   // a whole-series edit is checked on the series' own date
    locale: string;     // for the weekly weekday initials
    labels: CalLabels;
    onUpdate: (patch: Partial<Editor>) => void;
    onToggleAllDay: (allDay: boolean) => void;
    onCancel: () => void;
    onSave: () => void;
    onDelete: () => void;
}

export function EventEditor(props: EventEditorProps): React.ReactElement {
    const { editor: ed, categories, calendars, timezone, baseEventById, locale, labels, onUpdate, onToggleAllDay, onCancel, onSave, onDelete } = props;
    const dtType = ed.allDay ? 'date' : 'datetime-local';
    const isEdit = ed.id !== null;
    const problem = editorProblem(ed, timezone, baseEventById, calendars);   // non-null blocks Save
    const canDelete = editorCalendarsAllow(ed, calendars, false, baseEventById);
    const gapWall = problem === 'gap' ? editorGapWall(ed, timezone, baseEventById) : null;
    const selCat = (categories || []).find((c) => c.id === ed.category);
    const catColor = (selCat && selCat.color) || UNCATEGORIZED_COLOR;
    const link = safeEventUrl(ed.url);
    const writable = writableCalendars(calendars);
    const selCal = calendarOf(calendars, ed);
    // The chosen calendar stopped being writable while the editor was open (a
    // binding changed it): keep it in the select, disabled, so what it shows is
    // what Save would send, and Save stays off until another is picked.
    const lostCal = ed.calendarId && !writable.some((c) => c.id === ed.calendarId) ? ed.calendarId : '';

    // Recurrence UI state. Editing one occurrence of a series shows an apply-to choice;
    // the repeat rule is only editable when acting on the whole series (or a non-series event).
    const editingOccurrence = ed.seriesId !== null;
    const showRepeat = !editingOccurrence || ed.scope === 'series';
    // Localized weekday initials, Sunday-first to match rrule.byweekday (0=Sun..6=Sat).
    const wdFmt = intlFormat(locale, { weekday: 'narrow' });
    const WD: string[] = [];
    for (let i = 0; i < 7; i++) {
        WD.push(wdFmt.format(new Date(2024, 0, 7 + i)));   // 2024-01-07 is a Sunday
    }
    const unitLabel: { [k: string]: string } = {
        daily: labels.unitDays, weekly: labels.unitWeeks, monthly: labels.unitMonths, yearly: labels.unitYears
    };
    const toggleWd = (i: number): void => {
        const set = ed.repeatByweekday.slice();
        const at = set.indexOf(i);
        if (at >= 0) { set.splice(at, 1); } else { set.push(i); }
        onUpdate({ repeatByweekday: set });
    };
    return ReactDOM.createPortal(
        <div className="mustry-cal-editor-backdrop" onPointerDown={onCancel}>
            {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- a dialog: keeps presses off the backdrop, and Escape pressed inside closes it */}
            <div
                className="mustry-cal-editor"
                role="dialog"
                aria-modal="true"
                aria-label={isEdit ? labels.editEvent : labels.newEvent}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => { if (e.key === 'Escape') { onCancel(); } }}
            >
                <div className="mustry-cal-editor-head">{isEdit ? labels.editEvent : labels.newEvent}</div>
                {editingOccurrence && (
                    <div className="mustry-cal-editor-scope">
                        <label>
                            <input type="radio" checked={ed.scope === 'occurrence'} onChange={() => onUpdate({ scope: 'occurrence' })} />
                            <span>{labels.thisEvent}</span>
                        </label>
                        <label>
                            <input type="radio" checked={ed.scope === 'series'} onChange={() => onUpdate({ scope: 'series' })} />
                            <span>{labels.allEvents}</span>
                        </label>
                    </div>
                )}
                <label className="mustry-cal-editor-field">
                    <span>{labels.title}</span>
                    <input
                        type="text" autoFocus value={ed.title} placeholder={labels.eventTitle}
                        onChange={(e) => onUpdate({ title: e.target.value })}
                    />
                </label>
                <label className="mustry-cal-editor-check">
                    <input type="checkbox" checked={ed.allDay} onChange={(e) => onToggleAllDay(e.target.checked)} />
                    <span>{labels.allDay}</span>
                </label>
                <div className="mustry-cal-editor-row">
                    <label className="mustry-cal-editor-field">
                        <span>{labels.start}</span>
                        <input type={dtType} value={ed.start} onChange={(e) => onUpdate({ start: e.target.value })} />
                    </label>
                    <label className="mustry-cal-editor-field">
                        <span>{labels.end}</span>
                        <input type={dtType} value={ed.end} onChange={(e) => onUpdate({ end: e.target.value })} />
                    </label>
                </div>
                {!ed.allDay && timezone && (
                    <div className="mustry-cal-editor-tz">{labels.timesIn.replace('{tz}', timezone)}</div>
                )}
                {problem === 'range' && (
                    <div className="mustry-cal-editor-problem">{labels.invalidRange}</div>
                )}
                {problem === 'calendar' && (
                    <div className="mustry-cal-editor-problem">{labels.calendarReadOnly}</div>
                )}
                {problem === 'gap' && (
                    <div className="mustry-cal-editor-problem">
                        {gapWall ? fillLabel(labels.timeInGap, gapHintVars(gapWall, timezone, locale)) : labels.invalidRange}
                    </div>
                )}
                {showRepeat && (
                    <label className="mustry-cal-editor-field">
                        <span>{labels.repeat}</span>
                        <select
                            className="mustry-cal-editor-select"
                            value={ed.repeatFreq}
                            onChange={(e) => onUpdate({ repeatFreq: e.target.value as Editor['repeatFreq'] })}
                        >
                            <option value="">{labels.doesNotRepeat}</option>
                            <option value="daily">{labels.daily}</option>
                            <option value="weekly">{labels.weekly}</option>
                            <option value="monthly">{labels.monthly}</option>
                            <option value="yearly">{labels.yearly}</option>
                        </select>
                    </label>
                )}
                {showRepeat && ed.repeatFreq && (
                    <div className="mustry-cal-editor-repeat">
                        <div className="mustry-cal-editor-repeat-line">
                            <span>{labels.every}</span>
                            <input
                                type="number" min={1} className="mustry-cal-editor-num"
                                value={ed.repeatInterval}
                                onChange={(e) => onUpdate({ repeatInterval: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                            />
                            <span>{unitLabel[ed.repeatFreq]}</span>
                        </div>
                        {ed.repeatFreq === 'weekly' && (
                            <div className="mustry-cal-editor-weekdays">
                                {WD.map((lbl, i) => (
                                    <button
                                        type="button" key={i}
                                        className={'mustry-cal-wd' + (ed.repeatByweekday.indexOf(i) >= 0 ? ' mustry-cal-wd--on' : '')}
                                        onClick={() => toggleWd(i)}
                                    >{lbl}</button>
                                ))}
                            </div>
                        )}
                        <div className="mustry-cal-editor-ends">
                            <span className="mustry-cal-editor-ends-label">{labels.ends}</span>
                            <label>
                                <input type="radio" checked={ed.repeatEndMode === 'never'} onChange={() => onUpdate({ repeatEndMode: 'never' })} />
                                <span>{labels.never}</span>
                            </label>
                            <label>
                                <input type="radio" checked={ed.repeatEndMode === 'until'} onChange={() => onUpdate({ repeatEndMode: 'until' })} />
                                <span>{labels.on}</span>
                                <input
                                    type="date" className="mustry-cal-editor-ends-input" value={ed.repeatUntil}
                                    onChange={(e) => onUpdate({ repeatUntil: e.target.value, repeatEndMode: 'until' })}
                                />
                            </label>
                            <label>
                                <input type="radio" checked={ed.repeatEndMode === 'count'} onChange={() => onUpdate({ repeatEndMode: 'count' })} />
                                <span>{labels.after}</span>
                                <input
                                    type="number" min={1} className="mustry-cal-editor-num"
                                    value={ed.repeatCount}
                                    onChange={(e) => onUpdate({ repeatCount: Math.max(1, parseInt(e.target.value, 10) || 1), repeatEndMode: 'count' })}
                                />
                                <span>{labels.times}</span>
                            </label>
                        </div>
                    </div>
                )}
                {calendars.length > 0 && (
                    // Only writable calendars: a read-only one is never offered, and
                    // there is no "none" (an event on no calendar would be view-only).
                    <label className="mustry-cal-editor-field">
                        <span>{labels.calendar}</span>
                        <div className="mustry-cal-editor-catrow">
                            <span className="mustry-cal-editor-cat-dot" style={{ background: (selCal && selCal.color) || UNCATEGORIZED_COLOR }} />
                            <select
                                className="mustry-cal-editor-select mustry-cal-editor-calendar"
                                value={ed.calendarId}
                                onChange={(e) => onUpdate({ calendarId: e.target.value })}
                            >
                                {lostCal && (
                                    <option value={lostCal} disabled>{selCal ? selCal.name : lostCal}</option>
                                )}
                                {writable.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                    </label>
                )}
                {(categories || []).length > 0 && (
                    <label className="mustry-cal-editor-field">
                        <span>{labels.category}</span>
                        <div className="mustry-cal-editor-catrow">
                            {selCat && selCat.icon ? (
                                <span className="mustry-cal-editor-cat-icon">
                                    <IconRenderer path={selCat.icon} color={catColor} />
                                </span>
                            ) : (
                                <span className="mustry-cal-editor-cat-dot" style={{ background: catColor }} />
                            )}
                            <select
                                className="mustry-cal-editor-select"
                                value={ed.category}
                                onChange={(e) => onUpdate({ category: e.target.value })}
                            >
                                <option value="">{labels.none}</option>
                                {(categories || []).map((c) => (
                                    <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                            </select>
                        </div>
                    </label>
                )}
                <label className="mustry-cal-editor-field">
                    <span>{labels.location}</span>
                    <input type="text" value={ed.location} onChange={(e) => onUpdate({ location: e.target.value })} />
                </label>
                <div className="mustry-cal-editor-linkrow">
                    <label className="mustry-cal-editor-field">
                        <span>{labels.link}</span>
                        <input type="text" inputMode="url" value={ed.url} onChange={(e) => onUpdate({ url: e.target.value })} />
                    </label>
                    {link && (
                        <a
                            className="mustry-cal-editor-join" href={link} target="_blank" rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}   // the portal bubbles to the component root
                        >{labels.join}</a>
                    )}
                </div>
                <label className="mustry-cal-editor-field">
                    <span>{labels.notes}</span>
                    <textarea rows={2} value={ed.description} onChange={(e) => onUpdate({ description: e.target.value })} />
                </label>
                <div className="mustry-cal-editor-actions">
                    {isEdit && (
                        <button
                            type="button" className="mustry-cal-editor-btn mustry-cal-editor-btn--danger"
                            disabled={!canDelete} onClick={onDelete}
                        >{labels.delete}</button>
                    )}
                    <span className="mustry-cal-editor-actions-spacer" />
                    <button type="button" className="mustry-cal-editor-btn" onClick={onCancel}>{labels.cancel}</button>
                    <button
                        type="button" className="mustry-cal-editor-btn mustry-cal-editor-btn--primary"
                        disabled={problem !== null} onClick={onSave}
                    >{isEdit ? labels.save : labels.create}</button>
                </div>
            </div>
        </div>,
        document.body
    );
}
