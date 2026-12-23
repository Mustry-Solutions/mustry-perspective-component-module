/**
 * @jest-environment jsdom
 */
// The zoom step and the history of the real PanZoomView on real React (react-dom
// in jsdom), so React itself picks the lifecycles it calls: a class with
// getDerivedStateFromProps never gets componentWillReceiveProps, which
// panZoomView.test.ts would not notice because it calls them by hand. The
// operator acts through DOM events. perspective-client is a virtual mock (it
// ships only a hashed browser bundle): its Component is React's, and its View
// renders nothing but records the params it gets, which is what the embedded
// view hears. A props write lands in the tree at once and comes back as a
// re-render a moment later, the way PropertyTree notifies.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { ComponentProps } from '@inductiveautomation/perspective-client';
import { PanZoomView } from '../panzoom/PanZoomView';
import { PanZoomProps, mapPanZoomProps } from '../panzoom/panZoomProps';
import { propertyTreeReader, propertyTreeStore } from './_stubReader';

interface MockViewProps {
    resourcePath: string;
    params: Record<string, unknown>;
    onViewSizeChange(size: { width: number; height: number }): void;
}
/** Every render of the embedded view, in order. */
const mockViewRenders: MockViewProps[] = [];

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component,
    View: (p: MockViewProps) => {
        mockViewRenders.push(p);
        return null;
    }
}), { virtual: true });

type Tree = Record<string, unknown>;

const LEVELS = [1.1, 1.3];   // fit (1/3) is step 0, Tank 101 (1.2) step 1, 1.5 and up step 2
const POIS = [
    { name: 'Tank 101', x: 330, y: 360, zoom: 1.2 },
    { name: 'Mixer 1', x: 1150, y: 360, zoom: 1.2 }
];

let container: HTMLDivElement;
let tree: Tree;
let writes: Array<[string, unknown]>;
let rerenderDue = false;

function element(): React.ReactElement {
    const store = {
        read: (path?: string, d?: unknown) => propertyTreeStore(tree).read(path, d),
        write: (key: string, value: unknown): void => {
            writes.push([key, value]);
            // like PropertyTree: writing the value already there notifies nobody
            if (JSON.stringify(propertyTreeStore(tree).read(key)) === JSON.stringify(value)) {
                return;
            }
            const next = JSON.parse(JSON.stringify(tree)) as Tree;
            propertyTreeStore(next).write(key, value);
            tree = next;
            if (!rerenderDue) {
                rerenderDue = true;
                setTimeout(() => {
                    rerenderDue = false;
                    render();
                }, 0);
            }
        }
    };
    const props = {
        props: mapPanZoomProps(propertyTreeReader(tree)),
        store: { props: store, view: { mountPath: 'v' }, addressPath: [0], clientStore: {} },
        emit: (o: { classes: string[] }) => ({ className: o.classes.join(' ') })
    } as unknown as ComponentProps<PanZoomProps>;
    return React.createElement(PanZoomView, props);
}

let instance: PanZoomView;

function render(): void {
    instance = ReactDOM.render(element(), container) as unknown as PanZoomView;
}

/** The local position echo the component shows while it waits for its write:
 *  one left behind would hide later state changes. */
function draft(): unknown {
    return (instance.state as { draft: unknown }).draft;
}

/** A script, binding or sync partner changes the tree. */
function scriptWrite(patch: (t: Tree) => Tree): void {
    tree = patch(tree);
    render();
}

function mount(config: Tree = {}, extra: Tree = {}): void {
    writes = [];
    rerenderDue = false;   // a failed test may leave its re-render behind
    mockViewRenders.length = 0;
    tree = {
        config: {
            viewPath: 'Plant', contentWidth: 2400, contentHeight: 1500, zoomLevels: LEVELS,
            minimap: { show: false }, ...config
        },
        data: { pois: POIS },
        state: { zoom: 0, center: { x: 0, y: 0 }, target: '' },
        output: {},
        ...extra
    };
    render();
}

/** Let `ms` pass on the fake clock: animation frames, timers and re-renders. */
function advance(ms: number): void {
    for (let t = 0; t < ms; t += 16) {
        jest.advanceTimersByTime(16);
    }
}

/** The zoom step the embedded view was handed, one entry per change. */
function steps(from = 0): unknown[] {
    const out: unknown[] = [];
    mockViewRenders.slice(from).forEach((r) => {
        const s = r.params.zoomLevel;
        if (out.length === 0 || out[out.length - 1] !== s) {
            out.push(s);
        }
    });
    return out;
}

/** The step before `act`, then each one handed over during it. */
function stepsDuring(act: () => void): unknown[] {
    const from = Math.max(0, mockViewRenders.length - 1);
    act();
    return steps(from);
}

function transform(): string {
    return (container.querySelector('.mustry-pz-content') as HTMLElement).style.transform;
}

function viewport(): HTMLElement {
    return container.querySelector('.mustry-pz-viewport') as HTMLElement;
}

function button(cls: string): HTMLButtonElement {
    return container.querySelector(`button.${cls}`) as HTMLButtonElement;
}

function pickPoi(name: string): void {
    const select = container.querySelector('.mustry-pz-poi-select') as HTMLSelectElement;
    select.value = name;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

/** jsdom has no PointerEvent: a MouseEvent carrying the pointer fields reads the same to React. */
function pointer(type: string, target: EventTarget, init: { id: number; kind: string; x: number; y: number; shift?: boolean }): void {
    const e = new MouseEvent(type, {
        bubbles: true, cancelable: true, clientX: init.x, clientY: init.y,
        shiftKey: !!init.shift, button: 0, buttons: type === 'pointerup' ? 0 : 1
    });
    Object.defineProperty(e, 'pointerId', { value: init.id });
    Object.defineProperty(e, 'pointerType', { value: init.kind });
    target.dispatchEvent(e);
}

/** Two fingers 100 px apart about the middle spread to `to` px apart. */
function pinchTo(to: number): void {
    const el = viewport();
    pointer('pointerdown', el, { id: 1, kind: 'touch', x: 450, y: 250 });
    pointer('pointerdown', el, { id: 2, kind: 'touch', x: 550, y: 250 });
    for (let i = 1; i <= 10; i++) {
        const half = (50 + (to / 2 - 50) * i / 10);
        pointer('pointermove', el, { id: 1, kind: 'touch', x: 500 - half, y: 250 });
        pointer('pointermove', el, { id: 2, kind: 'touch', x: 500 + half, y: 250 });
        advance(16);
    }
}

function lift(): void {
    pointer('pointerup', window, { id: 1, kind: 'touch', x: 0, y: 250 });
    pointer('pointerup', window, { id: 2, kind: 'touch', x: 0, y: 250 });
    advance(1000);
}

function pinchOpen(): void {
    pinchTo(700);
    lift();
}

/** Mouse wheel ticks over the middle of the viewport, each one zoomStep in. */
function wheelIn(ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 500, clientY: 250, deltaY: -100 }));
        advance(16);
    }
}

let errors: jest.SpyInstance;

beforeEach(() => {
    jest.useFakeTimers();
    // jsdom lays nothing out: the viewport reports 1000 x 500
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('mustry-pz-viewport') ? 1000 : 0;
    });
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('mustry-pz-viewport') ? 500 : 0;
    });
    errors = jest.spyOn(console, 'error');
    container = document.createElement('div');
    document.body.appendChild(container);
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('PanZoomView on React: one lifecycle for prop changes', () => {
    it('has no getDerivedStateFromProps, so React calls componentWillReceiveProps, and warns about nothing', () => {
        expect((PanZoomView as unknown as { getDerivedStateFromProps?: unknown }).getDerivedStateFromProps).toBeUndefined();
        const cwrp = jest.spyOn(PanZoomView.prototype, 'UNSAFE_componentWillReceiveProps');
        mount();
        scriptWrite((t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: '' } }));
        expect(cwrp).toHaveBeenCalled();
        advance(1000);
        expect(errors).not.toHaveBeenCalled();
    });
});

describe('PanZoomView on React: zoom steps on the way', () => {
    it('holds the step back for the render before the viewport is measured, then sends the fit step', () => {
        mount();
        expect(steps()).toEqual([undefined, 0]);
    });

    it('a script or sync partner write flies through the steps it passes, never the destination\'s first', () => {
        mount();
        const before = transform();
        const sent = stepsDuring(() => {
            scriptWrite((t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: '' } }));
            // the render with the new props still shows where the operator was
            expect(transform()).toBe(before);
            advance(1000);
        });
        expect(sent).toEqual([0, 1, 2]);
        expect(writes.filter(([k]) => k.startsWith('state'))).toEqual([]);
    });

    it('zoom, center and target written together fly from the screen, not from the written position', () => {
        mount();
        const before = transform();
        const sent = stepsDuring(() => {
            scriptWrite((t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: 'Mixer 1' } }));
            expect(transform()).toBe(before);
            advance(1000);
        });
        // Mixer 1 is at 1.2: the 3 written beside it is never shown
        expect(sent).toEqual([0, 1]);
        expect((tree.state as Tree).zoom).toBe(1.2);
    });

    it('Back and Forward fly through the steps between, in order', () => {
        mount();
        expect(stepsDuring(() => {
            pickPoi('Tank 101');
            advance(1000);
        })).toEqual([0, 1]);
        expect(stepsDuring(() => {
            button('mustry-pz-back').click();
            advance(1000);
        })).toEqual([1, 0]);
        expect(stepsDuring(() => {
            button('mustry-pz-forward').click();
            advance(1000);
        })).toEqual([0, 1]);
    });

    it('a box zoom flies through the steps it passes', () => {
        mount();
        const el = viewport();
        const sent = stepsDuring(() => {
            pointer('pointerdown', el, { id: 1, kind: 'mouse', x: 400, y: 200, shift: true });
            pointer('pointermove', el, { id: 1, kind: 'mouse', x: 450, y: 225, shift: true });
            pointer('pointermove', el, { id: 1, kind: 'mouse', x: 500, y: 250, shift: true });
            pointer('pointerup', window, { id: 1, kind: 'mouse', x: 500, y: 250, shift: true });
            advance(1000);
        });
        expect(sent).toEqual([0, 1, 2]);
        expect((tree.state as Tree).zoom).toBeGreaterThan(1.3);
    });

    it('an alarm chip and a grouped chip fly through the steps they pass', () => {
        const alarms = [
            { name: 'Pump 3', x: 1900, y: 400, zoom: 1.5, flagged: true, priority: 'High' },
            { name: 'Pump 4', x: 2000, y: 400, zoom: 1.5, flagged: true, priority: 'Critical' },
            { name: 'Silo 2', x: 600, y: 1200, zoom: 1.2, flagged: true, priority: 'Low' }
        ];
        // home at 1 (step 0): the pumps share a chip off the right, Silo 2 has one off the bottom
        mount({ home: { x: 400, y: 400, zoom: 1 } }, { data: { pois: alarms } });
        const chip = (label: string): HTMLButtonElement => {
            const found = Array.from(container.querySelectorAll<HTMLButtonElement>('.mustry-pz-indicator'))
                .find((b) => b.getAttribute('aria-label') === label);
            if (!found) {
                throw new Error(`no chip "${label}"`);
            }
            return found;
        };
        expect(steps()).toEqual([undefined, 0]);
        expect(stepsDuring(() => {
            chip('Silo 2, priority Low').click();
            advance(1000);
        })).toEqual([0, 1]);
        button('mustry-pz-back').click();
        advance(1000);
        expect(stepsDuring(() => {
            chip('2 flagged, most urgent Pump 4, priority Critical').click();
            advance(1000);
        })).toEqual([0, 1, 2]);
    });

    it('a pinch changes the step, but not in locked mode, where it moves nothing', () => {
        mount();
        expect(stepsDuring(pinchOpen)).not.toEqual([0]);

        ReactDOM.unmountComponentAtNode(container);
        mount({ locked: true });
        const before = transform();
        expect(stepsDuring(pinchOpen)).toEqual([0]);
        expect(transform()).toBe(before);
        expect(writes.filter(([k]) => k.startsWith('state'))).toEqual([]);
    });

    it('a pinch resting just past a threshold keeps the step until the fingers lift', () => {
        mount({}, { state: { zoom: 1, center: { x: 1200, y: 750 }, target: '' } });
        expect(steps()).toEqual([undefined, 0]);
        // 1.111: 1% past the 1.1 threshold, inside the 3% band
        expect(stepsDuring(() => pinchTo(111.1))).toEqual([0]);
        expect(stepsDuring(lift)).toEqual([0, 1]);
    });
});

// Without a flight (flyToMs 0, or reduced motion) the view jumps, and the write
// reaches the props a moment later: the render in between must already show
// the destination.
describe('PanZoomView on React: zoom steps without a flight', () => {
    it('zoom, center and target written together go straight to the target\'s step', () => {
        mount({ flyToMs: 0 });
        const sent = stepsDuring(() => {
            scriptWrite((t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: 'Mixer 1' } }));
            advance(1000);
        });
        expect(sent).toEqual([0, 1]);
        expect((tree.state as Tree).zoom).toBe(1.2);
    });

    it('a POI picked while a wheel write is still waiting goes straight to the POI\'s step', () => {
        mount({ flyToMs: 0 });
        wheelIn(8);   // about 199%: step 2, its write waits 200 ms
        expect(steps()[steps().length - 1]).toBe(2);
        const sent = stepsDuring(() => {
            pickPoi('Tank 101');
            advance(1000);
        });
        expect(sent).toEqual([2, 1]);
        expect((tree.state as Tree).zoom).toBe(1.2);
    });

    it('leaves no draft behind once the write is back', () => {
        mount({ flyToMs: 0 });
        pickPoi('Tank 101');
        expect(draft()).not.toBeNull();
        advance(100);
        expect(draft()).toBeNull();
    });

    it('leaves no draft behind on a jump to where the state already is, which brings no new props', () => {
        mount({ flyToMs: 0 }, { state: { zoom: 1.2, center: { x: 1150, y: 360 }, target: '' } });
        const before = writes.length;
        pickPoi('Mixer 1');
        expect(writes.length).toBeGreaterThan(before);
        expect(draft()).toBeNull();
        expect(steps()).toEqual([undefined, 1]);
    });

    it('leaves no draft behind when config.viewPath changes before the write is back', () => {
        mount({ flyToMs: 0 });
        pickPoi('Tank 101');
        scriptWrite((t) => ({ ...t, config: { ...(t.config as Tree), viewPath: 'Warehouse' } }));
        advance(100);
        expect(draft()).toBeNull();
    });

    it('leaves no draft behind when a script moves the view before the write is back', () => {
        mount({ flyToMs: 0 });
        pickPoi('Tank 101');
        scriptWrite((t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: '' } }));
        advance(100);
        expect(draft()).toBeNull();
        expect(steps()[steps().length - 1]).toBe(2);
    });

    it('leaves no draft behind when a script writes zoom 0 (fit), which never matches a resolved zoom', () => {
        mount({ flyToMs: 0 });
        pickPoi('Tank 101');
        advance(100);
        scriptWrite((t) => ({ ...t, state: { zoom: 0, center: { x: 0, y: 0 }, target: '' } }));
        advance(100);
        expect(draft()).toBeNull();
        expect(steps()[steps().length - 1]).toBe(0);
    });
});

describe('PanZoomView on React: a new config.viewPath', () => {
    it('starts the history over, also when it changes back, and holds the step back until the new view reports its size', () => {
        // auto size: the step waits for the view's own size
        mount({ contentWidth: 0, contentHeight: 0 });
        expect(steps()).toEqual([undefined]);
        const report = (w: number, h: number): void => {
            const last = mockViewRenders[mockViewRenders.length - 1];
            last.onViewSizeChange({ width: w, height: h });
            advance(100);
        };
        report(2400, 1500);
        expect(steps()).toEqual([undefined, 0]);
        pickPoi('Tank 101');
        advance(1000);
        expect(button('mustry-pz-back').disabled).toBe(false);

        const from = mockViewRenders.length;
        scriptWrite((t) => ({ ...t, config: { ...(t.config as Tree), viewPath: 'Warehouse' } }));
        // the first render with the new path, the one the View restarts with
        const first = mockViewRenders[from];
        expect(first.resourcePath).toBe('Warehouse');
        expect(first.params).not.toHaveProperty('zoomLevel');
        expect(button('mustry-pz-back').disabled).toBe(true);
        advance(100);
        expect(mockViewRenders[mockViewRenders.length - 1].params).not.toHaveProperty('zoomLevel');

        report(800, 600);
        expect(mockViewRenders[mockViewRenders.length - 1].params).toHaveProperty('zoomLevel');
        expect(button('mustry-pz-back').disabled).toBe(true);

        // back to the first view: its old history stays gone
        scriptWrite((t) => ({ ...t, config: { ...(t.config as Tree), viewPath: 'Plant' } }));
        advance(100);
        expect(button('mustry-pz-back').disabled).toBe(true);
    });
});
