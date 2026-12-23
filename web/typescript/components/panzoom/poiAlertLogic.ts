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

/** Checks a POI's `color`: the colour it draws as (for the text colour), or
 *  null when it would not show. The browser side is PoiColorProbe. */
export type PzColorResolve = (value: string) => string | null;

/** Below this alpha a POI colour counts as invisible. */
export const PZ_MIN_ALPHA = 0.5;

/** The colour rule. A usable `color` wins; otherwise a known priority picks its
 *  theme variable (--pz-prio-critical …, defaults in panzoom.scss); otherwise
 *  the flagged look from before priorities existed (--pz-alert on --pz-bg).
 *  A usable `color` is painted as the author wrote it, so a var() in it keeps
 *  following the theme; `resolve` only decides whether it is usable and how
 *  light it is. */
export function poiPaint(poi: Pick<PzPoi, 'priority' | 'color'>, resolve: PzColorResolve): PzPaint {
    const drawn = poi.color ? resolve(poi.color) : null;
    if (drawn) {
        const c = parseComputedColor(drawn);
        return { fill: poi.color, ink: c && c.rgb && isLight(c.rgb) ? DARK_INK : '#ffffff' };
    }
    if (poi.priority >= 0 && poi.priority < PRIORITIES.length) {
        // the whole ramp is light enough for dark text (see panzoom.scss)
        return { fill: `var(--pz-prio-${PRIORITIES[poi.priority]})`, ink: DARK_INK };
    }
    return { fill: 'var(--pz-alert)', ink: 'var(--pz-bg)' };
}

/** Judge a POI colour by what the browser computed for it: the background-color
 *  of a probe given the value, read once on black surroundings (text and
 *  background) and once on white (`computed`, `onWhite`). A value the browser
 *  rejects, or that resolves to nothing (var() without a usable fallback, a
 *  variable holding a length), reads as transparent. Returns the computed colour
 *  when it shows, else null: unparseable, below PZ_MIN_ALPHA, or different on
 *  white, because it follows its surroundings (currentColor, inherit) and would
 *  take the chip's own text or background colour. */
export function usableColor(computed: string, onWhite: string): string | null {
    const c = parseComputedColor(computed);
    return c && c.a >= PZ_MIN_ALPHA && computed.trim() === onWhite.trim() ? computed.trim() : null;
}

/** A computed colour: rgb()/rgba() and color(srgb …) give the channels (0-255);
 *  other spaces (oklch(), lab() …) only their alpha. Null when unparseable. */
export function parseComputedColor(computed: string):
    { rgb: [number, number, number] | null; a: number } | null {
    const s = computed.trim().toLowerCase();
    let m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
    if (m) {
        return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) };
    }
    m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/.exec(s);
    if (m) {
        return { rgb: [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255], a: alpha(m[4]) };
    }
    m = /^(?:color|lab|lch|oklab|oklch|hsla?|hwb)\([^/()]*(?:\/\s*([\d.]+%?)\s*)?\)$/.exec(s);
    return m ? { rgb: null, a: alpha(m[1]) } : null;
}

function alpha(text: string | undefined): number {
    if (text === undefined) {
        return 1;
    }
    return text.endsWith('%') ? Number(text.slice(0, -1)) / 100 : Number(text);
}

/** True when dark text reads better than white on this colour. */
function isLight(rgb: [number, number, number]): boolean {
    const lin = (v: number): number => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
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
                              viewportW: number, viewportH: number, resolve: PzColorResolve):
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
            pulses.push({ poi, index, x: pt.x, y: pt.y, paint: poiPaint(poi, resolve) });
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
            edges.push({ poi: o.poi, index: o.index, count: 1, x: o.x, y: o.y, angle: o.angle, paint: poiPaint(o.poi, resolve) });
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
