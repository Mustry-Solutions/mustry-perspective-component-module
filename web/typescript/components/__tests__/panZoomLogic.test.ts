import {
    PZ_BOX_MIN_PX, PZ_HISTORY_MAX, PzHistory, PzRect, PzViewport, boxRect, boxZoomViewport, clampCenter, clampZoom, contentFullyVisible, contentToViewportPt, dragVelocity,
    canStep, edgeIndicator, emptyHistory, fitZoom, flyStep, gestureAllowed, glideFrame, historyFor, historyPush, historyRecord, historyStep, homeViewport, minimapAnchor,
    minimapGrabOffset, minimapLayout, minimapMaxBox,
    minimapViewRect, panBy, panRelease, pinchViewport, resolveViewport,
    PzStateWriter, rubberBandCenter, viewTransform, wheelZoomFactor, writePzState, zoomAt
} from '../panzoom/panZoomLogic';
import { propertyTreeStore } from './_stubReader';

// content 2000x1200, viewport 800x600 throughout
const CW = 2000, CH = 1200, VW = 800, VH = 600;

describe('fitZoom / clampZoom', () => {
    it('fits the limiting axis with the margin', () => {
        expect(fitZoom(CW, CH, VW, VH)).toBeCloseTo(Math.min(800 / 2000, 600 / 1200) * 0.95, 5);
        expect(fitZoom(0, CH, VW, VH)).toBe(1);   // degenerate input
    });

    it('clamps into [min, max] with an absolute floor', () => {
        expect(clampZoom(99, 0.1, 8)).toBe(8);
        expect(clampZoom(0.001, 0.1, 8)).toBe(0.1);
        expect(clampZoom(0.001, 0, 8)).toBe(0.01);
    });
});

describe('clampCenter', () => {
    it('keeps content covering the viewport (with overpan slack) and centers small content', () => {
        const c = clampCenter({ x: -5000, y: 600 }, 1, CW, CH, VW, VH);
        // the bound: at least 25% of the viewport keeps content on it. With an
        // 800px viewport at zoom 1 that's center >= -200 (content edge at 75%).
        expect(c.x).toBe(-200);
        expect(c.y).toBe(600);
        // zoomed out so content is smaller than the viewport: centered
        const small = clampCenter({ x: 0, y: 0 }, 0.2, CW, CH, VW, VH);
        expect(small.x).toBe(CW / 2);
        expect(small.y).toBe(CH / 2);
    });
});

describe('resolveViewport / homeViewport', () => {
    it('unset zoom resolves to home; home zoom 0 = fit; x/y -1 = content center', () => {
        const vp = resolveViewport(0, { x: 0, y: 0 }, { x: -1, y: -1, zoom: 0 }, CW, CH, VW, VH, 0.1, 8);
        expect(vp.zoom).toBeCloseTo(fitZoom(CW, CH, VW, VH), 5);
        expect(vp.center).toEqual({ x: CW / 2, y: CH / 2 });
    });

    it('a set state wins and is clamped', () => {
        const vp = resolveViewport(2, { x: 100, y: 100 }, { x: -1, y: -1, zoom: 0 }, CW, CH, VW, VH, 0.1, 8);
        expect(vp.zoom).toBe(2);
        expect(vp.center.x).toBeGreaterThanOrEqual(100);   // clamped toward validity
    });

    it('an explicit home point + zoom is honoured', () => {
        const vp = homeViewport({ x: 1500, y: 300, zoom: 2 }, CW, CH, VW, VH, 0.1, 8);
        expect(vp).toEqual({ zoom: 2, center: { x: 1500, y: 300 } });
    });
});

describe('viewTransform / zoomAt / panBy (the invariants that matter)', () => {
    const vp = { zoom: 1, center: { x: 1000, y: 600 } };

    it('the center point lands at the viewport middle', () => {
        const t = viewTransform(vp, VW, VH);
        expect(t.tx + vp.center.x * vp.zoom).toBeCloseTo(VW / 2, 5);
        expect(t.ty + vp.center.y * vp.zoom).toBeCloseTo(VH / 2, 5);
    });

    it('zoomAt keeps the content under the anchor stationary', () => {
        const anchor = { x: 200, y: 150 };   // viewport pixel
        const t0 = viewTransform(vp, VW, VH);
        const contentAtAnchor = { x: (anchor.x - t0.tx) / vp.zoom, y: (anchor.y - t0.ty) / vp.zoom };
        const zoomed = zoomAt(vp, anchor, 2, VW, VH);
        const t1 = viewTransform(zoomed, VW, VH);
        expect(contentAtAnchor.x * 2 + t1.tx).toBeCloseTo(anchor.x, 4);
        expect(contentAtAnchor.y * 2 + t1.ty).toBeCloseTo(anchor.y, 4);
    });

    it('panBy moves the content WITH the pointer, scaled by zoom', () => {
        expect(panBy(vp, 100, -50).center).toEqual({ x: 900, y: 650 });
        expect(panBy({ ...vp, zoom: 2 }, 100, 0).center.x).toBe(950);
    });
});

describe('pinchViewport', () => {
    const start = { zoom: 1, center: { x: 1000, y: 600 } };
    const mid0 = { x: 300, y: 200 };

    it('scales by the finger-distance ratio (clamped) with a stationary midpoint anchored', () => {
        const pinched = pinchViewport(start, mid0, mid0, 100, 200, VW, VH, 0.1, 8);
        expect(pinched.zoom).toBe(2);
        // the content that was under the midpoint is still under it
        const t0 = viewTransform(start, VW, VH);
        const contentMid = { x: (mid0.x - t0.tx) / start.zoom, y: (mid0.y - t0.ty) / start.zoom };
        const t1 = viewTransform(pinched, VW, VH);
        expect(contentMid.x * pinched.zoom + t1.tx).toBeCloseTo(mid0.x, 4);
        expect(contentMid.y * pinched.zoom + t1.ty).toBeCloseTo(mid0.y, 4);
        expect(pinchViewport(start, mid0, mid0, 100, 5000, VW, VH, 0.1, 8).zoom).toBe(8);
    });

    it('a moving midpoint at constant distance is a pure pan', () => {
        const moved = pinchViewport(start, mid0, { x: 400, y: 250 }, 100, 100, VW, VH, 0.1, 8);
        expect(moved.zoom).toBe(1);
        expect(moved.center).toEqual(panBy(start, 100, 50).center);
    });

    it('a zero start distance degrades to no zoom change', () => {
        expect(pinchViewport(start, mid0, mid0, 0, 150, VW, VH, 0.1, 8).zoom).toBe(1);
    });
});

describe('wheelZoomFactor', () => {
    it('one mouse tick is exactly one zoomStep, both directions', () => {
        expect(wheelZoomFactor(-100, 0, 1.25)).toBeCloseTo(1.25, 10);
        expect(wheelZoomFactor(100, 0, 1.25)).toBeCloseTo(1 / 1.25, 10);
    });

    it('trackpad micro-deltas zoom proportionally (smooth)', () => {
        expect(wheelZoomFactor(-10, 0, 1.25)).toBeCloseTo(Math.pow(1.25, 0.1), 10);
        // 10 micro-events compose to exactly one tick
        let z = 1;
        for (let i = 0; i < 10; i++) {
            z *= wheelZoomFactor(-10, 0, 1.25);
        }
        expect(z).toBeCloseTo(1.25, 10);
    });

    it('line-mode deltas (deltaMode 1) are normalized', () => {
        expect(wheelZoomFactor(-3, 1, 1.25)).toBeCloseTo(Math.pow(1.25, 0.99), 10);
    });
});

describe('dragVelocity / glideFrame', () => {
    it('velocity comes from the trailing window only', () => {
        const samples = [
            { t: 0, x: 0, y: 0 },          // stale (outside the 100ms window)
            { t: 950, x: 100, y: 40 },
            { t: 1000, x: 120, y: 50 }
        ];
        const v = dragVelocity(samples);
        expect(v.x).toBeCloseTo(20 / 50, 6);
        expect(v.y).toBeCloseTo(10 / 50, 6);
        expect(dragVelocity([{ t: 0, x: 0, y: 0 }])).toEqual({ x: 0, y: 0 });
        expect(dragVelocity([{ t: 5, x: 0, y: 0 }, { t: 5, x: 9, y: 9 }])).toEqual({ x: 0, y: 0 });
    });

    it('glide decays exponentially and total distance asymptotes to v*tau', () => {
        const f = glideFrame(1, 325);                       // one time-constant
        expect(f.v).toBeCloseTo(Math.exp(-1), 6);
        expect(f.dist).toBeCloseTo(325 * (1 - Math.exp(-1)), 4);
        // integrate many frames: total -> v0 * tau
        let v = 1;
        let total = 0;
        for (let i = 0; i < 400; i++) {
            const s = glideFrame(v, 16);
            total += s.dist;
            v = s.v;
        }
        expect(total).toBeCloseTo(325, 0);
    });
});

describe('rubberBandCenter', () => {
    it('is the hard clamp inside the bounds', () => {
        const inside = { x: 1000, y: 600 };
        expect(rubberBandCenter(inside, 1, CW, CH, VW, VH)).toEqual(inside);
    });

    it('compresses overshoot monotonically and never exceeds one viewport', () => {
        // hard bound at zoom 1: min x = -200 (25% keep, 800px viewport)
        const a = rubberBandCenter({ x: -400, y: 600 }, 1, CW, CH, VW, VH);
        const b = rubberBandCenter({ x: -900, y: 600 }, 1, CW, CH, VW, VH);
        expect(a.x).toBeLessThan(-200);                    // does move past the bound...
        expect(a.x).toBeGreaterThan(-400);                 // ...but compressed
        expect(b.x).toBeLessThan(a.x);                     // monotonic
        expect(b.x).toBeGreaterThan(-200 - VW);            // asymptote: one viewport
    });

    it('small content tugs around its centered anchor', () => {
        const tug = rubberBandCenter({ x: 1300, y: 900 }, 0.2, CW, CH, VW, VH);
        expect(tug.x).toBeGreaterThan(CW / 2);             // moved toward the tug...
        expect(tug.x).toBeLessThan(1300);                  // ...but resisted
        expect(clampCenter({ x: 1300, y: 900 }, 0.2, CW, CH, VW, VH).x).toBe(CW / 2);
    });
});

describe('contentToViewportPt / contentFullyVisible', () => {
    it('round-trips a content point through the transform', () => {
        const vp = { zoom: 2, center: { x: 1000, y: 600 } };
        // the center itself lands at the viewport middle
        expect(contentToViewportPt({ x: 1000, y: 600 }, vp, VW, VH)).toEqual({ x: VW / 2, y: VH / 2 });
        // one content-unit right of center = zoom pixels right of middle
        expect(contentToViewportPt({ x: 1001, y: 600 }, vp, VW, VH).x).toBeCloseTo(VW / 2 + 2, 6);
    });

    it('fully-visible means both content axes fit at the current zoom', () => {
        expect(contentFullyVisible({ zoom: 0.3, center: { x: 0, y: 0 } }, CW, CH, VW, VH)).toBe(true);
        expect(contentFullyVisible({ zoom: 0.5, center: { x: 0, y: 0 } }, CW, CH, VW, VH)).toBe(false);
    });
});

describe('minimap geometry', () => {
    it('layout preserves the content aspect inside the box', () => {
        const l = minimapLayout(CW, CH, 160, 120);
        expect(l.scale).toBeCloseTo(160 / 2000, 6);   // width-limited (2000x1200 -> 160x96)
        expect(l.w).toBe(160);
        expect(l.h).toBe(96);
        expect(minimapLayout(0, 0, 160, 120)).toEqual({ w: 160, h: 120, scale: 1 });
    });

    it('the view rect mirrors the visible content window', () => {
        const scale = 160 / CW;
        const r = minimapViewRect({ zoom: 1, center: { x: 1000, y: 600 } }, VW, VH, scale);
        expect(r.w).toBeCloseTo(VW * scale, 6);
        expect(r.h).toBeCloseTo(VH * scale, 6);
        // centered content -> centered rect
        expect(r.x + r.w / 2).toBeCloseTo(1000 * scale, 6);
        expect(r.y + r.h / 2).toBeCloseTo(600 * scale, 6);
    });
});

describe('minimapAnchor', () => {
    it('defaults to the bottom-right corner', () => {
        expect(minimapAnchor('bottom-right', true, true)).toEqual({ bottom: 8, right: 10, badgeRight: false });
    });
    it('sits left of the zoom controls at top-right, flush when they are hidden', () => {
        expect(minimapAnchor('top-right', true, true)).toEqual({ top: 10, right: 48, badgeRight: false });
        expect(minimapAnchor('top-right', false, true)).toEqual({ top: 10, right: 10, badgeRight: false });
    });
    it('sits below the Go-to dropdown at top-left, flush when it is hidden', () => {
        expect(minimapAnchor('top-left', true, true)).toEqual({ top: 44, left: 10, badgeRight: false });
        expect(minimapAnchor('top-left', true, false)).toEqual({ top: 10, left: 10, badgeRight: false });
    });
    it('moves the zoom badge right when it takes bottom-left', () => {
        expect(minimapAnchor('bottom-left', true, true)).toEqual({ bottom: 8, left: 10, badgeRight: true });
    });
});

describe('minimapMaxBox', () => {
    it('keeps the configured size when the viewport has room', () => {
        expect(minimapMaxBox(160, 110, 800, 600)).toEqual({ w: 160, h: 110 });
    });
    it('caps each side at half the viewport', () => {
        expect(minimapMaxBox(640, 480, 400, 300)).toEqual({ w: 200, h: 150 });
        expect(minimapMaxBox(160, 480, 800, 300)).toEqual({ w: 160, h: 150 });
    });
    it('never collapses below 1px before the viewport is measured', () => {
        expect(minimapMaxBox(160, 110, 0, 0)).toEqual({ w: 1, h: 1 });
    });
});

describe('minimapGrabOffset', () => {
    const rect = { x: 20, y: 10, w: 40, h: 30 };   // center (40, 25)
    it('keeps the press offset from the rect center when pressed inside', () => {
        expect(minimapGrabOffset({ x: 30, y: 20 }, rect)).toEqual({ x: -10, y: -5 });
        expect(minimapGrabOffset({ x: 40, y: 25 }, rect)).toEqual({ x: 0, y: 0 });
    });
    it('counts the rect border as inside', () => {
        expect(minimapGrabOffset({ x: 60, y: 40 }, rect)).toEqual({ x: 20, y: 15 });
    });
    it('jumps (zero offset) when pressed outside', () => {
        expect(minimapGrabOffset({ x: 100, y: 25 }, rect)).toEqual({ x: 0, y: 0 });
        expect(minimapGrabOffset({ x: 40, y: 41 }, rect)).toEqual({ x: 0, y: 0 });
    });
});

describe('edgeIndicator', () => {
    it('reports on-screen points and needs no indicator', () => {
        expect(edgeIndicator({ x: 400, y: 300 }, VW, VH, 64, 18).onScreen).toBe(true);
    });

    it('clamps an off-screen point to the per-axis inset edge, pointing at it', () => {
        const right = edgeIndicator({ x: VW + 500, y: 300 }, VW, VH, 64, 18);
        expect(right.onScreen).toBe(false);
        expect(right.x).toBe(VW - 64);
        expect(right.y).toBe(300);
        expect(right.angle).toBeCloseTo(0, 5);            // due right
        const above = edgeIndicator({ x: 400, y: -200 }, VW, VH, 64, 18);
        expect(above.y).toBe(18);
        expect(above.angle).toBeCloseTo(-90, 5);          // due up
        const corner = edgeIndicator({ x: -1000, y: -1000 }, VW, VH, 64, 18);
        expect(corner.x).toBe(64);
        expect(corner.y).toBe(18);
        expect(corner.angle).toBeLessThan(-90);           // up-left quadrant
        expect(corner.angle).toBeGreaterThan(-180);
    });
});

describe('flyStep', () => {
    const from = { zoom: 0.5, center: { x: 400, y: 300 } };
    const target = { zoom: 2, center: { x: 1600, y: 900 } };

    it('starts at from, ends at target, and clamps k', () => {
        expect(flyStep(from, target, 0)).toEqual(from);
        expect(flyStep(from, target, 1).zoom).toBeCloseTo(target.zoom, 6);
        expect(flyStep(from, target, 1).center.x).toBeCloseTo(target.center.x, 6);
        expect(flyStep(from, target, -1)).toEqual(from);
        expect(flyStep(from, target, 2).zoom).toBeCloseTo(target.zoom, 6);
    });

    it('zoom interpolates in log space (halfway = geometric mean) and moves monotonically', () => {
        expect(flyStep(from, target, 0.5).zoom).toBeCloseTo(Math.sqrt(0.5 * 2), 6);
        let prev = from.zoom;
        for (let k = 0.1; k <= 1; k += 0.1) {
            const z = flyStep(from, target, k).zoom;
            expect(z).toBeGreaterThanOrEqual(prev);
            prev = z;
        }
    });
});

describe('panRelease (drag release decision)', () => {
    // zoom 1 pan bounds (keep 0.25): x in [-200, 2200], y in [-150, 1350]
    const still = { x: 0, y: 0 };

    it('comes to rest in bounds with no flick: hard == soft == the release position', () => {
        const un = { zoom: 1, center: { x: 900, y: 500 } };
        const rel = panRelease(un, still, CW, CH, VW, VH, 0.1, 4);
        expect(rel.kind).toBe('rest');
        expect(rel.hard).toEqual(un);
        expect(rel.soft).toEqual(rel.hard);
    });

    it('glides when the release velocity beats the threshold', () => {
        const un = { zoom: 1, center: { x: 900, y: 500 } };
        expect(panRelease(un, { x: 0.3, y: 0 }, CW, CH, VW, VH, 0.1, 4).kind).toBe('glide');
        // hypot(0.1, 0.1) ≈ 0.14 stays under the default 0.25
        expect(panRelease(un, { x: 0.1, y: 0.1 }, CW, CH, VW, VH, 0.1, 4).kind).toBe('rest');
    });

    it('springs back when overpanned: hard on the bound, soft rubber-banded between', () => {
        const un = { zoom: 1, center: { x: -800, y: 500 } };
        const rel = panRelease(un, still, CW, CH, VW, VH, 0.1, 4);
        expect(rel.kind).toBe('spring');
        expect(rel.hard.center.x).toBeCloseTo(-200, 5);       // the pan bound
        expect(rel.soft.center.x).toBeLessThan(rel.hard.center.x);
        expect(rel.soft.center.x).toBeGreaterThan(un.center.x);
        expect(rel.hard.center.y).toBe(500);                  // in-bounds axis untouched
    });

    it('overpan wins over a flick — no gliding into the void', () => {
        const un = { zoom: 1, center: { x: -800, y: 500 } };
        expect(panRelease(un, { x: 2, y: 0 }, CW, CH, VW, VH, 0.1, 4).kind).toBe('spring');
    });

    it('clamps a wild zoom into hard', () => {
        const un = { zoom: 100, center: { x: 1000, y: 600 } };
        expect(panRelease(un, still, CW, CH, VW, VH, 0.1, 4).hard.zoom).toBe(4);
    });
});

describe('PzStateWriter', () => {
    const at = (zoom: number, x: number, y: number) => ({ zoom, center: { x, y } });
    let sent: { zoom: number; x: number; y: number }[];
    const writer = (): PzStateWriter => new PzStateWriter((vp) => sent.push({ zoom: vp.zoom, ...vp.center }));

    beforeEach(() => {
        sent = [];
        jest.useFakeTimers();
    });
    afterEach(() => jest.useRealTimers());

    it('recognises the echo of its own write, so it does not re-animate', () => {
        const w = writer();
        w.write(at(1.25, 1200, 750));
        expect(sent).toHaveLength(1);
        expect(w.received(at(1.25, 1200, 750))).toBe(true);
    });

    it('skips a repeat of its own last write', () => {
        const w = writer();
        w.write(at(1.25, 1200, 750));
        w.write(at(1.25, 1200, 750));
        expect(sent).toHaveLength(1);
    });

    it('treats a change from elsewhere as external', () => {
        const w = writer();
        w.write(at(1.25, 1200, 750));
        expect(w.received(at(1.5625, 1200, 750))).toBe(false);
    });

    it('writes its previous position again after someone else moved the state', () => {
        // Two views in a sync group: A zooms in, B zooms in further, A zooms
        // back out to the zoom it wrote first. That write must go out, or A
        // shows one zoom while the shared state and B hold another.
        const w = writer();
        w.write(at(1.25, 1200, 750));
        w.received(at(1.5625, 1200, 750));
        w.write(at(1.25, 1200, 750));
        expect(sent).toHaveLength(2);
    });

    it('writes after an external change even when it rounds to the same value', () => {
        // The signature rounds, so a write a hair away from the external value
        // looks the same as it. Remembering the external value as "already
        // held" would skip that write and leave this view on its own draft.
        const w = writer();
        w.write(at(0.32409, 1200, 750));
        w.received(at(0.259271, 1200, 750));
        w.write(at(0.259284, 1200, 750));
        expect(sent).toEqual([{ zoom: 0.32409, x: 1200, y: 750 }, { zoom: 0.259284, x: 1200, y: 750 }]);
    });

    it('debounces: only the newest pending write goes out, after the delay', () => {
        const w = writer();
        w.write(at(1, 100, 100), 200);
        w.write(at(1, 150, 100), 200);
        expect(sent).toHaveLength(0);
        jest.advanceTimersByTime(200);
        expect(sent).toEqual([{ zoom: 1, x: 150, y: 100 }]);
    });

    it('drops a pending write when another view or a script moves the state', () => {
        // A wheel on A is still debouncing when B's write arrives. A's stale
        // write must not land afterwards and override B.
        const w = writer();
        w.write(at(1.25, 1200, 750), 200);
        expect(w.received(at(2, 300, 300))).toBe(false);
        jest.advanceTimersByTime(500);
        expect(sent).toHaveLength(0);
    });

    it('forget() forces the next write', () => {
        const w = writer();
        w.write(at(1, 10, 10));
        w.forget();
        w.write(at(1, 10, 10));
        expect(sent).toHaveLength(2);
    });
});

describe('writePzState', () => {
    const vp = { zoom: 1.5, center: { x: 2030.4, y: 989.6 } };

    test('writes zoom and center as their own keys and leaves the rest of state alone', () => {
        const store = propertyTreeStore({ state: { zoom: 0.5, center: { x: 1, y: 2 }, target: 'Pump 3' } });
        writePzState(store, vp);
        expect(store.data.state).toEqual({ zoom: 1.5, center: { x: 2030, y: 990 }, target: 'Pump 3' });
    });

    test('writes the whole state when a binding left state null', () => {
        const store = propertyTreeStore({ state: null });
        writePzState(store, vp);
        expect(store.data.state).toEqual({ zoom: 1.5, center: { x: 2030, y: 990 }, target: '' });
    });

    test('writes the whole state when there is none', () => {
        const store = propertyTreeStore({ config: {} });
        writePzState(store, vp);
        expect(store.data.state).toEqual({ zoom: 1.5, center: { x: 2030, y: 990 }, target: '' });
    });

    test('replaces a null center', () => {
        const store = propertyTreeStore({ state: { zoom: 0, center: null, target: '' } });
        writePzState(store, vp);
        expect(store.data.state).toEqual({ zoom: 1.5, center: { x: 2030, y: 990 }, target: '' });
    });
});

describe('gestureAllowed', () => {
    const open = { locked: false, wheelZoom: true, doubleClickZoom: true, boxZoom: true };
    const locked = { ...open, locked: true };
    const moving = ['pan', 'pinch', 'wheel', 'doubleClick', 'boxZoom', 'controls', 'minimap', 'history'] as const;

    it('allows every gesture by default', () => {
        moving.forEach((g) => expect(gestureAllowed(g, open)).toBe(true));
        expect(gestureAllowed('poi', open)).toBe(true);
    });

    it('locked turns off every gesture that moves the viewport', () => {
        moving.forEach((g) => expect(gestureAllowed(g, locked)).toBe(false));
    });

    it('locked keeps POI navigation', () => {
        expect(gestureAllowed('poi', locked)).toBe(true);
    });

    it('the wheel and double-click switches still apply when unlocked', () => {
        expect(gestureAllowed('wheel', { ...open, wheelZoom: false })).toBe(false);
        expect(gestureAllowed('doubleClick', { ...open, doubleClickZoom: false })).toBe(false);
        expect(gestureAllowed('pan', { ...open, wheelZoom: false, doubleClickZoom: false })).toBe(true);
    });

    it('config.zoom.box turns off box zoom only', () => {
        expect(gestureAllowed('boxZoom', { ...open, boxZoom: false })).toBe(false);
        expect(gestureAllowed('pan', { ...open, boxZoom: false })).toBe(true);
    });
});

describe('boxRect', () => {
    it('spans the two points whichever way the drag went', () => {
        const r = { x: 100, y: 50, w: 200, h: 150 };
        expect(boxRect({ x: 100, y: 50 }, { x: 300, y: 200 }, VW, VH)).toEqual(r);
        expect(boxRect({ x: 300, y: 200 }, { x: 100, y: 50 }, VW, VH)).toEqual(r);
        expect(boxRect({ x: 300, y: 50 }, { x: 100, y: 200 }, VW, VH)).toEqual(r);
    });

    it('is clipped to the viewport when the pointer leaves it', () => {
        expect(boxRect({ x: 700, y: 500 }, { x: 1200, y: -80 }, VW, VH)).toEqual({ x: 700, y: 0, w: 100, h: 500 });
    });
});

describe('boxZoomViewport', () => {
    const vp: PzViewport = { zoom: 0.5, center: { x: 1000, y: 600 } };

    /** Where the rectangle's corners land on screen once zoomed to `to`. */
    function cornersAfter(rect: PzRect, to: PzViewport): { x1: number; y1: number; x2: number; y2: number } {
        const t = viewTransform(vp, VW, VH);
        const toContent = (x: number, y: number) => ({ x: (x - t.tx) / vp.zoom, y: (y - t.ty) / vp.zoom });
        const a = contentToViewportPt(toContent(rect.x, rect.y), to, VW, VH);
        const b = contentToViewportPt(toContent(rect.x + rect.w, rect.y + rect.h), to, VW, VH);
        return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }

    it('fits the rectangle to the viewport, centered on it', () => {
        // same shape as the viewport: it fills the screen exactly
        const rect = { x: 100, y: 150, w: 200, h: 150 };
        const to = boxZoomViewport(vp, rect, VW, VH, 0.1, 8)!;
        expect(to.zoom).toBeCloseTo(0.5 * 4, 6);
        const c = cornersAfter(rect, to);
        expect(c.x1).toBeCloseTo(0, 6);
        expect(c.y1).toBeCloseTo(0, 6);
        expect(c.x2).toBeCloseTo(VW, 6);
        expect(c.y2).toBeCloseTo(VH, 6);
    });

    it('a thin rectangle is fit along its long side, the whole of it stays visible', () => {
        const rect = { x: 200, y: 300, w: 400, h: 4 };
        const to = boxZoomViewport(vp, rect, VW, VH, 0.1, 8)!;
        expect(to.zoom).toBeCloseTo(0.5 * (VW / 400), 6);   // not 600 / 4
        const c = cornersAfter(rect, to);
        expect(c.x1).toBeCloseTo(0, 6);
        expect(c.x2).toBeCloseTo(VW, 6);
        expect((c.y1 + c.y2) / 2).toBeCloseTo(VH / 2, 6);
        // the same holds for a tall, narrow one
        const tall = boxZoomViewport(vp, { x: 400, y: 0, w: 2, h: 300 }, VW, VH, 0.1, 8)!;
        expect(tall.zoom).toBeCloseTo(0.5 * (VH / 300), 6);
    });

    it('clamps to the max zoom and still centers the rectangle', () => {
        const rect = { x: 390, y: 290, w: 20, h: 20 };   // x40 would be zoom 20
        const to = boxZoomViewport(vp, rect, VW, VH, 0.1, 8)!;
        expect(to.zoom).toBe(8);
        const c = cornersAfter(rect, to);
        expect((c.x1 + c.x2) / 2).toBeCloseTo(VW / 2, 6);
        expect((c.y1 + c.y2) / 2).toBeCloseTo(VH / 2, 6);
    });

    it('respects the min zoom', () => {
        expect(boxZoomViewport(vp, { x: 0, y: 0, w: VW, h: VH }, VW, VH, 0.8, 8)!.zoom).toBe(0.8);
    });

    it('cancels a tiny rectangle (judged by its longer side) or a missing viewport', () => {
        expect(boxZoomViewport(vp, { x: 10, y: 10, w: PZ_BOX_MIN_PX - 1, h: PZ_BOX_MIN_PX - 1 }, VW, VH, 0.1, 8)).toBeNull();
        expect(boxZoomViewport(vp, { x: 10, y: 10, w: PZ_BOX_MIN_PX, h: 0 }, VW, VH, 0.1, 8)).not.toBeNull();
        expect(boxZoomViewport(vp, { x: 10, y: 10, w: 200, h: 100 }, 0, 0, 0.1, 8)).toBeNull();
    });
});

describe('viewport history', () => {
    const EMPTY = emptyHistory('Plant');
    const at = (x: number, zoom = 1): PzViewport => ({ zoom, center: { x, y: 600 } });
    const xs = (list: PzViewport[]): number[] => list.map((v) => v.center.x);
    /** Jump through `stops` starting at the first one; returns the history. */
    const visit = (...stops: number[]): PzHistory => stops.slice(1).reduce(
        (h, x, i) => historyPush(h, at(stops[i]), at(x)), EMPTY);

    it('a jump records the position it leaves', () => {
        const h = visit(100, 500, 900);
        expect(xs(h.back)).toEqual([100, 500]);
        expect(h.forward).toEqual([]);
    });

    it('back returns to the position left, forward returns to the one gone back from', () => {
        const b = historyStep(visit(100, 500, 900), at(900), -1)!;
        expect(b.dest.center.x).toBe(500);
        expect(xs(b.history.back)).toEqual([100]);
        expect(xs(b.history.forward)).toEqual([900]);
        const f = historyStep(b.history, at(500), 1)!;
        expect(f.dest.center.x).toBe(900);
        expect(xs(f.history.back)).toEqual([100, 500]);
        expect(f.history.forward).toEqual([]);
    });

    it('a new jump after going back drops the forward entries', () => {
        const b = historyStep(visit(100, 500, 900), at(900), -1)!;   // at 500, forward [900]
        const h = historyPush(b.history, at(500), at(1300));
        expect(xs(h.back)).toEqual([100, 500]);
        expect(h.forward).toEqual([]);
    });

    it('a jump that goes nowhere records nothing and keeps the forward entries', () => {
        const b = historyStep(visit(100, 500), at(500), -1)!;          // at 100, forward [500]
        const h = historyPush(b.history, at(100), { zoom: 1.00001, center: { x: 100.4, y: 600 } });
        expect(h).toBe(b.history);
    });

    it('does not store the newest entry twice', () => {
        // jumped 100 -> 500, panned back onto 100, then jumped to 900
        const h = historyPush(visit(100, 500), at(100), at(900));
        expect(xs(h.back)).toEqual([100]);
    });

    it('caps the length, dropping the oldest', () => {
        const stops = Array.from({ length: PZ_HISTORY_MAX + 10 }, (_, i) => i * 10);
        const h = visit(...stops);
        expect(h.back).toHaveLength(PZ_HISTORY_MAX);
        // 59 jumps leave 59 positions (0..580); the oldest nine go
        expect(h.back[0].center.x).toBe(90);
        expect(h.back[PZ_HISTORY_MAX - 1].center.x).toBe(580);
        expect(xs(historyPush(visit(10, 20, 30, 40), at(40), at(50), 3).back)).toEqual([20, 30, 40]);
    });

    it('a step skips entries equal to where the user already is', () => {
        // jumped 100 -> 500 -> 900, then panned by hand onto 500
        const b = historyStep(visit(100, 500, 900), at(500), -1)!;
        expect(b.dest.center.x).toBe(100);
        expect(xs(b.history.forward)).toEqual([500]);
    });

    it('nothing to go to: null, and the buttons are disabled', () => {
        expect(historyStep(EMPTY, at(0), -1)).toBeNull();
        expect(historyStep(visit(100, 500), at(500), 1)).toBeNull();
        expect(canStep(visit(100, 500), at(500), -1)).toBe(true);
        expect(canStep(visit(100, 500), at(500), 1)).toBe(false);
        expect(canStep(visit(100, 500), at(100), -1)).toBe(false);   // panned back onto the only entry
    });

    it('a stored entry that clamps onto where the user is (after a resize) is skipped', () => {
        // the pan bounds now pull x 500 onto 600, where the user already is
        const clamp = (v: PzViewport): PzViewport => (v.center.x === 500 ? { ...v, center: { ...v.center, x: 600 } } : v);
        const h = visit(100, 500, 900);
        expect(historyStep(h, at(600), -1, clamp)!.dest.center.x).toBe(100);
        expect(canStep(visit(500, 900), at(600), -1, clamp)).toBe(false);
        expect(canStep(visit(500, 900), at(600), -1)).toBe(true);   // without the clamp it would not move on screen
    });

    it('zoom counts: same center at another zoom is another position', () => {
        const h = historyPush(EMPTY, at(100, 1), at(100, 2));
        expect(h.back).toHaveLength(1);
        expect(historyStep(h, at(100, 2), -1)!.dest.zoom).toBe(1);
    });
});

describe('historyRecord / historyFor', () => {
    const at = (x: number): PzViewport => ({ zoom: 1, center: { x, y: 600 } });
    const open = { locked: false, wheelZoom: true, doubleClickZoom: true, boxZoom: true };
    const one = historyPush(emptyHistory('Plant'), at(100), at(500));

    it('records a jump in the view that is shown', () => {
        expect(historyRecord(one, 'Plant', at(500), 'Plant', at(900), open).back.map((v) => v.center.x)).toEqual([100, 500]);
    });

    it('records nothing while locked: a script tour must not fill the operator history', () => {
        const h = historyRecord(one, 'Plant', at(500), 'Plant', at(900), { ...open, locked: true });
        expect(h.back.map((v) => v.center.x)).toEqual([100]);
        expect(historyRecord(emptyHistory('Plant'), 'Plant', at(0), 'Plant', at(900), { ...open, locked: true }).back).toEqual([]);
    });

    it('another view\'s history reads as empty', () => {
        expect(historyFor(one, 'Plant')).toBe(one);
        expect(historyFor(one, 'Warehouse')).toEqual(emptyHistory('Warehouse'));
    });

    it('a jump in a new view starts its history afresh', () => {
        const h = historyRecord(one, 'Warehouse', at(300), 'Warehouse', at(700), open);
        expect(h.path).toBe('Warehouse');
        expect(h.back.map((v) => v.center.x)).toEqual([300]);
    });

    it('viewPath and target in one write: the old view\'s position is not recorded in the new view', () => {
        const h = historyRecord(one, 'Warehouse', at(500), 'Plant', at(700), open);
        expect(h).toEqual(emptyHistory('Warehouse'));
    });

    it('steps keep the path', () => {
        expect(historyStep(one, at(500), -1)!.history.path).toBe('Plant');
    });
});

describe('PzStateWriter.matches', () => {
    const at = (zoom: number, x: number, y: number) => ({ zoom, center: { x, y } });
    it('a draft matches the state its write would give', () => {
        // a pinch ending at 1.01004 after a write at 1.01002: the last write is
        // skipped as a repeat, so the state stays 1.01002 and the draft must land
        expect(PzStateWriter.matches(at(1.01004, 100, 200), at(1.01002, 100, 200))).toBe(true);
        // centers are written rounded: 100.5 goes out as 101
        expect(PzStateWriter.matches(at(1, 100.5, 199.6), at(1, 101, 200))).toBe(true);
    });
    it('a real difference does not match', () => {
        expect(PzStateWriter.matches(at(1.0101, 100, 200), at(1.01, 100, 200))).toBe(false);
        expect(PzStateWriter.matches(at(1, 100, 200), at(1, 102, 200))).toBe(false);
    });
});
