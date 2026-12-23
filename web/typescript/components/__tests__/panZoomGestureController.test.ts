// Double-click zoom, box zoom and config.locked through the real PanZoomGestureController.
// Jest runs in node, so the viewport's DOM is a few fake elements: just enough
// tree for Element.closest(), and listener maps so a test can fire the native
// events attach() subscribes to.
import { PanZoomGestureController, PzGestureEnv } from '../panzoom/panZoomGestureController';
import { PzPoi, PzRect, PzViewport } from '../panzoom/panZoomLogic';
import * as React from 'react';
import { PoiOverlays } from '../panzoom/PoiOverlays';
import { EN_PZ_LABELS } from '../../shared/labels/panzoom';

class FakeEl {
    constructor(readonly className: string, readonly parentElement: FakeEl | null = null) {}

    closest(selector: string): FakeEl | null {
        const wanted = selector.split(',').map((s) => s.trim().replace(/^\./, ''));
        const own = this.className.split(' ');
        if (wanted.some((c) => own.includes(c))) {
            return this;
        }
        return this.parentElement ? this.parentElement.closest(selector) : null;
    }

    readonly listeners = new Map<string, Array<(e: unknown) => void>>();
    readonly classes = new Set<string>();
    readonly classList = {
        add: (c: string): void => { this.classes.add(c); },
        remove: (c: string): void => { this.classes.delete(c); }
    };

    addEventListener(type: string, fn: (e: unknown) => void): void {
        this.listeners.set(type, [...(this.listeners.get(type) || []), fn]);
    }
    removeEventListener(type: string, fn: (e: unknown) => void): void {
        this.listeners.set(type, (this.listeners.get(type) || []).filter((f) => f !== fn));
    }
    fire(type: string, e: unknown): void {
        (this.listeners.get(type) || []).forEach((fn) => fn(e));
    }
    setPointerCapture(): void {}
    getBoundingClientRect(): { left: number; top: number } {
        return { left: 0, top: 0 };
    }
}

const windowListeners = new Map<string, Array<(e: unknown) => void>>();

const env: PzGestureEnv = {
    minZoom: 0.1, maxZoom: 8, zoomStep: 1.25, wheelZoom: true, doubleClickZoom: true, boxZoom: true, locked: false,
    contentW: 2000, contentH: 1200, viewportW: 800, viewportH: 600
};

interface Setup {
    gestures: PanZoomGestureController;
    applied: PzViewport[];
    viewport: FakeEl;
    boxed: PzViewport[];               // box zooms handed to the host to fly to
    previews: Array<PzRect | null>;    // rectangles drawn, null = removed
    jumped: PzViewport[];              // discrete moves (double-click), recorded in history by the host
}

function setup(over: Partial<PzGestureEnv> = {}, motion = false): Setup {
    const applied: PzViewport[] = [];
    const boxed: PzViewport[] = [];
    const previews: Array<PzRect | null> = [];
    const jumped: PzViewport[] = [];
    windowListeners.clear();
    const vp: PzViewport = { zoom: 1, center: { x: 1000, y: 600 } };
    const gestures = new PanZoomGestureController({
        env: () => ({ ...env, ...over }),
        vp: () => vp,
        motionActive: () => motion,
        apply: (next) => { applied.push(next); },
        springBack: () => {},
        glide: () => {},
        boxPreview: (rect) => { previews.push(rect); },
        boxZoom: (target) => { boxed.push(target); },
        jump: (next) => { jumped.push(next); }
    });
    const viewport = new FakeEl('mustry-pz-viewport');
    gestures.attach(viewport as unknown as HTMLElement);
    return { gestures, applied, viewport, boxed, previews, jumped };
}

function dblclick(target: FakeEl): React.MouseEvent {
    return { target, clientX: 760, clientY: 40 } as unknown as React.MouseEvent;
}

beforeAll(() => {
    (globalThis as { window?: unknown }).window = {
        addEventListener(type: string, fn: (e: unknown) => void) {
            windowListeners.set(type, [...(windowListeners.get(type) || []), fn]);
        },
        removeEventListener(type: string, fn: (e: unknown) => void) {
            windowListeners.set(type, (windowListeners.get(type) || []).filter((f) => f !== fn));
        }
    };
});

afterAll(() => {
    delete (globalThis as { window?: unknown }).window;
});

describe('PanZoomGestureController.doubleClick', () => {
    it('zooms in when the embedded content is double-clicked', () => {
        const { gestures, applied, jumped, viewport } = setup();
        const content = new FakeEl('mustry-pz-content', viewport);
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', content)));
        expect(jumped).toHaveLength(1);
        expect(jumped[0].zoom).toBeCloseTo(1.25 * 1.25, 5);
        expect(applied).toHaveLength(0);   // a jump, not a plain move: it lands in history
    });

    it('zooms in when the empty viewport around the content is double-clicked', () => {
        const { gestures, jumped, viewport } = setup();
        gestures.doubleClick(dblclick(viewport));
        expect(jumped).toHaveLength(1);
    });

    it('ignores a double-click on the zoom out button', () => {
        const { gestures, jumped, viewport } = setup();
        const controls = new FakeEl('mustry-pz-controls', viewport);
        gestures.doubleClick(dblclick(new FakeEl('', controls)));
        expect(jumped).toHaveLength(0);
    });

    it('leaves a double-click inside a nested Pan & Zoom to the inner one', () => {
        const { gestures, jumped, viewport } = setup();
        const content = new FakeEl('mustry-pz-content', viewport);
        const inner = new FakeEl('mustry-pz-viewport', new FakeEl('mustry-panzoom', content));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-controls', inner)));
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', new FakeEl('mustry-pz-content', inner))));
        expect(jumped).toHaveLength(0);
    });

    it('ignores a double-click on the minimap, the POI list and an edge indicator', () => {
        const { gestures, jumped, viewport } = setup();
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-minimap', viewport)));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-poi-select', viewport)));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-indicator', viewport)));
        expect(jumped).toHaveLength(0);
    });
});

/** A mouse drag of 80px to the right through the native listeners, then the
 *  click the browser sends on release. Returns whether that click was swallowed. */
function dragThenClick(gestures: PanZoomGestureController, viewport: FakeEl): boolean {
    const at = (x: number, t: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, target: viewport, clientX: x, clientY: 300, timeStamp: t, type: '' });
    viewport.fire('pointerdown', {});
    gestures.pointerDown(at(400, 0) as unknown as React.PointerEvent);
    [420, 440, 460, 480].forEach((x, i) => viewport.fire('pointermove', at(x, 400 + i * 100)));
    (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...at(480, 900), type: 'pointerup' }));
    let swallowed = false;
    viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
    return swallowed;
}

/** A press and release without moving: a click on the embedded view. */
function clickInPlace(gestures: PanZoomGestureController, viewport: FakeEl): boolean {
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, target: viewport, clientX: 400, clientY: 300, timeStamp: 0, type: '' };
    viewport.fire('pointerdown', {});
    gestures.pointerDown(at as unknown as React.PointerEvent);
    (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...at, type: 'pointerup' }));
    let swallowed = false;
    viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
    return swallowed;
}

describe('PanZoomGestureController and viewport history', () => {
    it('a drag pans through apply and never records a history entry', () => {
        const { gestures, applied, jumped, viewport } = setup();
        dragThenClick(gestures, viewport);
        expect(applied.length).toBeGreaterThan(0);
        expect(jumped).toHaveLength(0);
    });

    it('a wheel tick zooms through apply and never records a history entry', () => {
        const { applied, jumped, viewport } = setup();
        viewport.fire('wheel', { deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300, preventDefault() {} });
        expect(applied).toHaveLength(1);
        expect(jumped).toHaveLength(0);
    });
});

describe('PanZoomGestureController: a press during a flight', () => {
    const press = (gestures: PanZoomGestureController, target: FakeEl): void => {
        gestures.pointerDown({ pointerId: 1, pointerType: 'mouse', button: 0, target, clientX: 760, clientY: 40, timeStamp: 0, type: '' } as unknown as React.PointerEvent);
    };

    it('on the content freezes the view where it is', () => {
        const { gestures, applied, viewport } = setup({}, true);
        press(gestures, new FakeEl('some-view-child', new FakeEl('mustry-pz-content', viewport)));
        expect(applied).toHaveLength(1);
    });

    it('on a control button (Back during a Go-to flight) leaves the flight running', () => {
        const { gestures, applied, viewport } = setup({}, true);
        press(gestures, new FakeEl('mustry-pz-back', new FakeEl('mustry-pz-controls', viewport)));
        expect(applied).toHaveLength(0);
    });

    it('on an edge indicator leaves the flight running', () => {
        const { gestures, applied, viewport } = setup({}, true);
        press(gestures, new FakeEl('', new FakeEl('mustry-pz-indicator', viewport)));
        expect(applied).toHaveLength(0);
    });

    it('on any part of a grouped edge indicator (arrow, name, count) leaves the flight running', () => {
        // the fake DOM comes from what PoiOverlays renders, so new chip markup is covered
        const lead: PzPoi = { name: 'Pump 4', x: 0, y: 0, zoom: 0, flagged: true, priority: 4, color: '' };
        const overlays = PoiOverlays({
            pulses: [],
            edges: [{ poi: lead, index: 0, x: 0, y: 0, angle: 0, count: 3, paint: { fill: 'red', ink: 'black' } }],
            labels: EN_PZ_LABELS,
            onFly: () => {}
        });
        // every element of the chip, as [tag, class names from the chip down to it]
        const parts: Array<[string, string[]]> = [];
        const visit = (node: React.ReactNode, chain: string[]): void => {
            React.Children.forEach(node, (child) => {
                if (React.isValidElement(child)) {
                    const props = child.props as { className?: string; children?: React.ReactNode };
                    const own = [...chain, props.className || ''];
                    parts.push([String(child.type), own]);
                    visit(props.children, own);
                }
            });
        };
        visit((overlays.props as { children: React.ReactNode }).children, []);   // inside the fragment
        expect(parts.map(([tag]) => tag)).toEqual(['button', 'svg', 'path', 'span', 'b']);
        for (const [tag, chain] of parts) {
            const { gestures, applied, viewport } = setup({}, true);
            press(gestures, chain.reduce((parent, c) => new FakeEl(c, parent), viewport));
            expect([tag, applied]).toEqual([tag, []]);
        }
    });

    it("on a nested Pan & Zoom's controls is a press on this one's content", () => {
        const { gestures, applied, viewport } = setup({}, true);
        const inner = new FakeEl('mustry-pz-viewport', new FakeEl('mustry-panzoom', new FakeEl('mustry-pz-content', viewport)));
        press(gestures, new FakeEl('', new FakeEl('mustry-pz-controls', inner)));
        expect(applied).toHaveLength(1);
    });
});

describe('PanZoomGestureController with config.locked', () => {
    it('unlocked: a drag pans and swallows the release click', () => {
        const { gestures, applied, viewport } = setup();
        expect(dragThenClick(gestures, viewport)).toBe(true);
        expect(applied.length).toBeGreaterThan(0);
    });

    it('locked: a drag does not pan and its click reaches the embedded view', () => {
        const { gestures, applied, viewport } = setup({ locked: true });
        expect(dragThenClick(gestures, viewport)).toBe(false);
        expect(applied).toHaveLength(0);
    });

    it('locked: a click in place reaches the embedded view', () => {
        const { gestures, applied, viewport } = setup({ locked: true });
        expect(clickInPlace(gestures, viewport)).toBe(false);
        expect(applied).toHaveLength(0);
    });

    it('locked: the wheel neither zooms nor blocks page scrolling', () => {
        const { applied, viewport } = setup({ locked: true });
        let prevented = false;
        viewport.fire('wheel', { deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300, preventDefault() { prevented = true; } });
        expect(applied).toHaveLength(0);
        expect(prevented).toBe(false);
    });

    it('locked: double-click does not zoom', () => {
        const { gestures, applied, jumped, viewport } = setup({ locked: true });
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', new FakeEl('mustry-pz-content', viewport))));
        expect(applied).toHaveLength(0);
        expect(jumped).toHaveLength(0);
    });

    it('a lock that arrives with one finger down stops the second finger from pinching', () => {
        const over: Partial<PzGestureEnv> = {};
        const { gestures, applied, viewport } = setup(over);
        const touch = (id: number, x: number) => ({ pointerId: id, pointerType: 'touch', button: 0, target: viewport, clientX: x, clientY: 300, timeStamp: 0, type: '' });
        gestures.pointerDown(touch(1, 300) as unknown as React.PointerEvent);   // unlocked: tracked
        over.locked = true;
        gestures.pointerDown(touch(2, 500) as unknown as React.PointerEvent);
        viewport.fire('pointermove', touch(2, 700));
        expect(applied).toHaveLength(0);
    });
});

interface DragOpts {
    shiftKey?: boolean;
    pointerType?: string;
    target?: FakeEl;                       // what was pressed; the viewport itself by default
    escape?: 'early' | 'late';             // Escape below the drag threshold, or once the box is drawn
    release?: 'pointerup' | 'pointercancel' | 'none';   // 'none': the release is lost
}

/** A press at `from`, moves to `to`, a release there and the click the browser
 *  sends after it. Returns whether that click was swallowed and whether an
 *  Escape was stopped. */
function drag(gestures: PanZoomGestureController, viewport: FakeEl, from: [number, number], to: [number, number],
              o: DragOpts = {}): { swallowed: boolean; escapeStopped: boolean } {
    const at = (x: number, y: number, t: number) => ({
        pointerId: 1, pointerType: o.pointerType || 'mouse', button: 0, buttons: 1, shiftKey: o.shiftKey ?? true,
        target: o.target || viewport, clientX: x, clientY: y, timeStamp: t, type: ''
    });
    let escapeStopped = false;
    const escape = (): void => (windowListeners.get('keydown') || []).forEach((fn) => fn({
        key: 'Escape', stopPropagation() { escapeStopped = true; }, preventDefault() {}
    }));
    viewport.fire('pointerdown', {});
    gestures.pointerDown(at(from[0], from[1], 0) as unknown as React.PointerEvent);
    if (o.escape === 'early') {
        viewport.fire('pointermove', at(from[0] + 2, from[1] + 1, 50));   // under the threshold
        escape();
    }
    for (let i = 1; i <= 4; i++) {
        const x = from[0] + ((to[0] - from[0]) * i) / 4, y = from[1] + ((to[1] - from[1]) * i) / 4;
        viewport.fire('pointermove', at(x, y, i * 100));
    }
    if (o.escape === 'late') {
        escape();
    }
    const release = o.release || 'pointerup';
    if (release === 'none') {
        return { swallowed: false, escapeStopped };
    }
    (windowListeners.get(release) || []).forEach((fn) => fn({ ...at(to[0], to[1], 900), type: release }));
    let swallowed = false;
    if (release === 'pointerup') {
        viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
    }
    return { swallowed, escapeStopped };
}

describe('PanZoomGestureController box zoom', () => {
    it('a shift + mouse drag draws a rectangle and hands its fit to the host, without panning', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        // a 200x150 box (the viewport's 4:3 shape) whose center is (300, 225)
        const { swallowed } = drag(gestures, viewport, [200, 150], [400, 300]);
        expect(applied).toHaveLength(0);
        expect(previews[previews.length - 2]).toEqual({ x: 200, y: 150, w: 200, h: 150 });
        expect(previews[previews.length - 1]).toBeNull();   // removed on release
        expect(boxed).toHaveLength(1);
        // zoom 1 -> 4; the content point under the box center (viewport 400,300 is
        // content 1000,600) becomes the new center
        expect(boxed[0].zoom).toBeCloseTo(4, 6);
        expect(boxed[0].center.x).toBeCloseTo(900, 6);
        expect(boxed[0].center.y).toBeCloseTo(525, 6);
        expect(swallowed).toBe(true);   // the drag's own click never reaches the embedded view
    });

    it('a plain drag still pans', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        drag(gestures, viewport, [200, 150], [400, 300], { shiftKey: false });
        expect(applied.length).toBeGreaterThan(0);
        expect(boxed).toHaveLength(0);
        expect(previews).toHaveLength(0);
    });

    it('a shift-click without a drag reaches the embedded view', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        const { swallowed } = drag(gestures, viewport, [200, 150], [203, 152]);
        expect(swallowed).toBe(false);
        expect(boxed).toHaveLength(0);
        expect(previews).toHaveLength(0);
        expect(applied).toHaveLength(0);
    });

    it('Escape during the drag cancels: the rectangle goes, nothing zooms, the click is still swallowed', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        const { swallowed, escapeStopped } = drag(gestures, viewport, [200, 150], [400, 300], { escape: 'late' });
        expect(boxed).toHaveLength(0);
        expect(applied).toHaveLength(0);
        expect(previews[previews.length - 1]).toBeNull();
        expect(escapeStopped).toBe(true);   // the Escape was ours, not a popup's
        expect(swallowed).toBe(true);
    });

    it('a tiny rectangle (past the drag threshold) cancels', () => {
        const { gestures, viewport, boxed, previews } = setup();
        const { swallowed } = drag(gestures, viewport, [200, 150], [208, 154]);
        expect(previews.length).toBeGreaterThan(0);   // it was drawn
        expect(boxed).toHaveLength(0);
        expect(swallowed).toBe(true);
    });

    it('the next plain drag pans again after a box zoom', () => {
        const { gestures, applied, viewport, boxed } = setup();
        drag(gestures, viewport, [200, 150], [400, 300]);
        drag(gestures, viewport, [200, 150], [400, 300], { shiftKey: false });
        expect(boxed).toHaveLength(1);
        expect(applied.length).toBeGreaterThan(0);
    });

    it('config.zoom.box false: a shift + drag pans', () => {
        const { gestures, applied, viewport, boxed, previews } = setup({ boxZoom: false });
        drag(gestures, viewport, [200, 150], [400, 300]);
        expect(boxed).toHaveLength(0);
        expect(previews).toHaveLength(0);
        expect(applied.length).toBeGreaterThan(0);
    });

    it('locked: a shift + drag does nothing and its click reaches the embedded view', () => {
        const { gestures, applied, viewport, boxed, previews } = setup({ locked: true });
        const { swallowed } = drag(gestures, viewport, [200, 150], [400, 300]);
        expect(boxed).toHaveLength(0);
        expect(previews).toHaveLength(0);
        expect(applied).toHaveLength(0);
        expect(swallowed).toBe(false);
    });

    it('touch and pen never draw a rectangle, even with shift held: they pan', () => {
        ['touch', 'pen'].forEach((pointerType) => {
            const { gestures, applied, viewport, boxed, previews } = setup();
            drag(gestures, viewport, [200, 150], [400, 300], { pointerType });
            expect(boxed).toHaveLength(0);
            expect(previews).toHaveLength(0);
            expect(applied.length).toBeGreaterThan(0);
        });
    });

    it('Escape below the drag threshold is left alone and the press acts like a plain one', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        const { swallowed, escapeStopped } = drag(gestures, viewport, [200, 150], [400, 300], { escape: 'early' });
        expect(escapeStopped).toBe(false);   // it may be meant for a popup
        expect(previews).toHaveLength(0);
        expect(viewport.classes.has('mustry-pz-boxing')).toBe(false);
        expect(boxed).toHaveLength(0);
        expect(applied).toHaveLength(0);
        expect(swallowed).toBe(false);
    });

    it('a second pointer during a box is ignored', () => {
        const { gestures, applied, viewport, boxed } = setup();
        const mouse = (x: number, y: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, shiftKey: true, target: viewport, clientX: x, clientY: y, timeStamp: 0, type: '' });
        const touch = (x: number) => ({ pointerId: 7, pointerType: 'touch', button: 0, buttons: 1, target: viewport, clientX: x, clientY: 300, timeStamp: 0, type: '' });
        gestures.pointerDown(mouse(200, 150) as unknown as React.PointerEvent);
        viewport.fire('pointermove', mouse(300, 225));
        gestures.pointerDown(touch(500) as unknown as React.PointerEvent);
        viewport.fire('pointermove', touch(650));
        (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...touch(650), type: 'pointerup' }));
        expect(applied).toHaveLength(0);
        viewport.fire('pointermove', mouse(400, 300));
        (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...mouse(400, 300), type: 'pointerup' }));
        expect(boxed).toHaveLength(1);
    });

    it('a pointercancel release zooms nowhere and swallows nothing', () => {
        const { gestures, viewport, boxed, previews } = setup();
        drag(gestures, viewport, [200, 150], [400, 300], { release: 'pointercancel' });
        expect(boxed).toHaveLength(0);
        expect(previews[previews.length - 1]).toBeNull();
        let swallowed = false;
        viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
        expect(swallowed).toBe(false);
    });

    it('a running fly freezes where it is when a box starts', () => {
        const { gestures, applied, viewport } = setup({}, true);
        drag(gestures, viewport, [200, 150], [400, 300]);
        expect(applied).toEqual([{ zoom: 1, center: { x: 1000, y: 600 } }]);
    });

    it('a box whose release was lost is dropped by the next press, which pans', () => {
        const { gestures, applied, viewport, boxed, previews } = setup();
        drag(gestures, viewport, [200, 150], [400, 300], { release: 'none' });
        const { swallowed } = drag(gestures, viewport, [200, 150], [400, 300], { shiftKey: false });
        expect(boxed).toHaveLength(0);
        expect(applied.length).toBeGreaterThan(0);
        expect(previews[previews.length - 1]).toBeNull();
        expect(swallowed).toBe(true);   // the pan's own click
    });

    it('a move with no button held ends a box whose release was lost', () => {
        const { gestures, viewport, boxed, previews } = setup();
        drag(gestures, viewport, [200, 150], [400, 300], { release: 'none' });
        const free = { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 450, clientY: 320, timeStamp: 0, type: '' };
        viewport.fire('pointermove', free);
        expect(previews[previews.length - 1]).toBeNull();
        expect(viewport.classes.has('mustry-pz-boxing')).toBe(false);
        (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...free, type: 'pointerup' }));
        expect(boxed).toHaveLength(0);
    });

    it('a shift + drag inside a nested Pan & Zoom draws no box in this one', () => {
        const { gestures, viewport, boxed, previews } = setup();
        const inner = new FakeEl('mustry-pz-viewport', new FakeEl('mustry-pz-content', viewport));
        drag(gestures, viewport, [200, 150], [400, 300], { target: new FakeEl('some-view-child', inner) });
        expect(previews).toHaveLength(0);
        expect(boxed).toHaveLength(0);
    });
});
