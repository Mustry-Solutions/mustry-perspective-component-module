// Pure logic behind text colour and highlight (config.features.color and
// .highlight): the built-in palettes, config.palette as bound, the parse-time
// palette check, and the swatch popup's keys. No DOM, node-tested.
import { PaletteColorId, PaletteNames } from '../../shared/labels/richtext';

export type PaletteKind = 'color' | 'highlight';

/** One swatch: `value` is the CSS colour stored in data.content as written. */
export interface PaletteEntry {
    value: string;
    name: string;
}

export interface RtePalettes {
    color: PaletteEntry[];
    highlight: PaletteEntry[];
}

/**
 * The built-in palettes. A stored colour is the CSS value itself, so a note
 * follows the session's theme: `var(--error, …)` is a light-theme red in the
 * light theme and a dark-theme red in the dark one. The fallback after the
 * comma is the stock light theme's value, for a theme without the variable
 * and for the HTML read outside Perspective.
 *
 * Text colours are the stock themes' functional colours, which each theme
 * picks to read on its own background. Highlights are the same colours made
 * translucent, so the tint is light on a light page and dark on a dark one
 * and the text on it keeps the theme's text colour. Yellow has no theme
 * variable, but a translucent yellow works on both.
 */
export const BUILT_IN_PALETTES: { [K in PaletteKind]: Array<{ id: PaletteColorId; value: string }> } = {
    color: [
        { id: 'red', value: 'var(--error, #de1b1b)' },
        { id: 'orange', value: 'var(--warning, #ad5f00)' },
        { id: 'green', value: 'var(--success, #038537)' },
        { id: 'blue', value: 'var(--info, #3272d9)' },
        { id: 'purple', value: 'var(--qual-1, #7d3cbd)' },
        { id: 'grey', value: 'var(--neutral-60, #767676)' }
    ],
    highlight: [
        { id: 'yellow', value: 'color-mix(in srgb, #ffd400 45%, transparent)' },
        { id: 'orange', value: 'color-mix(in srgb, var(--warning, #ad5f00) 30%, transparent)' },
        { id: 'red', value: 'color-mix(in srgb, var(--error, #de1b1b) 25%, transparent)' },
        { id: 'green', value: 'color-mix(in srgb, var(--success, #038537) 25%, transparent)' },
        { id: 'blue', value: 'color-mix(in srgb, var(--info, #3272d9) 30%, transparent)' }
    ]
};

// Functions that load something or read the page, not a colour.
const NOT_A_COLOUR = /\b(?:url|image|image-set|cross-fade|element|expression|attr|env|paint)\s*\(/i;

/**
 * A palette value safe to write into a style attribute, or null. data.content
 * is rendered into every operator's session, so a value may only hold what
 * colours are written with: letters, digits, `#`, `%`, `.`, `,`, `-`, `_`,
 * `/`, `+`, parentheses and spaces. No `;`, `:`, braces, quotes or
 * backslashes, so it cannot end the declaration or start another one, and no
 * url() or other function that loads something. Whitespace runs collapse to
 * one space.
 */
export function safeCssColor(raw: unknown): string | null {
    if (typeof raw !== 'string') {
        return null;
    }
    const v = raw.trim().replace(/\s+/g, ' ');
    if (!v || v.length > 200 || !/^[A-Za-z0-9#%.,\-_/+() ]+$/.test(v) || NOT_A_COLOUR.test(v)) {
        return null;
    }
    return v;
}

/** The form two colour strings are compared in: case and the spacing
 *  around punctuation do not matter ('var(--error,#DE1B1B)' is the same
 *  value as 'var(--error, #de1b1b)'). */
function sameKey(v: string): string {
    return v.toLowerCase().replace(/\s*([(),/])\s*/g, '$1').replace(/\s+/g, ' ').trim();
}

/** How a colour is spelled before comparing (see matchPalette). */
export type ColorSpelling = (value: string) => string;

/**
 * The palette entry a colour read from markup stands for, as the palette
 * writes it, or null when it is not in the palette. Parsing keeps only
 * palette colours, so the document holds a palette value or nothing.
 *
 * `spell` puts both sides in one spelling first. The browser rewrites a
 * style attribute when the editor writes its HTML: a palette '#C00000' is
 * stored as 'rgb(192, 0, 0)', and only a value with var() in it stays as
 * written. The editor passes the browser's own spelling, so a saved note
 * matches its palette again on the next load.
 */
export function matchPalette(raw: string | null | undefined, palette: PaletteEntry[], spell: ColorSpelling = (v) => v): string | null {
    const v = safeCssColor(raw);
    if (!v) {
        return null;
    }
    const key = sameKey(spell(v));
    const hit = palette.find((e) => sameKey(spell(e.value)) === key);
    return hit ? hit.value : null;
}

/**
 * config.palette.color or .highlight as bound: entries `{value, name}` (a
 * plain string is read as the value). Values outside safeCssColor are
 * dropped, a repeated value keeps its first entry, and a missing name falls
 * back to the built-in name of the same value, else the value. An empty
 * result means the built-in palette, with its names in the locale.
 */
export function resolvePalette(kind: PaletteKind, raw: unknown[] | null | undefined, names: PaletteNames): PaletteEntry[] {
    const builtIn = BUILT_IN_PALETTES[kind].map((b) => ({ value: b.value, name: names[b.id] }));
    const out: PaletteEntry[] = [];
    (raw || []).forEach((e) => {
        const o = (typeof e === 'string' ? { value: e } : (e && typeof e === 'object' ? e : {})) as { value?: unknown; name?: unknown };
        const value = safeCssColor(o.value);
        if (!value || matchPalette(value, out)) {
            return;
        }
        const name = typeof o.name === 'string' ? o.name.trim() : '';
        const known = builtIn.find((b) => sameKey(b.value) === sameKey(value));
        out.push({ value, name: name || (known ? known.name : value) });
    });
    return out.length ? out : builtIn;
}

/** Swatches per row in the popup (richtext.scss sets the same count). */
export const PALETTE_COLS = 6;

/** What a key does in the swatch popup. */
export type PaletteKeyResult =
    | { kind: 'move'; index: number }
    | { kind: 'pick' }
    | { kind: 'close' }
    | null;

/**
 * A key in the swatch popup: `swatches` swatches in rows of `cols`, then the
 * remove entry on a row of its own (index `swatches`). Left and Right step
 * through everything and wrap; Up and Down move a row and stop at the edges,
 * Down from the last row of swatches reaching the remove entry. Enter and
 * Space pick here rather than through the button's own click, which lands
 * after focus is back in the editor. Escape and Tab close.
 */
export function paletteKey(key: string, index: number, swatches: number, cols: number): PaletteKeyResult {
    const count = swatches + 1;
    const c = Math.max(1, cols);
    const remove = swatches;
    switch (key) {
        case 'ArrowRight': return { kind: 'move', index: (index + 1) % count };
        case 'ArrowLeft': return { kind: 'move', index: (index - 1 + count) % count };
        case 'ArrowDown':
            if (index === remove) {
                return null;
            }
            return { kind: 'move', index: index + c < swatches ? index + c : remove };
        case 'ArrowUp':
            if (index === remove) {
                // Back to the first swatch of the last row.
                return swatches > 0 ? { kind: 'move', index: Math.floor((swatches - 1) / c) * c } : null;
            }
            return index - c >= 0 ? { kind: 'move', index: index - c } : null;
        case 'Home': return { kind: 'move', index: 0 };
        case 'End': return { kind: 'move', index: remove };
        case 'Enter':
        case ' ': return { kind: 'pick' };
        case 'Escape':
        case 'Tab': return { kind: 'close' };
        default: return null;
    }
}
