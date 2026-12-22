// Double-click zoom and config.locked through the real PanZoomGestureController.
// Jest runs in node, so the viewport's DOM is a few fake elements: just enough
// tree for Element.closest(), and listener maps so a test can fire the native
// events attach() subscribes to.
import { PanZoomGestureController, PzGestureEnv } from '../panzoom/panZoomGestureController';
import { PzViewport } from '../panzoom/panZoomLogic';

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
    minZoom: 0.1, maxZoom: 8, zoomStep: 1.25, wheelZoom: true, doubleClickZoom: true, locked: false,
    contentW: 2000, contentH: 1200, viewportW: 800, viewportH: 600
};

function setup(over: Partial<PzGestureEnv> = {}): { gestures: PanZoomGestureController; applied: PzViewport[]; viewport: FakeEl } {
    const applied: PzViewport[] = [];
    windowListeners.clear();
    const vp: PzViewport = { zoom: 1, center: { x: 1000, y: 600 } };
    const gestures = new PanZoomGestureController({
        env: () => ({ ...env, ...over }),
        vp: () => vp,
        motionActive: () => false,
        apply: (next) => { applied.push(next); },
        springBack: () => {},
        glide: () => {}
    });
    const viewport = new FakeEl('mustry-pz-viewport');
    gestures.attach(viewport as unknown as HTMLElement);
    return { gestures, applied, viewport };
}

function dblclick(target: FakeEl): React.MouseEvent {
    return { target, clientX: 760, clientY: 40 } as unknown as React.MouseEvent;
}

beforeAll(() => {
    (globalThis as { window?: unknown }).window = {
        addEventListener(type: string, fn: (e: unknown) => void) {
            windowListeners.set(type, [...(windowListeners.get(type) || []), fn]);
        },
        removeEventListener() {}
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
