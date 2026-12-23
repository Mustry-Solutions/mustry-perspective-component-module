import {
    PZ_ZOOM_LEVEL_BAND, PzStepGate, PzZoomLevel, normalizeZoomLevels, stickyZoomLevel, zoomLevelAt, zoomStepReady
} from '../panzoom/zoomLevelLogic';

describe('normalizeZoomLevels', () => {
    it('sorts and drops duplicates', () => {
        expect(normalizeZoomLevels([2, 0.5, 1, 2, 0.5])).toEqual([0.5, 1, 2]);
    });
    it('ignores what is not a positive number', () => {
        expect(normalizeZoomLevels([1, 0, -2, null, true, 'x', '', NaN, Infinity, {}, [3]])).toEqual([1]);
    });
    it('reads numeric strings, as a binding may give them', () => {
        expect(normalizeZoomLevels(['2', ' 0.5 '])).toEqual([0.5, 2]);
    });
    it('anything but an array is no levels', () => {
        expect(normalizeZoomLevels(undefined)).toEqual([]);
        expect(normalizeZoomLevels(null)).toEqual([]);
        expect(normalizeZoomLevels(1)).toEqual([]);
    });
});

describe('zoomLevelAt', () => {
    const levels = [0.5, 1, 2];
    it('gives 0..levels.length', () => {
        expect([0.1, 0.7, 1.5, 6].map((z) => zoomLevelAt(z, levels))).toEqual([0, 1, 2, 3]);
    });
    it('a zoom exactly on a threshold takes the higher step', () => {
        expect([0.5, 1, 2].map((z) => zoomLevelAt(z, levels))).toEqual([1, 2, 3]);
        expect(zoomLevelAt(0.999999, levels)).toBe(1);
    });
    it('no levels is always step 0', () => {
        expect(zoomLevelAt(5, [])).toBe(0);
    });
});

describe('stickyZoomLevel', () => {
    const levels = [0.5, 1, 2];
    const b = PZ_ZOOM_LEVEL_BAND;
    it('holds the step just past either of its thresholds', () => {
        expect(stickyZoomLevel(1, 1 * (1 + b / 2), levels)).toBe(1);
        expect(stickyZoomLevel(2, 1 / (1 + b / 2), levels)).toBe(2);
    });
    it('changes once the zoom is the band past the threshold', () => {
        expect(stickyZoomLevel(1, 1 * (1 + b), levels)).toBe(2);
        expect(stickyZoomLevel(2, 1 / (1 + b) - 1e-9, levels)).toBe(1);
    });
    it('a zoom jumping over several thresholds lands on the plain step', () => {
        expect(stickyZoomLevel(0, 5, levels)).toBe(3);
        expect(stickyZoomLevel(3, 0.1, levels)).toBe(0);
    });
    it('a pinch jittering on a threshold does not flip the step', () => {
        const zooms = [0.98, 1.01, 0.99, 1.02, 0.995, 1.005];
        let lvl = zoomLevelAt(zooms[0], levels);
        const seen = zooms.map((z) => (lvl = stickyZoomLevel(lvl, z, levels)));
        expect(seen).toEqual([1, 1, 1, 1, 1, 1]);
    });
    it('no previous step, or one the levels no longer have, gives the plain step', () => {
        expect(stickyZoomLevel(-1, 1.01, levels)).toBe(2);
        expect(stickyZoomLevel(7, 1.01, levels)).toBe(2);
    });
});

describe('PzZoomLevel', () => {
    const levels = [0.5, 1, 2];
    const base = { machine: 'P3' };

    it('merges the step into the params under the configured name', () => {
        expect(new PzZoomLevel().params(base, levels, 'zoomLevel', 1.5, false))
            .toEqual({ zoomLevel: 2, machine: 'P3' });
        const z = new PzZoomLevel();
        expect(z.params(base, levels, 'detail', 0.2, false)).toEqual({ detail: 0, machine: 'P3' });
        expect(z.level).toBe(0);
    });
    it('returns the same object while the step stays the same', () => {
        const z = new PzZoomLevel();
        const first = z.params(base, levels, 'zoomLevel', 1.1, true);
        // wheel ticks inside one level
        expect(z.params(base, levels, 'zoomLevel', 1.375, true)).toBe(first);
        expect(z.params(base, levels, 'zoomLevel', 1.72, false)).toBe(first);
        const next = z.params(base, levels, 'zoomLevel', 2.15, true);
        expect(next).not.toBe(first);
        expect(next.zoomLevel).toBe(3);
    });
    it('applies the band only while moving; at rest the step is exact', () => {
        const z = new PzZoomLevel();
        z.params(base, levels, 'zoomLevel', 0.9, false);
        expect(z.params(base, levels, 'zoomLevel', 1.01, true).zoomLevel).toBe(1);
        expect(z.params(base, levels, 'zoomLevel', 1.01, false).zoomLevel).toBe(2);
    });
    it('emptying the levels sets the param to null once, then passes the params through', () => {
        const z = new PzZoomLevel();
        z.params(base, levels, 'zoomLevel', 1.5, false);
        expect(z.params(base, [], 'zoomLevel', 1.5, false)).toEqual({ zoomLevel: null, machine: 'P3' });
        expect(z.level).toBe(0);
        const next = { machine: 'P4' };
        expect(z.params(next, [], 'zoomLevel', 1.5, false)).toBe(next);
    });
    it('renaming the param sets the old name to null once', () => {
        const z = new PzZoomLevel();
        z.params(base, levels, 'zoomLevel', 1.5, false);
        expect(z.params(base, levels, 'detail', 1.5, false)).toEqual({ zoomLevel: null, detail: 2, machine: 'P3' });
        expect(z.params({ ...base }, levels, 'detail', 1.5, false)).toEqual({ detail: 2, machine: 'P3' });
    });
    it('a view that never had levels never gets the param, not even null', () => {
        const z = new PzZoomLevel();
        expect(z.params(base, [], 'zoomLevel', 1.5, false)).toBe(base);
        expect(z.params(base, [], 'detail', 1.5, false)).toBe(base);
    });
    it("the author's own param of the same name wins", () => {
        const z = new PzZoomLevel();
        expect(z.params({ zoomLevel: 9 }, levels, 'zoomLevel', 0.2, false)).toEqual({ zoomLevel: 9 });
    });
});

describe('zoomStepReady', () => {
    const ready: PzStepGate = {
        viewportW: 400, viewportH: 300, contentW: 0, contentH: 0, viewPath: 'Plant',
        measuredW: 1200, measuredH: 800, measuredFor: 'Plant', viewState: 'valid', viewStateFor: 'Plant'
    };
    const unloaded = { measuredW: 0, measuredH: 0, measuredFor: '', viewState: '', viewStateFor: '' };
    it('opens once the viewport and the reported content size are known', () => {
        expect(zoomStepReady(ready)).toBe(true);
        expect(zoomStepReady({ ...ready, viewState: 'loading' })).toBe(true);
    });
    it('holds back before the viewport is measured', () => {
        expect(zoomStepReady({ ...ready, viewportW: 0, viewportH: 0 })).toBe(false);
    });
    it('holds back in a collapsed viewport: full width, no height', () => {
        expect(zoomStepReady({ ...ready, viewportH: 0 })).toBe(false);
    });
    it('holds back before an auto-sized view reports, then opens on its size', () => {
        expect(zoomStepReady({ ...ready, ...unloaded })).toBe(false);
        expect(zoomStepReady({ ...ready, ...unloaded, measuredW: 960, measuredH: 360, measuredFor: 'Plant' }))
            .toBe(true);
    });
    it('a configured size needs no report', () => {
        expect(zoomStepReady({ ...ready, ...unloaded, contentW: 2400, contentH: 1500 })).toBe(true);
    });
    it('a view that loads without reporting a size counts once loaded', () => {
        expect(zoomStepReady({ ...ready, ...unloaded, viewState: 'loading', viewStateFor: 'Plant' })).toBe(false);
        expect(zoomStepReady({ ...ready, ...unloaded, viewState: 'valid', viewStateFor: 'Plant' })).toBe(true);
    });
    it("a swapped-in view does not inherit the old view's size or state", () => {
        // config.viewPath changed; the size and state still belong to the old view
        expect(zoomStepReady({ ...ready, viewPath: 'Wide' })).toBe(false);
        expect(zoomStepReady({ ...ready, viewPath: 'Wide', viewStateFor: 'Wide', viewState: 'loading' }))
            .toBe(false);
        expect(zoomStepReady({ ...ready, viewPath: 'Wide', measuredW: 960, measuredH: 360, measuredFor: 'Wide' }))
            .toBe(true);
    });
});
