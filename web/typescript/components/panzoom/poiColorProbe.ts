// Checks a POI's `color` the way the browser will draw it, so poiPaint can
// judge the real colour (poiAlertLogic.usableColor) instead of the string. The
// probe is a hidden span inside a hidden wrapper inside the component, so theme
// variables resolve as they do for the marks. DOM-facing and kept thin; the
// judging is pure.
import { usableColor } from './poiAlertLogic';

/** How long a verdict is reused. Rendering happens on every pan frame, so a
 *  short reuse keeps style reads off that path. The marks paint the author's
 *  own value, so a variable that changes later still shows live. */
const MAX_AGE_MS = 1000;
const MAX_ENTRIES = 256;

export class PoiColorProbe {
    private wrap: HTMLElement | null = null;
    private cache = new Map<string, { drawn: string | null; at: number }>();

    /** Callback ref for the wrapper (display: none) around the probe span. */
    attach = (el: HTMLElement | null): void => {
        this.wrap = el;
        this.cache.clear();
    };

    /** The colour `value` draws as here, or null when it would not show. Null
     *  too until the probe is mounted; the marks then use the priority colour. */
    resolve = (value: string): string | null => {
        const now = performance.now();
        const hit = this.cache.get(value);
        if (hit && now - hit.at < MAX_AGE_MS) {
            return hit.drawn;
        }
        const wrap = this.wrap;
        const probe = wrap && wrap.firstElementChild instanceof HTMLElement ? wrap.firstElementChild : null;
        if (!wrap || !probe) {
            return null;
        }
        // Everything set here is inline and !important, so no page rule (say
        // `span { color: #333 }` or a background with !important) decides what
        // the probe reads. A value the browser rejects leaves it transparent.
        probe.style.setProperty('color', 'inherit', 'important');
        probe.style.setProperty('background-color', 'transparent', 'important');
        probe.style.setProperty('background-color', value, 'important');
        // Read it against two opposite surroundings: a value that follows its
        // context (currentColor, inherit, a variable holding one) changes.
        const read = (ctx: string): string => {
            wrap.style.setProperty('color', ctx, 'important');
            wrap.style.setProperty('background-color', ctx, 'important');
            return window.getComputedStyle(probe).backgroundColor;
        };
        const drawn = usableColor(read('rgb(0, 0, 0)'), read('rgb(255, 255, 255)'));
        probe.style.setProperty('background-color', 'transparent', 'important');
        if (this.cache.size >= MAX_ENTRIES) {
            this.cache.clear();
        }
        this.cache.set(value, { drawn, at: now });
        return drawn;
    };
}
