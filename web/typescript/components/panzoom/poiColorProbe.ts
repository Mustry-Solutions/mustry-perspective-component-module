// Resolves a POI's `color` the way the browser will draw it, so poiPaint can
// judge the real colour (poiAlertLogic.usableColor) instead of the string. The
// probe is a hidden element inside the component, so theme variables resolve
// as they do for the marks. DOM-facing and kept thin; the judging is pure.
import { usableColor } from './poiAlertLogic';

/** How long a resolved colour is reused. Rendering happens on every pan frame,
 *  so a short reuse keeps style reads off that path, while a theme change still
 *  shows up on the next render after it. */
const MAX_AGE_MS = 1000;
const MAX_ENTRIES = 64;

export class PoiColorProbe {
    private el: HTMLElement | null = null;
    private cache = new Map<string, { drawn: string | null; at: number }>();

    /** Callback ref for the probe element (display: none). */
    attach = (el: HTMLElement | null): void => {
        this.el = el;
        this.cache.clear();
    };

    /** The colour `value` draws as here, or null when it would not show. Null
     *  too until the probe is mounted; the marks then use the priority colour. */
    resolve = (value: string): string | null => {
        const now = Date.now();
        const hit = this.cache.get(value);
        if (hit && now - hit.at < MAX_AGE_MS) {
            return hit.drawn;
        }
        const el = this.el;
        if (!el) {
            return null;
        }
        // a value the browser rejects leaves the default: transparent
        el.style.backgroundColor = '';
        el.style.setProperty('background-color', value);
        const drawn = usableColor(value, window.getComputedStyle(el).backgroundColor);
        el.style.backgroundColor = '';
        if (this.cache.size >= MAX_ENTRIES) {
            this.cache.clear();
        }
        this.cache.set(value, { drawn, at: now });
        return drawn;
    };
}
