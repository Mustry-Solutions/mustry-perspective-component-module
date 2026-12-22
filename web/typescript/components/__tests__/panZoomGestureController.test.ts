// Double-click zoom, box zoom and config.locked through the real PanZoomGestureController.
// Jest runs in node, so the viewport's DOM is a few fake elements: just enough
// tree for Element.closest(), and listener maps so a test can fire the native
// events attach() subscribes to.
import { PanZoomGestureController, PzGestureEnv } from '../panzoom/panZoomGestureController';
import { PzRect, PzViewport } from '../panzoom/panZoomLogic';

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
    readonly classList = { add(): void {}, remove(): void {} };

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
}

function setup(over: Partial<PzGestureEnv> = {}): Setup {
    const applied: PzViewport[] = [];
    const boxed: PzViewport[] = [];
    const previews: Array<PzRect | null> = [];
    windowListeners.clear();
    const vp: PzViewport = { zoom: 1, center: { x: 1000, y: 600 } };
    const gestures = new PanZoomGestureController({
        env: () => ({ ...env, ...over }),
        vp: () => vp,
        motionActive: () => false,
        apply: (next) => { applied.push(next); },
        springBack: () => {},
        glide: () => {},
        boxPreview: (rect) => { previews.push(rect); },
        boxZoom: (target) => { boxed.push(target); }
    });
    const viewport = new FakeEl('mustry-pz-viewport');
    gestures.attach(viewport as unknown as HTMLElement);
    return { gestures, applied, viewport, boxed, previews };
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
        const { gestures, applied, viewport } = setup();
        const content = new FakeEl('mustry-pz-content', viewport);
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', content)));
        expect(applied).toHaveLength(1);
        expect(applied[0].zoom).toBeCloseTo(1.25 * 1.25, 5);
    });

    it('zooms in when the empty viewport around the content is double-clicked', () => {
        const { gestures, applied, viewport } = setup();
        gestures.doubleClick(dblclick(viewport));
        expect(applied).toHaveLength(1);
    });

    it('ignores a double-click on the zoom out button', () => {
        const { gestures, applied, viewport } = setup();
        const controls = new FakeEl('mustry-pz-controls', viewport);
        gestures.doubleClick(dblclick(new FakeEl('', controls)));
        expect(applied).toHaveLength(0);
    });

    it('leaves a double-click inside a nested Pan & Zoom to the inner one', () => {
        const { gestures, applied, viewport } = setup();
        const content = new FakeEl('mustry-pz-content', viewport);
        const inner = new FakeEl('mustry-pz-viewport', new FakeEl('mustry-panzoom', content));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-controls', inner)));
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', new FakeEl('mustry-pz-content', inner))));
        expect(applied).toHaveLength(0);
    });

    it('ignores a double-click on the minimap, the POI list and an edge indicator', () => {
        const { gestures, applied, viewport } = setup();
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-minimap', viewport)));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-poi-select', viewport)));
        gestures.doubleClick(dblclick(new FakeEl('mustry-pz-indicator', viewport)));
        expect(applied).toHaveLength(0);
    });
});

/** A mouse drag of 80px to the right through the native listeners, then the
 *  click the browser sends on release. Returns whether that click was swallowed. */
function dragThenClick(gestures: PanZoomGestureController, viewport: FakeEl): boolean {
    const at = (x: number, t: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300, timeStamp: t, type: '' });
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
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300, timeStamp: 0, type: '' };
    viewport.fire('pointerdown', {});
    gestures.pointerDown(at as unknown as React.PointerEvent);
    (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...at, type: 'pointerup' }));
    let swallowed = false;
    viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
    return swallowed;
}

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
        const { gestures, applied, viewport } = setup({ locked: true });
        gestures.doubleClick(dblclick(new FakeEl('some-view-child', new FakeEl('mustry-pz-content', viewport))));
        expect(applied).toHaveLength(0);
    });

    it('a lock that arrives with one finger down stops the second finger from pinching', () => {
        const over: Partial<PzGestureEnv> = {};
        const { gestures, applied, viewport } = setup(over);
        const touch = (id: number, x: number) => ({ pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: 300, timeStamp: 0, type: '' });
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
    escape?: boolean;      // press Escape before releasing
}

/** A press at `from`, moves to `to`, a release there and the click the browser
 *  sends after it. Returns whether that click was swallowed. */
function drag(gestures: PanZoomGestureController, viewport: FakeEl, from: [number, number], to: [number, number],
              o: DragOpts = {}): { swallowed: boolean; escapeStopped: boolean } {
    const at = (x: number, y: number, t: number) => ({
        pointerId: 1, pointerType: o.pointerType || 'mouse', button: 0, shiftKey: o.shiftKey ?? true,
        clientX: x, clientY: y, timeStamp: t, type: ''
    });
    viewport.fire('pointerdown', {});
    gestures.pointerDown(at(from[0], from[1], 0) as unknown as React.PointerEvent);
    for (let i = 1; i <= 4; i++) {
        const x = from[0] + ((to[0] - from[0]) * i) / 4, y = from[1] + ((to[1] - from[1]) * i) / 4;
        viewport.fire('pointermove', at(x, y, i * 100));
    }
    let escapeStopped = false;
    if (o.escape) {
        (windowListeners.get('keydown') || []).forEach((fn) => fn({
            key: 'Escape', stopPropagation() { escapeStopped = true; }, preventDefault() {}
        }));
    }
    (windowListeners.get('pointerup') || []).forEach((fn) => fn({ ...at(to[0], to[1], 900), type: 'pointerup' }));
    let swallowed = false;
    viewport.fire('click', { stopPropagation() { swallowed = true; }, preventDefault() {} });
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
        const { swallowed, escapeStopped } = drag(gestures, viewport, [200, 150], [400, 300], { escape: true });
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
});
