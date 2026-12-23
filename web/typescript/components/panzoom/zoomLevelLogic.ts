// Declutter by zoom level: turn the zoom into a step number for the embedded
// view. Pure logic (node-tested, no DOM).

/** How far past a threshold a pinch must go before the step changes, as a
 *  fraction of the threshold. Without it a pinch resting on a threshold flips
 *  the step, and re-renders the embedded view, on every jitter. */
export const PZ_ZOOM_LEVEL_BAND = 0.03;

/** config.zoomLevels as thresholds: positive finite numbers (numeric strings
 *  too, since a binding may give those), sorted ascending, duplicates dropped.
 *  Anything else is ignored. */
export function normalizeZoomLevels(raw: unknown): number[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const nums = raw
        .filter((v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== ''))
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
    return nums.filter((n, i) => i === 0 || n !== nums[i - 1]);
}

/** The step for a zoom: the number of thresholds at or below it, so 0 below the
 *  first and levels.length at or above the last. A zoom exactly on a threshold
 *  takes the higher step: `[1]` shows the detail from 100%. */
export function zoomLevelAt(zoom: number, levels: number[]): number {
    let n = 0;
    while (n < levels.length && zoom >= levels[n]) {
        n++;
    }
    return n;
}

/** Like zoomLevelAt, but `prev` holds until the zoom is `band` past one of its
 *  own thresholds. */
export function stickyZoomLevel(prev: number, zoom: number, levels: number[],
                                band: number = PZ_ZOOM_LEVEL_BAND): number {
    const plain = zoomLevelAt(zoom, levels);
    if (prev < 0 || prev > levels.length || plain === prev) {
        return plain;
    }
    const lo = prev > 0 ? levels[prev - 1] / (1 + band) : 0;
    const hi = prev < levels.length ? levels[prev] * (1 + band) : Infinity;
    return zoom >= lo && zoom < hi ? prev : plain;
}

/** The params for the embedded view, with the zoom step merged in. Keeps the
 *  step between renders, so the embedded view only hears about a crossed
 *  threshold. The same object comes back while neither the step nor `base`
 *  changed, which saves the View rewriting its inputs between props updates.
 *  Nothing should rely on that identity beyond it: config.viewParams is
 *  rebuilt on every props update, and the View then rewrites every input;
 *  the property tree drops a write of the value it already holds. */
export class PzZoomLevel {
    private current = -1;
    private sentAs: string | null = null;     // the param name the step goes out as
    private resets = new Set<string>();       // names to set to null once
    private memo: { base: Record<string, unknown>; name: string | null; level: number;
                    params: Record<string, unknown> } | null = null;

    /** The step last computed; 0 when no levels are configured. */
    get level(): number {
        return Math.max(0, this.current);
    }

    /** `moving`: a pinch is under way, so the band applies. Otherwise the step
     *  is exact, so where the view stops decides it, not the way in.
     *  With no levels, `base` comes back as is: no param at all. The author's
     *  own param of the same name wins. A View only writes the inputs present
     *  in its params, so a name the step stops going out as (levels emptied,
     *  param renamed) goes out once as null instead of keeping its last step. */
    params(base: Record<string, unknown>, levels: number[], name: string,
           zoom: number, moving: boolean): Record<string, unknown> {
        const active = levels.length > 0;
        const next = active ? name : null;
        if (this.sentAs !== null && this.sentAs !== next) {
            this.resets.add(this.sentAs);
        }
        if (next !== null) {
            this.resets.delete(next);
        }
        this.sentAs = next;
        this.current = !active ? -1
            : moving ? stickyZoomLevel(this.current, zoom, levels) : zoomLevelAt(zoom, levels);
        const m = this.memo;
        if (this.resets.size === 0 && m && m.base === base && m.name === next && m.level === this.current) {
            return m.params;
        }
        if (!active && this.resets.size === 0) {
            this.memo = null;
            return base;
        }
        const ours: Record<string, unknown> = {};
        this.resets.forEach((n) => {
            ours[n] = null;
        });
        this.resets.clear();
        if (next !== null) {
            ours[next] = this.current;
        }
        const params = { ...ours, ...base };
        this.memo = { base, name: next, level: this.current, params };
        return params;
    }
}

/** What zoomStepReady needs to know about the component and its embedded view. */
export interface PzStepGate {
    viewportW: number;
    viewportH: number;
    contentW: number;       // config.contentWidth/Height; 0 = auto
    contentH: number;
    viewPath: string;       // the view being embedded now
    measuredW: number;      // the size the embedded view reported, and for which path
    measuredH: number;
    measuredFor: string;
    viewState: string;      // its load state, and for which path
    viewStateFor: string;
}

/** True once the zoom step can be trusted: the viewport has a size on both
 *  axes and the content size is known (configured, reported by the embedded
 *  view, or the view has loaded without reporting one, so the viewport stands
 *  in). Before that the zoom is a guess: fit in an unmeasured or collapsed
 *  viewport is 1. A size or state reported for another view path says nothing
 *  about the view now being embedded; the View restarts with the params of the
 *  render that carries the new path, so that render must already hold back. */
export function zoomStepReady(g: PzStepGate): boolean {
    if (g.viewportW <= 0 || g.viewportH <= 0) {
        return false;
    }
    const own = g.measuredFor === g.viewPath;
    const sized = (g.contentW > 0 || (own && g.measuredW > 0))
        && (g.contentH > 0 || (own && g.measuredH > 0));
    const loaded = g.viewStateFor === g.viewPath && g.viewState !== '' && g.viewState !== 'loading';
    return sized || loaded;
}
