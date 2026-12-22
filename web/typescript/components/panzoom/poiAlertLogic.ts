// Flagged-POI alarm marks for the Pan & Zoom View: the colour rule shared by the
// pulse ring, the edge indicator and the minimap dot, and the grouping of edge
// indicators that would sit on top of each other. Pure, node-tested
// (__tests__/poiAlertLogic.test.ts); PoiOverlays.tsx and Minimap.tsx render it.
import { PRIORITIES } from '../../shared/alarmPriority';
import { PzPoi, PzPoint, edgeIndicator } from './panZoomLogic';

/** How a flagged POI is painted: `fill` for the ring, the chip and the dot,
 *  `ink` for the text on the chip. Both are CSS colour values. */
export interface PzPaint {
    fill: string;
    ink: string;
}

/** Light fills get this ink, dark ones white. */
const DARK_INK = 'var(--pz-prio-ink)';

/** Tells whether a string is a valid CSS colour; the browser's answer comes
 *  from PoiOverlays.cssColor. */
export type PzColorCheck = (value: string) => boolean;

/** The colour rule. A valid `color` wins; otherwise a known priority picks its
 *  theme variable (--pz-prio-critical …, defaults in panzoom.scss); otherwise
 *  the flagged look from before priorities existed (--pz-alert on --pz-bg).
 *  An invalid `color` is ignored: set as --pz-poi it would make the ring, chip
 *  and dot transparent (var() fallbacks don't cover invalid values), hiding the
 *  alarm, and a url() would be fetched as a background image. */
export function poiPaint(poi: Pick<PzPoi, 'priority' | 'color'>, isColor: PzColorCheck): PzPaint {
    if (poi.color && isColor(poi.color)) {
        return { fill: poi.color, ink: hexIsLight(poi.color) ? DARK_INK : '#ffffff' };
    }
    if (poi.priority >= 0 && poi.priority < PRIORITIES.length) {
        // the whole ramp is light enough for dark text (see panzoom.scss)
        return { fill: `var(--pz-prio-${PRIORITIES[poi.priority]})`, ink: DARK_INK };
    }
    return { fill: 'var(--pz-alert)', ink: 'var(--pz-bg)' };
}

/** True for a light #rgb / #rrggbb colour. Anything else (names, rgb(), var())
 *  counts as dark, so it gets white text: the common case for an alarm colour. */
function hexIsLight(color: string): boolean {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
    if (!m) {
        return false;
    }
    const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    const lin = (i: number): number => {
        const c = parseInt(h.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
    // the luminance where black and white text have equal contrast
    return lum > 0.179;
}

/** A flagged POI that is on screen: a pulse ring at (x, y). */
export interface PzPulse {
    poi: PzPoi;
    index: number;   // in the pois array, for a stable React key
    x: number;
    y: number;
    paint: PzPaint;
}

/** One edge indicator: the most urgent of the off-screen POIs it stands for. */
export interface PzEdgeMark {
    poi: PzPoi;      // the most urgent member: its name, colour and fly-to target
    index: number;
    count: number;   // how many flagged POIs it stands for (1 = not grouped)
    x: number;
    y: number;
    angle: number;   // toward the lead POI, deg, 0 = right
    paint: PzPaint;
}

/** Two indicators closer than this (centre to centre, px) would overlap: the
 *  chip is at most 120 px wide and about 18 px tall. */
export const PZ_GROUP_DX = 120;
export const PZ_GROUP_DY = 22;

/** Insets that keep the whole chip (max-width 120, centred) inside the viewport. */
export const PZ_EDGE_INSET_X = 64;
export const PZ_EDGE_INSET_Y = 18;

/** Where the flagged POIs show. On screen: a pulse ring each. Off screen: an
 *  edge indicator each, except that indicators which would overlap are folded
 *  into one. Off-screen POIs are taken most urgent first (highest priority,
 *  then first in the list; not distance, which would swap the lead and move
 *  the chip while panning); each one joins the
 *  first indicator already placed within PZ_GROUP_DX × PZ_GROUP_DY of its own
 *  spot, or places a new one. So an indicator sits where its most urgent POI's
 *  would, points at it, takes its colour and flies to it, and no two
 *  indicators overlap. `toViewport` maps content to viewport px. */
export function poiAlertMarks(pois: PzPoi[], toViewport: (pt: PzPoint) => PzPoint,
                              viewportW: number, viewportH: number, isColor: PzColorCheck):
    { pulses: PzPulse[]; edges: PzEdgeMark[] } {
    const pulses: PzPulse[] = [];
    const off: { poi: PzPoi; index: number; x: number; y: number; angle: number }[] = [];
    pois.forEach((poi, index) => {
        if (!poi.flagged) {
            return;
        }
        const pt = toViewport({ x: poi.x, y: poi.y });
        const ind = edgeIndicator(pt, viewportW, viewportH, PZ_EDGE_INSET_X, PZ_EDGE_INSET_Y);
        if (ind.onScreen) {
            pulses.push({ poi, index, x: pt.x, y: pt.y, paint: poiPaint(poi, isColor) });
        } else {
            off.push({ poi, index, x: ind.x, y: ind.y, angle: ind.angle });
        }
    });
    off.sort((a, b) => (b.poi.priority - a.poi.priority) || (a.index - b.index));
    const edges: PzEdgeMark[] = [];
    for (const o of off) {
        const near = edges.find((e) => Math.abs(e.x - o.x) < PZ_GROUP_DX && Math.abs(e.y - o.y) < PZ_GROUP_DY);
        if (near) {
            near.count++;
        } else {
            edges.push({ poi: o.poi, index: o.index, count: 1, x: o.x, y: o.y, angle: o.angle, paint: poiPaint(o.poi, isColor) });
        }
    }
    return { pulses, edges };
}

/** Labels the indicator text needs; a subset of PzLabels. */
export interface PzAlertLabels {
    poiGroup: string;      // '{n}' = count, '{name}' = the most urgent POI
    poiPriority: string;   // '{name}' = the POI (or group) text, '{priority}' = its priority name
    diagnostic: string;
    low: string;
    medium: string;
    high: string;
    critical: string;
}

/** The indicator's accessible name (and tooltip): the POI name, the count when
 *  grouped, and the priority when known. A lone POI without a priority reads as
 *  its name alone, as before priorities existed. */
export function edgeMarkLabel(mark: Pick<PzEdgeMark, 'poi' | 'count'>, labels: PzAlertLabels): string {
    let text = mark.count > 1
        // function replacements: a name with $' or $& must not be read as a pattern
        ? labels.poiGroup.replace('{n}', String(mark.count)).replace('{name}', () => mark.poi.name)
        : mark.poi.name;
    const pr = mark.poi.priority;
    if (pr >= 0 && pr < PRIORITIES.length) {
        const name = text;
        text = labels.poiPriority.replace('{name}', () => name).replace('{priority}', () => labels[PRIORITIES[pr]]);
    }
    return text;
}
