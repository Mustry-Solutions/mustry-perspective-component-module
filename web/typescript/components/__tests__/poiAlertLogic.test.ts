import { PzPoi, PzPoint } from '../panzoom/panZoomLogic';
import { mapPanZoomProps } from '../panzoom/panZoomProps';
import {
    PZ_MIN_ALPHA, edgeMarkLabel, parseComputedColor, poiAlertMarks, poiPaint, usableColor
} from '../panzoom/poiAlertLogic';
import { EN_PZ_LABELS, pzLabelBase } from '../../shared/labelPacks';
import { stubReader } from './_stubReader';

const poi = (name: string, x: number, y: number, extra: Partial<PzPoi> = {}): PzPoi =>
    ({ name, x, y, zoom: 0, flagged: true, priority: -1, color: '', ...extra });

// identity mapping: content px == viewport px, viewport 800×600
const id = (pt: PzPoint): PzPoint => pt;
// Stands in for PoiColorProbe: what Chrome computes as a probe's background-color
// for each value on black surroundings (anything it rejects, or that resolves to
// nothing, stays transparent), and on white where that differs.
const COMPUTED: Record<string, string> = {
    '#1e3a8a': 'rgb(30, 58, 138)',
    '#ff0': 'rgb(255, 255, 0)',
    'purple': 'rgb(128, 0, 128)',
    'transparent': 'rgba(0, 0, 0, 0)',
    '#ff000000': 'rgba(255, 0, 0, 0)',
    'rgba(255,0,0,0.02)': 'rgba(255, 0, 0, 0.02)',
    'rgba(255,0,0,0.6)': 'rgba(255, 0, 0, 0.6)',
    'color-mix(in srgb, red 0%, transparent)': 'color(srgb 0 0 0 / 0)',
    'color-mix(in srgb, yellow 100%, white)': 'color(srgb 1 1 0)',
    'oklch(0.6 0.2 30 / 0.1)': 'oklch(0.6 0.2 30 / 0.1)',
    'oklch(0.6 0.2 30)': 'oklch(0.6 0.2 30)',
    'currentColor': 'rgb(0, 0, 0)',
    'inherit': 'rgb(0, 0, 0)',
    'color-mix(in srgb, currentcolor 50%, red)': 'color(srgb 0.5 0 0)'
};
const ON_WHITE: Record<string, string> = {
    'currentColor': 'rgb(255, 255, 255)',
    'inherit': 'rgb(255, 255, 255)',
    'color-mix(in srgb, currentcolor 50%, red)': 'color(srgb 1 0.5 0.5)'
};
const resolve = (v: string): string | null => {
    const black = COMPUTED[v] ?? 'rgba(0, 0, 0, 0)';
    return usableColor(black, ON_WHITE[v] ?? black);
};
const marks = (pois: PzPoi[]) => poiAlertMarks(pois, id, 800, 600, resolve);
const paint = (poi: Pick<PzPoi, 'priority' | 'color'>) => poiPaint(poi, resolve);

describe('poiPaint: one colour rule for ring, chip and minimap dot', () => {
    it('no priority, no colour: the flagged look from before priorities', () => {
        expect(paint({ priority: -1, color: '' })).toEqual({ fill: 'var(--pz-alert)', ink: 'var(--pz-bg)' });
    });
    it('a priority picks its theme variable, with dark ink', () => {
        expect(paint({ priority: 4, color: '' })).toEqual({ fill: 'var(--pz-prio-critical)', ink: 'var(--pz-prio-ink)' });
        expect(paint({ priority: 0, color: '' }).fill).toBe('var(--pz-prio-diagnostic)');
        expect(paint({ priority: 2, color: '' }).fill).toBe('var(--pz-prio-medium)');
    });
    it('a usable color wins over priority, as resolved; the ink follows how light it is', () => {
        expect(paint({ priority: 4, color: '#1e3a8a' })).toEqual({ fill: 'rgb(30, 58, 138)', ink: '#ffffff' });
        expect(paint({ priority: 4, color: '#ff0' })).toEqual({ fill: 'rgb(255, 255, 0)', ink: 'var(--pz-prio-ink)' });
        expect(paint({ priority: -1, color: 'purple' })).toEqual({ fill: 'rgb(128, 0, 128)', ink: '#ffffff' });
        expect(paint({ priority: -1, color: 'color-mix(in srgb, yellow 100%, white)' }).ink).toBe('var(--pz-prio-ink)');
        // a space without channels to judge: white text
        expect(paint({ priority: -1, color: 'oklch(0.6 0.2 30)' })).toEqual({ fill: 'oklch(0.6 0.2 30)', ink: '#ffffff' });
    });
    it('a color that would not show is ignored, so the alarm keeps its priority colour', () => {
        const critical = paint({ priority: 4, color: '' });
        for (const color of ['redd', 'url(https://host/x.png)', 'transparent', '#ff000000', 'rgba(255,0,0,0.02)',
            'color-mix(in srgb, red 0%, transparent)', 'oklch(0.6 0.2 30 / 0.1)', 'var(--nope, redd)',
            'currentColor', 'inherit', 'color-mix(in srgb, currentcolor 50%, red)']) {
            expect([color, paint({ priority: 4, color })]).toEqual([color, critical]);
        }
        expect(paint({ priority: -1, color: 'notacolor' })).toEqual({ fill: 'var(--pz-alert)', ink: 'var(--pz-bg)' });
    });
    it('marks use the same rule', () => {
        const m = marks([poi('V', 100, 100, { priority: 4, color: 'redd' }), poi('W', -100, 100, { color: 'transparent' })]);
        expect([m.pulses[0].paint.fill, m.edges[0].paint.fill]).toEqual(['var(--pz-prio-critical)', 'var(--pz-alert)']);
    });
});

describe('usableColor / parseComputedColor', () => {
    it('keeps a colour at or above the alpha floor, drops one below it', () => {
        const same = (c: string) => usableColor(c, c);
        expect(same('rgba(255, 0, 0, 0.6)')).toBe('rgba(255, 0, 0, 0.6)');
        expect(same(`rgba(255, 0, 0, ${PZ_MIN_ALPHA})`)).not.toBeNull();
        expect(same('rgba(255, 0, 0, 0.49)')).toBeNull();
        expect(same('color(srgb 1 0 0 / 40%)')).toBeNull();
    });
    it('drops a colour that follows its surroundings, and anything unparseable', () => {
        expect(usableColor('rgb(0, 0, 0)', 'rgb(255, 255, 255)')).toBeNull();
        expect(usableColor('', '')).toBeNull();
        expect(usableColor('url(x)', 'url(x)')).toBeNull();
    });
    it('reads channels from rgb() and color(srgb), alpha from other spaces', () => {
        expect(parseComputedColor('rgb(1, 2, 3)')).toEqual({ rgb: [1, 2, 3], a: 1 });
        expect(parseComputedColor('rgba(1, 2, 3, 0.5)')).toEqual({ rgb: [1, 2, 3], a: 0.5 });
        expect(parseComputedColor('color(srgb 1 0 0 / 0.25)')).toEqual({ rgb: [255, 0, 0], a: 0.25 });
        expect(parseComputedColor('lab(50 40 30 / 50%)')).toEqual({ rgb: null, a: 0.5 });
        expect(parseComputedColor('oklch(0.6 0.2 30)')).toEqual({ rgb: null, a: 1 });
    });
});

describe('mapPanZoomProps: data.pois[].priority and color', () => {
    const read = (item: Record<string, unknown>) => {
        const p = mapPanZoomProps(stubReader({ data: { pois: [{ name: 'P', ...item }] } })).pois[0];
        return [p.priority, p.color];
    };
    it('reads priority names in any case, and the integers 0-4', () => {
        expect(read({ priority: 'Critical' })).toEqual([4, '']);
        expect(read({ priority: 'medium' })).toEqual([2, '']);
        expect(read({ priority: 0 })).toEqual([0, '']);
        expect(read({ priority: '3' })).toEqual([3, '']);
    });
    it('missing or unknown priority is -1; color is trimmed, non-strings ignored', () => {
        expect(read({})).toEqual([-1, '']);
        expect(read({ priority: 'Urgent', color: 42 })).toEqual([-1, '']);
        expect(read({ priority: 7, color: ' #f00 ' })).toEqual([-1, '#f00']);
        expect(read({ priority: null })).toEqual([-1, '']);
    });
});

describe('poiAlertMarks', () => {
    it('an unflagged POI shows nothing, on or off screen', () => {
        const m = marks([poi('A', 400, 300, { flagged: false }), poi('B', -500, 300, { flagged: false })]);
        expect(m).toEqual({ pulses: [], edges: [] });
    });
    it('on screen: a pulse ring each, in its own colour', () => {
        const m = marks([poi('A', 100, 100, { priority: 1 }), poi('B', 120, 100)]);
        expect(m.edges).toEqual([]);
        expect(m.pulses.map((p) => [p.poi.name, p.x, p.y, p.paint.fill]))
            .toEqual([['A', 100, 100, 'var(--pz-prio-low)'], ['B', 120, 100, 'var(--pz-alert)']]);
    });
    it('off screen in different places: one indicator each', () => {
        const m = marks([poi('L', -200, 300), poi('R', 1200, 300)]);
        expect(m.edges.map((e) => [e.poi.name, e.count, e.x, e.y])).toEqual([['L', 1, 64, 300], ['R', 1, 736, 300]]);
    });
    it('indicators that would overlap fold into one, led by the highest priority', () => {
        const m = marks([
            poi('Low', -100, 300, { priority: 1 }),
            poi('Crit', -900, 310, { priority: 4 }),    // further away, but Critical
            poi('None', -50, 295)
        ]);
        expect(m.edges).toHaveLength(1);
        const e = m.edges[0];
        expect([e.poi.name, e.count, e.paint.fill]).toEqual(['Crit', 3, 'var(--pz-prio-critical)']);
        // sits where the lead's own indicator would, pointing at it
        expect([e.x, e.y]).toEqual([64, 310]);
        expect(Math.abs(e.angle)).toBeGreaterThan(179);   // due left
    });
    it('a priority tie goes to the POI listed first', () => {
        const m = marks([poi('Far', -900, 300, { priority: 3 }), poi('Near', -20, 300, { priority: 3 })]);
        expect([m.edges[0].poi.name, m.edges[0].count]).toEqual(['Far', 2]);
    });
    it('panning a few px does not change the lead or move the chip', () => {
        // equally far from the centre now; a 2 px pan either way would make one nearer
        const pois = [poi('A', -100, 290), poi('B', -100, 310)];
        const lead = (dy: number) => {
            const e = poiAlertMarks(pois, (pt) => ({ x: pt.x, y: pt.y + dy }), 800, 600, resolve).edges;
            return e.map((x) => [x.poi.name, x.count, x.y]);
        };
        expect(lead(-2)).toEqual([['A', 2, 288]]);
        expect(lead(0)).toEqual([['A', 2, 290]]);
        expect(lead(2)).toEqual([['A', 2, 292]]);
    });
    it('the same side but far apart along the edge: not grouped', () => {
        const m = marks([poi('Top', -100, 40, { priority: 4 }), poi('Bottom', -100, 560, { priority: 4 })]);
        expect(m.edges.map((e) => e.count)).toEqual([1, 1]);
    });
    it('a priority change recolours the indicator', () => {
        const low = marks([poi('P', 1200, 300, { priority: 1 })]).edges[0].paint.fill;
        const crit = marks([poi('P', 1200, 300, { priority: 4 })]).edges[0].paint.fill;
        expect([low, crit]).toEqual(['var(--pz-prio-low)', 'var(--pz-prio-critical)']);
    });
});

describe('edgeMarkLabel', () => {
    it('a lone POI without a priority reads as its name', () => {
        expect(edgeMarkLabel({ poi: poi('Pump 3', 0, 0), count: 1 }, EN_PZ_LABELS)).toBe('Pump 3');
    });
    it('adds the priority, and the count when grouped', () => {
        expect(edgeMarkLabel({ poi: poi('Pump 3', 0, 0, { priority: 4 }), count: 1 }, EN_PZ_LABELS))
            .toBe('Pump 3, priority Critical');
        expect(edgeMarkLabel({ poi: poi('Pump 3', 0, 0, { priority: 3 }), count: 3 }, EN_PZ_LABELS))
            .toBe('3 flagged, most urgent Pump 3, priority High');
        expect(edgeMarkLabel({ poi: poi('Pump 3', 0, 0), count: 2 }, EN_PZ_LABELS))
            .toBe('2 flagged, most urgent Pump 3');
    });
    it('a name with $ patterns is taken literally', () => {
        expect(edgeMarkLabel({ poi: poi("V$'1 $&", 0, 0, { priority: 4 }), count: 2 }, EN_PZ_LABELS))
            .toBe("2 flagged, most urgent V$'1 $&, priority Critical");
    });
    it('every locale pack has the templates and priority names', () => {
        for (const lang of ['fr', 'de', 'es', 'nl', 'it', 'pt']) {
            const L = pzLabelBase(lang);
            expect(L).not.toBe(EN_PZ_LABELS);
            const text = edgeMarkLabel({ poi: poi('X', 0, 0, { priority: 4 }), count: 2 }, L);
            expect(text).toContain('2');
            expect(text).toContain(L.critical);
            expect(text).not.toMatch(/\{/);
        }
    });
});
