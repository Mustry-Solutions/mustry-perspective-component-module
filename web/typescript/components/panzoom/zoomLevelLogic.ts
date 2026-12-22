// Declutter by zoom level: turn the zoom into a step number for the embedded
// view. Pure logic (node-tested, no DOM).

/** How far past a threshold a live gesture or animation must go before the step
 *  changes, as a fraction of the threshold. Without it a pinch resting on a
 *  threshold flips the step, and re-renders the embedded view, on every jitter. */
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
 *  step between renders, and returns the same object while nothing changed, so
 *  the embedded view only hears about a crossed threshold. */
export class PzZoomLevel {
    private current = -1;
    private memo: { base: Record<string, unknown>; name: string; level: number;
                    params: Record<string, unknown> } | null = null;

    /** The step last computed; 0 when no levels are configured. */
    get level(): number {
        return Math.max(0, this.current);
    }

    /** `moving`: a gesture or animation is live, so the band applies. At rest
     *  the step is exact, so where the view stops decides it, not the way in.
     *  With no levels, `base` comes back as is: no param at all. The author's
     *  own param of the same name wins. */
    params(base: Record<string, unknown>, levels: number[], name: string,
           zoom: number, moving: boolean): Record<string, unknown> {
        if (levels.length === 0) {
            this.current = -1;
            this.memo = null;
            return base;
        }
        this.current = moving ? stickyZoomLevel(this.current, zoom, levels) : zoomLevelAt(zoom, levels);
        const m = this.memo;
        if (m && m.base === base && m.name === name && m.level === this.current) {
            return m.params;
        }
        const params = { [name]: this.current, ...base };
        this.memo = { base, name, level: this.current, params };
        return params;
    }
}
