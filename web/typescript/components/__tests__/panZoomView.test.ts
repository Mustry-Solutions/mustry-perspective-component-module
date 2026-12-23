// The Pan & Zoom back/forward history through the real PanZoomView class, for the
// paths that live in the component (the write debounce, the order of work in
// componentDidUpdate, a viewPath round trip). perspective-client ships only a
// hashed browser bundle, so it is a virtual mock: a bare Component with a
// synchronous setState, and a View that renders nothing. Timers and animation
// frames run on a fake clock. A state write lands in the prop tree at once, the
// way PropertyTree applies it (and throws below a null), and the component sees
// it a moment later as a prop update, the way PropertyTree notifies. What the operator sees is read from the
// server-rendered markup: the content transform and the Back button.
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ComponentProps } from '@inductiveautomation/perspective-client';
import { PanZoomView } from '../panzoom/PanZoomView';
import { PanZoomProps, mapPanZoomProps } from '../panzoom/panZoomProps';
import { PropReader } from '../../shared/propReader';
import { PzViewport } from '../panzoom/panZoomLogic';
import { propertyTreeStore } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: class {
        props: unknown;
        state: unknown;
        constructor(props: unknown) {
            this.props = props;
        }
        setState(patch: object | ((s: unknown) => object), done?: () => void): void {
            const p = typeof patch === 'function' ? patch(this.state) : patch;
            this.state = { ...(this.state as object), ...p };
            if (done) {
                done();
            }
        }
    },
    View: () => null
}), { virtual: true });

// --- a fake clock for window.setTimeout / requestAnimationFrame -------------------
let now = 0;
let nextId = 1;
const timers = new Map<number, { at: number; fn: () => void }>();
const frames = new Map<number, (t: number) => void>();

const fakeSetTimeout = (fn: () => void, ms: number): number => {
    const id = nextId++;
    timers.set(id, { at: now + ms, fn });
    return id;
};
const fakeClearTimeout = (id: number): void => {
    timers.delete(id);
};

beforeAll(() => {
    (globalThis as { window?: unknown }).window = {
        setTimeout: fakeSetTimeout,
        clearTimeout: fakeClearTimeout,
        requestAnimationFrame: (fn: (t: number) => void) => { const id = nextId++; frames.set(id, fn); return id; },
        cancelAnimationFrame: (id: number) => { frames.delete(id); }
    };
    // PzStateWriter debounces with the global timers, not window's
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(fakeSetTimeout as unknown as typeof setTimeout);
    jest.spyOn(globalThis, 'clearTimeout').mockImplementation(fakeClearTimeout as unknown as typeof clearTimeout);
    (globalThis as { document?: unknown }).document = { hidden: false };
    jest.spyOn(performance, 'now').mockImplementation(() => now);
});

afterAll(() => {
    jest.restoreAllMocks();
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;
});

// --- the component and its prop tree ------------------------------------------------
type Tree = Record<string, unknown>;

function reader(tree: Tree): PropReader {
    const get = (path: string): unknown => path.split('.').reduce<unknown>(
        (o, k) => (o && typeof o === 'object' ? (o as Tree)[k] : undefined), tree);
    const or = <T>(path: string, d: T): T => { const v = get(path); return v === undefined ? d : v as T; };
    return {
        readString: (p, d = '') => or(p, d),
        readBoolean: (p, d = false) => or(p, d),
        readNumber: (p, d) => or(p, d),
        readArray: (p, d = []) => or(p, d),
        read: (p = '', d) => (p ? or(p, d) : tree)
    };
}

const POIS = [
    { name: 'Tank 101', x: 330, y: 360, zoom: 1.2 },
    { name: 'Mixer 1', x: 1150, y: 360, zoom: 1.2 }
];

interface Harness {
    c: PanZoomView;
    tree: Tree;
}

function props(h: Harness): ComponentProps<PanZoomProps> {
    return {
        props: mapPanZoomProps(reader(h.tree)),
        store: { props: store(h), view: { mountPath: 'v' }, addressPath: [0], clientStore: null },
        emit: (o: { classes: string[] }) => ({ className: o.classes.join(' ') })
    } as unknown as ComponentProps<PanZoomProps>;
}

/** What React does on a prop change: getDerivedStateFromProps (when the class
 *  has one), then componentDidUpdate with the previous props. */
function update(h: Harness, patch: (tree: Tree) => Tree): void {
    h.tree = patch(h.tree);
    const prev = h.c.props;
    const next = props(h);
    const derive = (PanZoomView as unknown as {
        getDerivedStateFromProps?: (p: unknown, s: unknown) => object | null
    }).getDerivedStateFromProps;
    const derived = derive ? derive(next, h.c.state) : null;
    (h.c as unknown as { props: unknown }).props = next;
    if (derived) {
        h.c.state = { ...h.c.state, ...derived };
    }
    h.c.componentDidUpdate(prev);
}

const echoes: Array<() => void> = [];
/** Every props write, in order: [path, value]. */
let writes: Array<[string, unknown]> = [];

/** The component's props tree: reads see writes at once, and the component
 *  gets one prop update for each batch of writes, a moment later. */
function store(h: Harness): { read(path?: string, d?: unknown): unknown; write(key: string, value: unknown): void } {
    return {
        read: (path?: string, d?: unknown) => propertyTreeStore(h.tree).read(path, d),
        write: (key: string, value: unknown): void => {
            const next = JSON.parse(JSON.stringify(h.tree)) as Tree;
            propertyTreeStore(next).write(key, value);
            h.tree = next;
            writes.push([key, value]);
            if (echoes.length === 0) {
                echoes.push(() => update(h, (t) => t));
            }
        }
    };
}

/** Let `ms` pass: animation frames every 16 ms, due timers, then the echoes. */
function advance(ms: number): void {
    const end = now + ms;
    while (now < end) {
        now = Math.min(end, now + 16);
        const due = Array.from(frames.entries());
        frames.clear();
        due.forEach(([, fn]) => fn(now));
        Array.from(timers.entries()).filter(([, t]) => t.at <= now).forEach(([id, t]) => { timers.delete(id); t.fn(); });
        echoes.splice(0).forEach((e) => e());
    }
}

function mount(extra: Tree = {}, config: Tree = {}): Harness {
    now = 0;
    timers.clear();
    frames.clear();
    echoes.length = 0;
    writes = [];
    const h = {
        tree: {
            config: { viewPath: 'Plant', contentWidth: 2400, contentHeight: 1500, ...config },
            data: { pois: POIS },
            ...extra
        } as Tree
    } as Harness;
    h.c = new PanZoomView(props(h));
    h.c.state = { ...h.c.state, viewportW: 1000, viewportH: 500 };
    return h;
}

function markup(h: Harness): string {
    return renderToStaticMarkup(h.c.render() as React.ReactElement);
}

/** The content transform on screen. */
function onScreen(h: Harness): { tx: number; ty: number; s: number } {
    const m = /transform:translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(markup(h));
    if (!m) {
        throw new Error('no content transform');
    }
    return { tx: Number(m[1]), ty: Number(m[2]), s: Number(m[3]) };
}

function backDisabled(h: Harness): boolean {
    const b = /<button[^>]*class="mustry-pz-back"[^>]*>/.exec(markup(h));
    if (!b) {
        throw new Error('no Back button');
    }
    return / disabled=""/.test(b[0]);
}

// The operator's actions, as the event handlers call them.
const op = (h: Harness) => h.c as unknown as {
    pickPoi(poi: { name: string; x: number; y: number; zoom: number; flagged: boolean }): void;
    applyViewport(next: PzViewport): void;    // what a wheel tick or drag calls
    step(dir: -1 | 1): void;                  // the Back / Forward buttons
};
const poi = (name: string) => ({ ...POIS.find((p) => p.name === name)!, flagged: false });

function same(a: { tx: number; ty: number; s: number }, b: { tx: number; ty: number; s: number }): boolean {
    return Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1 && Math.abs(a.s / b.s - 1) < 1e-3;
}

describe('PanZoomView history', () => {
    it('Go-to then Back returns to the start (the harness works)', () => {
        const h = mount();
        const start = onScreen(h);
        expect(backDisabled(h)).toBe(true);
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        expect(same(onScreen(h), start)).toBe(false);
        expect(backDisabled(h)).toBe(false);
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), start)).toBe(true);
    });

    it('a wheel tick just before Back does not undo the Back', () => {
        const h = mount();
        const start = onScreen(h);
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        // a wheel tick over the Back button: its state write waits 200 ms
        op(h).applyViewport({ zoom: 1.5, center: { x: 330, y: 360 } });
        advance(60);
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), start)).toBe(true);
    });

    it('a script writing zoom/center and target together records where the operator was', () => {
        const h = mount();
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        const atTank = onScreen(h);
        update(h, (t) => ({ ...t, state: { zoom: 3, center: { x: 1800, y: 1100 }, target: 'Mixer 1' } }));
        advance(1000);
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), atTank)).toBe(true);
    });

    it('history starts over when config.viewPath changes, also when it changes back', () => {
        const h = mount();
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        expect(backDisabled(h)).toBe(false);
        update(h, (t) => ({ ...t, config: { ...(t.config as Tree), viewPath: 'Warehouse' } }));
        expect(backDisabled(h)).toBe(true);
        update(h, (t) => ({ ...t, config: { ...(t.config as Tree), viewPath: 'Plant' } }));
        expect(backDisabled(h)).toBe(true);
    });
});

// How the history and the two-way state writes work together: the writes go
// per key through PzStateWriter, and a sync group's partner writes zoom/center.
describe('PanZoomView state writes', () => {
    const state = (h: Harness) => h.tree.state as Tree;

    it('a target from a script flies there and is cleared, zoom and center written per key', () => {
        const h = mount({ state: { zoom: 0, center: { x: 0, y: 0 }, target: '' } });
        update(h, (t) => ({ ...t, state: { ...state(h), target: 'Mixer 1' } }));
        advance(1000);
        expect(state(h).target).toBe('');
        expect(state(h).zoom).toBe(1.2);
        expect(writes.map(([k]) => k).sort()).toEqual(['state.center', 'state.target', 'state.zoom']);
    });

    it('a binding that left state null: a POI pick writes the whole state, then Back works per key', () => {
        const h = mount({ state: null });
        const start = onScreen(h);
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        expect(state(h)).toEqual({ zoom: 1.2, center: expect.any(Object), target: '' });
        expect(writes.map(([k]) => k)).toEqual(['state']);
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), start)).toBe(true);
        expect(writes.map(([k]) => k).slice(1)).toEqual(['state.zoom', 'state.center']);
    });

    it('the echo of a wheel tick adds no history and does not reset the writer', () => {
        const h = mount({ state: { zoom: 0, center: { x: 0, y: 0 }, target: '' } });
        op(h).applyViewport({ zoom: 1.5, center: { x: 900, y: 700 } });
        advance(1000);
        expect(backDisabled(h)).toBe(true);
        expect(writes.map(([k]) => k)).toEqual(['state.zoom', 'state.center']);
        // the same tick again (at the zoom limit, say): its echo counted as an
        // external change would make the writer send it a second time
        op(h).applyViewport({ zoom: 1.5, center: { x: 900, y: 700 } });
        advance(1000);
        expect(writes).toHaveLength(2);
    });

    it('a sync partner moving the shared state adds no history entry and gets no write back', () => {
        const h = mount();
        const start = onScreen(h);
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        const atTank = onScreen(h);
        const before = writes.length;
        update(h, (t) => ({ ...t, state: { ...state(h), zoom: 2, center: { x: 1800, y: 1100 } } }));
        advance(1000);
        expect(same(onScreen(h), atTank)).toBe(false);
        expect(writes).toHaveLength(before);
        // Back skips the partner's position: it was never a jump of this view
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), start)).toBe(true);
    });

    it('locked: a POI pick still flies, and a script tour records nothing', () => {
        const h = mount({}, { locked: true });
        const start = onScreen(h);
        op(h).pickPoi(poi('Tank 101'));
        advance(1000);
        expect(same(onScreen(h), start)).toBe(false);
        update(h, (t) => ({ ...t, state: { ...state(h), target: 'Mixer 1' } }));
        advance(1000);
        update(h, (t) => ({ ...t, config: { ...(t.config as Tree), locked: false } }));
        expect(backDisabled(h)).toBe(true);
    });
});

// The alarm edge indicators, clicked through the chip PoiOverlays renders.
describe('PanZoomView alarm indicators', () => {
    // From home (400, 400) the pumps are off to the right and share one chip led
    // by Critical Pump 4; Silo 2 is off the bottom with a chip of its own.
    const ALARMS = [
        { name: 'Pump 3', x: 1900, y: 400, zoom: 1.5, flagged: true, priority: 'High' },
        { name: 'Pump 4', x: 2000, y: 400, zoom: 1.5, flagged: true, priority: 'Critical' },
        { name: 'Silo 2', x: 600, y: 1200, zoom: 1.5, flagged: true, priority: 'Low' }
    ];

    function alarms(config: Tree = {}): Harness {
        const h = mount({}, { home: { x: 400, y: 400, zoom: 1 }, ...config });
        update(h, (t) => ({ ...t, data: { pois: ALARMS } }));
        return h;
    }

    /** The edge chips on screen, by accessible name, with their click. */
    function chips(h: Harness): Map<string, () => void> {
        const out = new Map<string, () => void>();
        const visit = (node: React.ReactNode): void => {
            React.Children.forEach(node, (el) => {
                if (!React.isValidElement(el)) {
                    return;
                }
                const p = el.props as { className?: string; 'aria-label'?: string; onClick?: () => void; children?: React.ReactNode };
                if (typeof el.type === 'function' && el.type.name === 'PoiOverlays') {
                    visit((el.type as (q: unknown) => React.ReactNode)(el.props));
                } else if (p.className === 'mustry-pz-indicator' && p.onClick) {
                    out.set(p['aria-label'] || '', p.onClick);
                }
                visit(p.children);
            });
        };
        visit(h.c.render());
        return out;
    }

    function click(h: Harness, name: string): void {
        const chip = chips(h).get(name);
        if (!chip) {
            throw new Error(`no chip "${name}" among ${Array.from(chips(h).keys()).join(', ')}`);
        }
        chip();
        advance(1000);
    }

    /** The content point in the middle of the viewport (1000 x 500), and the zoom. */
    function centre(h: Harness): { x: number; y: number; zoom: number } {
        const t = onScreen(h);
        return { x: (500 - t.tx) / t.s, y: (250 - t.ty) / t.s, zoom: t.s };
    }

    const GROUP = '2 flagged, most urgent Pump 4, priority Critical';
    const SILO = 'Silo 2, priority Low';

    it('a grouped chip flies to its most urgent POI, and Back returns like any POI jump', () => {
        const h = alarms();
        const start = onScreen(h);
        expect(Array.from(chips(h).keys()).sort()).toEqual([GROUP, SILO]);
        click(h, GROUP);
        expect(centre(h)).toEqual({ x: expect.closeTo(2000, 0), y: expect.closeTo(400, 0), zoom: 1.5 });
        expect(backDisabled(h)).toBe(false);
        op(h).step(-1);
        advance(1000);
        expect(same(onScreen(h), start)).toBe(true);
    });

    it('locked: a priority chip still flies to its POI, and nothing is recorded', () => {
        const h = alarms({ locked: true });
        click(h, SILO);
        expect(centre(h)).toEqual({ x: expect.closeTo(600, 0), y: expect.closeTo(1200, 0), zoom: 1.5 });
        update(h, (t) => ({ ...t, config: { ...(t.config as Tree), locked: false } }));
        expect(backDisabled(h)).toBe(true);
    });

    it('locked: a grouped chip still flies to its most urgent POI, and nothing is recorded', () => {
        const h = alarms({ locked: true });
        click(h, GROUP);
        expect(centre(h)).toEqual({ x: expect.closeTo(2000, 0), y: expect.closeTo(400, 0), zoom: 1.5 });
        update(h, (t) => ({ ...t, config: { ...(t.config as Tree), locked: false } }));
        expect(backDisabled(h)).toBe(true);
    });
});
