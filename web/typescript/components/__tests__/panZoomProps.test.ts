import { mapPanZoomProps } from '../panzoom/panZoomProps';
import { propertyTreeReader, stubReader } from './_stubReader';

describe('mapPanZoomProps: config.minimap', () => {
    it('defaults: shown, preview on, bottom-right, 160×110', () => {
        expect(mapPanZoomProps(stubReader({})).minimap).toEqual({
            show: true, preview: true, position: 'bottom-right', width: 160, height: 110
        });
    });
    it('reads the set values', () => {
        const p = mapPanZoomProps(stubReader({ config: { minimap: {
            show: false, preview: false, position: 'top-left', width: 240, height: 150
        } } }));
        expect(p.minimap).toEqual({ show: false, preview: false, position: 'top-left', width: 240, height: 150 });
    });
    it('a partial object keeps the other defaults', () => {
        expect(mapPanZoomProps(stubReader({ config: { minimap: { position: 'top-right' } } })).minimap)
            .toEqual({ show: true, preview: true, position: 'top-right', width: 160, height: 110 });
    });
    it('an unknown position falls back to bottom-right', () => {
        expect(mapPanZoomProps(stubReader({ config: { minimap: { position: 'middle' } } })).minimap.position)
            .toBe('bottom-right');
    });
    it('clamps the size to 60–640 × 40–480', () => {
        const small = mapPanZoomProps(stubReader({ config: { minimap: { width: 5, height: 5 } } })).minimap;
        expect([small.width, small.height]).toEqual([60, 40]);
        const big = mapPanZoomProps(stubReader({ config: { minimap: { width: 5000, height: 5000 } } })).minimap;
        expect([big.width, big.height]).toEqual([640, 480]);
    });
});

describe('mapPanZoomProps: config.zoom', () => {
    const zoomOf = (config: Record<string, unknown>) => {
        const p = mapPanZoomProps(stubReader({ config }));
        return [p.minZoom, p.maxZoom, p.zoomStep, p.wheelZoom, p.doubleClickZoom, p.boxZoom];
    };
    it('defaults: 0.1–8, step 1.25, wheel, double-click and box zoom on', () => {
        expect(zoomOf({})).toEqual([0.1, 8, 1.25, true, true, true]);
    });
    it('reads the set values', () => {
        expect(zoomOf({ zoom: { min: 0.5, max: 4, step: 1.5, wheel: false, doubleClick: false, box: false } }))
            .toEqual([0.5, 4, 1.5, false, false, false]);
    });
    it('a partial object keeps the other defaults', () => {
        expect(zoomOf({ zoom: { max: 3 } })).toEqual([0.1, 3, 1.25, true, true, true]);
    });
    it('clamps: min floor 0.01, max never below min, step 1.05–3', () => {
        expect(zoomOf({ zoom: { min: 0, max: 0, step: 10 } }).slice(0, 3)).toEqual([0.01, 0.01, 3]);
        expect(zoomOf({ zoom: { step: 1 } })[2]).toBe(1.05);
    });
    it('the current zoom stays state.zoom', () => {
        expect(mapPanZoomProps(stubReader({ config: { zoom: { min: 0.5 } }, state: { zoom: 2 } })).zoom).toBe(2);
    });
});

describe('mapPanZoomProps: a section a binding left null', () => {
    // A two-way binding whose source is missing or bad quality writes null into
    // the prop it is bound to. PropertyTree throws on any path that runs
    // through that null, so the mapper must not read below it.
    const map = (data: any) => mapPanZoomProps(propertyTreeReader(data));

    it('state.center null: center falls back to 0, the zoom is kept', () => {
        const p = map({ state: { zoom: 1.5, center: null, target: '' } });
        expect([p.zoom, p.center]).toEqual([1.5, { x: 0, y: 0 }]);
    });

    it('state null: zoom 0 (home), center 0, no target', () => {
        const p = map({ state: null });
        expect([p.zoom, p.center, p.target]).toEqual([0, { x: 0, y: 0 }, '']);
    });

    it('config.zoom, config.minimap and config.home null: their defaults', () => {
        const p = map({ config: { zoom: null, minimap: null, home: null } });
        expect([p.minZoom, p.maxZoom, p.zoomStep, p.wheelZoom, p.doubleClickZoom]).toEqual([0.1, 8, 1.25, true, true]);
        expect(p.minimap).toEqual({ show: true, preview: true, position: 'bottom-right', width: 160, height: 110 });
        expect(p.home).toEqual({ x: -1, y: -1, zoom: 0 });
    });

    it('config and data null: the defaults, no POIs', () => {
        const p = map({ config: null, data: null });
        expect([p.viewPath, p.showControls, p.flyToMs, p.pois]).toEqual(['', true, 350, []]);
    });

    it('a null string leaf: its default, not the text "null"', () => {
        const p = map({ config: { viewPath: null, locale: null, minimap: { position: null } },
            state: { zoom: 1, center: { x: 5, y: 6 }, target: null } });
        expect([p.viewPath, p.locale, p.minimap.position, p.target]).toEqual(['', '', 'bottom-right', '']);
    });

    it('a well-formed tree reads the same as before', () => {
        const data = { config: { zoom: { min: 0.5 }, home: { x: 10, y: 20, zoom: 2 } },
            state: { zoom: 2, center: { x: 300, y: 400 }, target: 'Pump 3' } };
        expect(map(data)).toEqual(mapPanZoomProps(stubReader(data)));
    });
});

describe('mapPanZoomProps: config.locked', () => {
    it('defaults to unlocked', () => {
        expect(mapPanZoomProps(stubReader({})).locked).toBe(false);
    });
    it('reads the set value', () => {
        expect(mapPanZoomProps(stubReader({ config: { locked: true } })).locked).toBe(true);
    });
});

describe('mapPanZoomProps: config.zoomLevels', () => {
    const levelsOf = (config: Record<string, unknown>, output?: Record<string, unknown>) => {
        const p = mapPanZoomProps(stubReader({ config, output }));
        return [p.zoomLevels, p.zoomLevelParam, p.outputZoomLevel];
    };
    it('defaults: no levels, param zoomLevel, output 0', () => {
        expect(levelsOf({})).toEqual([[], 'zoomLevel', 0]);
    });
    it('sorts the thresholds and drops the bad ones', () => {
        expect(levelsOf({ zoomLevels: [2, 'x', 0.5, 2, -1], zoomLevelParam: 'detail' }))
            .toEqual([[0.5, 2], 'detail', 0]);
    });
    it('a blank param name falls back to zoomLevel', () => {
        expect(levelsOf({ zoomLevelParam: '  ' })[1]).toBe('zoomLevel');
    });
    it('reads the current output.zoomLevel', () => {
        expect(levelsOf({}, { zoomLevel: 2 })[2]).toBe(2);
    });
});
