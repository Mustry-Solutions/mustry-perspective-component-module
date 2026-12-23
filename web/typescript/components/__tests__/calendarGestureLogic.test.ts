import {
    cellAt, colAtX, hasMoved, movePreview, resizePreview, isNoopResize, createPreview, commitDecision, GestureFlags,
    visibleSpan
} from '../calendar/calendarGestureLogic';
import { hourHeightPx, SLOT_PX } from '../calendar/calendarTypes';

describe('hourHeightPx (grid resolution)', () => {
    it('keeps the base height for coarse grids and grows so fine slots stay grabbable', () => {
        expect(hourHeightPx(60)).toBe(SLOT_PX);   // unchanged at 60 min
        expect(hourHeightPx(30)).toBe(SLOT_PX);   // 30-min slot = 21px, still fine
        expect(hourHeightPx(15)).toBe(56);        // 14px per 15-min slot
        expect(hourHeightPx(5)).toBe(168);        // 14px per 5-min slot (tall, scrollable)
    });
});

describe('colAtX', () => {
    const cols = [
        { day: 'mon', left: 0, right: 100 },
        { day: 'tue', left: 100, right: 200 },
        { day: 'wed', left: 200, right: 300 }
    ];
    it('finds the column containing x (left-inclusive, right-exclusive)', () => {
        expect(colAtX(cols, 0)!.day).toBe('mon');
        expect(colAtX(cols, 99)!.day).toBe('mon');
        expect(colAtX(cols, 100)!.day).toBe('tue');  // boundary belongs to the next column
        expect(colAtX(cols, 250)!.day).toBe('wed');
    });
    it('returns null outside every column', () => {
        expect(colAtX(cols, -1)).toBeNull();
        expect(colAtX(cols, 300)).toBeNull();
        expect(colAtX([], 50)).toBeNull();
    });
});

describe('cellAt (month-cell 2D hit-testing)', () => {
    const cells = [
        { day: '2026-07-06', left: 0, right: 100, top: 0, bottom: 80 },
        { day: '2026-07-07', left: 100, right: 200, top: 0, bottom: 80 },
        { day: '2026-07-13', left: 0, right: 100, top: 80, bottom: 160 }
    ];
    it('finds the cell containing the point (left/top-inclusive, right/bottom-exclusive)', () => {
        expect(cellAt(cells, 50, 40)!.day).toBe('2026-07-06');
        expect(cellAt(cells, 100, 0)!.day).toBe('2026-07-07');   // x boundary belongs to the next cell
        expect(cellAt(cells, 50, 80)!.day).toBe('2026-07-13');   // y boundary belongs to the next row
    });
    it('returns null outside every cell', () => {
        expect(cellAt(cells, 250, 40)).toBeNull();
        expect(cellAt(cells, 150, 120)).toBeNull();   // second row only has one cell
        expect(cellAt([], 50, 40)).toBeNull();
    });
});

describe('hasMoved', () => {
    it('is false within the threshold and true past it', () => {
        expect(hasMoved(0, 0)).toBe(false);
        expect(hasMoved(2, 2)).toBe(false);   // 4, not > 4
        expect(hasMoved(3, 2)).toBe(true);    // 5 > 4
        expect(hasMoved(-5, 0)).toBe(true);   // uses absolute values
    });
});

describe('movePreview', () => {
    it('shifts by the delta and preserves duration', () => {
        expect(movePreview(540, 60, 30, 0, 1440, 15)).toEqual({ startMin: 570, endMin: 630 });
    });
    it('clamps to the start of the day', () => {
        expect(movePreview(60, 60, -120, 0, 1440, 15)).toEqual({ startMin: 0, endMin: 60 });
    });
    it('clamps so the block stays inside the end of the day', () => {
        expect(movePreview(1380, 60, 120, 0, 1440, 15)).toEqual({ startMin: 1380, endMin: 1440 });
    });
    it('moves an event that runs past dayEndHour by the delta, no jump (#147)', () => {
        // window 06:00-18:00, event 17:00-20:00, +15 min -> 17:15-20:15 (was 15:00-18:00)
        expect(movePreview(1020, 180, 15, 360, 1080, 15)).toEqual({ startMin: 1035, endMin: 1215 });
    });
    it('moves an event that starts before dayStartHour by the delta, no jump', () => {
        // window 06:00-18:00, event 04:00-08:00, +15 min -> 04:15-08:15
        expect(movePreview(240, 240, 15, 360, 1080, 15)).toEqual({ startMin: 255, endMin: 495 });
    });
    it('keeps at least one slot of the block on the grid', () => {
        // window 08:00-18:00, a 60-min block dragged far below: one slot stays visible
        expect(movePreview(1000, 60, 200, 480, 1080, 15)).toEqual({ startMin: 1065, endMin: 1125 });
        expect(movePreview(600, 60, -500, 480, 1080, 15)).toEqual({ startMin: 435, endMin: 495 });
    });
});

describe('resizePreview (end edge)', () => {
    it('extends the end by the delta, keeping the start put', () => {
        expect(resizePreview('end', 540, 600, 30, 0, 1440, 15)).toEqual({ startMin: 540, endMin: 630 });
    });
    it('keeps a minimum duration (>= start + snap)', () => {
        expect(resizePreview('end', 540, 600, -120, 0, 1440, 15)).toEqual({ startMin: 540, endMin: 555 });
    });
    it('clamps the end to the end of the day', () => {
        expect(resizePreview('end', 540, 1400, 120, 0, 1440, 15)).toEqual({ startMin: 540, endMin: 1440 });
    });
    it('extends an end that is already past dayEndHour by the delta (#147)', () => {
        // window 06:00-18:00, event 17:00-20:00, +15 min on the end -> 20:15 (was cut to 18:00)
        expect(resizePreview('end', 1020, 1200, 15, 360, 1080, 15)).toEqual({ startMin: 1020, endMin: 1215 });
    });
    it('does not pull the end above the top of the grid', () => {
        // window 08:00-18:00, event 06:00-10:00: the end stops one slot below 08:00
        expect(resizePreview('end', 360, 600, -300, 480, 1080, 15)).toEqual({ startMin: 360, endMin: 495 });
    });
});

describe('resizePreview (start edge)', () => {
    it('moves the start by the delta, keeping the end put', () => {
        expect(resizePreview('start', 540, 600, -30, 0, 1440, 15)).toEqual({ startMin: 510, endMin: 600 });
    });
    it('keeps a minimum duration (<= end - snap)', () => {
        expect(resizePreview('start', 540, 600, 120, 0, 1440, 15)).toEqual({ startMin: 585, endMin: 600 });
    });
    it('clamps the start to the start of the day', () => {
        expect(resizePreview('start', 60, 600, -120, 0, 1440, 15)).toEqual({ startMin: 0, endMin: 600 });
    });
    it('moves the real start past dayStartHour by the delta', () => {
        // window 08:00-18:00, start 09:00 dragged up 2 h -> 07:00 (drawn from 08:00)
        expect(resizePreview('start', 540, 600, -120, 480, 1080, 15)).toEqual({ startMin: 420, endMin: 600 });
    });
    it('does not push the start below the bottom of the grid', () => {
        // window 06:00-18:00, event 16:00-20:00: the start stops one slot above 18:00
        expect(resizePreview('start', 960, 1200, 300, 360, 1080, 15)).toEqual({ startMin: 1065, endMin: 1200 });
    });
    it('a pre-snapped delta lands on grid positions (snapping matches the end edge)', () => {
        // the controller snaps deltaMin before calling; a 15-min delta stays 15-min aligned
        expect(resizePreview('start', 540, 600, -15, 0, 1440, 15)).toEqual({ startMin: 525, endMin: 600 });
    });
});

describe('visibleSpan', () => {
    it('clamps the drawn part of a preview to the window', () => {
        // the 17:15-20:15 ghost of #147 draws 17:15-18:00 in a 06:00-18:00 grid
        expect(visibleSpan(1035, 1215, 360, 1080)).toEqual({ startMin: 1035, endMin: 1080 });
        expect(visibleSpan(255, 495, 360, 1080)).toEqual({ startMin: 360, endMin: 495 });
        expect(visibleSpan(540, 600, 360, 1080)).toEqual({ startMin: 540, endMin: 600 });
    });
});

describe('isNoopResize', () => {
    it('is true when the edge snapped back to the original times', () => {
        expect(isNoopResize(540, 600, 540, 600)).toBe(true);
    });
    it('is false when either edge changed', () => {
        expect(isNoopResize(540, 600, 525, 600)).toBe(false);   // start moved
        expect(isNoopResize(540, 600, 540, 630)).toBe(false);   // end moved
    });
});

describe('createPreview', () => {
    it('orders the anchor and current pointer', () => {
        expect(createPreview(600, 720, 15)).toEqual({ startMin: 600, endMin: 720 });
        expect(createPreview(720, 600, 15)).toEqual({ startMin: 600, endMin: 720 });
    });
    it('enforces a minimum length on a near-zero drag', () => {
        expect(createPreview(600, 605, 15)).toEqual({ startMin: 600, endMin: 615 });
        expect(createPreview(600, 600, 15)).toEqual({ startMin: 600, endMin: 615 });
    });
});

describe('commitDecision', () => {
    const f = (o: Partial<GestureFlags> = {}): GestureFlags =>
        ({ editable: false, selectable: false, useEditor: false, useEditorForEdit: false, ...o });

    it('move: a real drag commits a move only when editable', () => {
        expect(commitDecision('move', true, true, f({ editable: true }))).toBe('move');
        // not editable -> treated as a click
        expect(commitDecision('move', true, true, f({ editable: false }))).toBe('eventClick');
    });
    it('move: a plain click opens the editor or fires onEventClick', () => {
        expect(commitDecision('move', false, false, f({ editable: true, useEditorForEdit: true }))).toBe('editEvent');
        expect(commitDecision('move', false, false, f({ editable: true }))).toBe('eventClick');
    });
    it('resize: only commits when actually dragged', () => {
        expect(commitDecision('resize', true, true, f({ editable: true }))).toBe('resize');
        expect(commitDecision('resize', false, true, f({ editable: true }))).toBe('none');
        expect(commitDecision('resize', true, false, f({ editable: true }))).toBe('none');
        // A non-editable event (a read-only calendar, #272) never commits a resize.
        expect(commitDecision('resize', true, true, f({ editable: false }))).toBe('none');
    });
    it('create: a dragged range selects (or opens the editor when built-in)', () => {
        expect(commitDecision('create', true, true, f({ selectable: true }))).toBe('select');
        expect(commitDecision('create', true, true, f({ selectable: true, useEditor: true }))).toBe('selectEditor');
        // dragged but not selectable -> falls through to the click handling
        expect(commitDecision('create', true, true, f({ selectable: false }))).toBe('dateClick');
    });
    it('create: a plain click opens the create editor or fires onDateClick', () => {
        expect(commitDecision('create', false, false, f({ useEditor: true }))).toBe('createEditor');
        expect(commitDecision('create', false, false, f())).toBe('dateClick');
    });
});
