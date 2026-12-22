// Readability of the built-in palettes (#287): WCAG contrast of every text
// colour on the page and on every highlight, and of the theme's text colour
// on every highlight, in the six stock Perspective themes. The theme values
// are a pinned copy of the stock themes' variables.css (Perspective 8.3.11):
// light and dark set the functional colours, the -warm and -cool variants
// change only the neutrals. Run with PRINT_CONTRAST=1 to print the table.
import { BUILT_IN_PALETTES } from '../richtext/paletteLogic';

type Vars = { [name: string]: string };

const LIGHT: Vars = {
    '--error': '#DE1B1B', '--warning': '#AD5F00', '--success': '#038537', '--info': '#3272D9', '--qual-1': '#7D3CBD'
};
const DARK: Vars = {
    '--error': '#F55353', '--warning': '#CF7911', '--success': '#0AA648', '--info': '#5691F0', '--qual-1': '#9656D6'
};
const neutrals = (n10: string, n60: string, n90: string): Vars => ({ '--neutral-10': n10, '--neutral-60': n60, '--neutral-90': n90 });

const THEMES: { [theme: string]: Vars } = {
    'light': { ...LIGHT, ...neutrals('#FAFAFA', '#767676', '#323232') },
    'light-warm': { ...LIGHT, ...neutrals('#F7F3F2', '#736F6F', '#272525') },
    'light-cool': { ...LIGHT, ...neutrals('#F2F4F8', '#697077', '#21272A') },
    'dark': { ...DARK, ...neutrals('#161616', '#A1A1A1', '#F4F4F4') },
    'dark-warm': { ...DARK, ...neutrals('#171414', '#8F8B8B', '#E5E0DF') },
    'dark-cool': { ...DARK, ...neutrals('#121619', '#878D96', '#DDE1E6') }
};

type RGB = [number, number, number];

/** Split a function's arguments at its top-level commas. */
function args(inner: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < inner.length; i++) {
        const c = inner[i];
        if (c === '(') {
            depth++;
        } else if (c === ')') {
            depth--;
        } else if (c === ',' && depth === 0) {
            out.push(inner.slice(start, i).trim());
            start = i + 1;
        }
    }
    out.push(inner.slice(start).trim());
    return out;
}

/**
 * A palette value as a browser resolves it in `theme`: hex, var() with a
 * fallback, and color-mix(in srgb, A p%, B), which mixes the encoded sRGB
 * channels (CSS Color 5). That is every form the built-in palettes use.
 */
function resolve(value: string, theme: Vars): RGB {
    const v = value.trim();
    const hex = /^#([0-9a-f]{6})$/i.exec(v);
    if (hex) {
        return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as RGB;
    }
    const fn = /^([a-z-]+)\((.*)\)$/i.exec(v);
    if (fn && fn[1] === 'var') {
        const [name, fallback] = args(fn[2]);
        return resolve(theme[name] ?? fallback, theme);
    }
    if (fn && fn[1] === 'color-mix') {
        const [space, a, b] = args(fn[2]);
        expect(space).toBe('in srgb');
        const m = /^(.*)\s(\d+)%$/.exec(a)!;
        const p = Number(m[2]) / 100;
        const ca = resolve(m[1], theme);
        const cb = resolve(b, theme);
        return ca.map((x, i) => p * x + (1 - p) * cb[i]) as RGB;
    }
    throw new Error(`cannot resolve ${value}`);
}

function luminance(c: RGB): number {
    const [r, g, b] = c.map((x) => {
        const s = x / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio. */
function contrast(a: RGB, b: RGB): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

const MIN = 4.5;

interface Pair { theme: string; fg: string; bg: string; ratio: number }

function pairs(): Pair[] {
    const out: Pair[] = [];
    Object.keys(THEMES).forEach((t) => {
        const theme = THEMES[t];
        const page = resolve('var(--neutral-10)', theme);
        const text = resolve('var(--neutral-90)', theme);
        BUILT_IN_PALETTES.color.forEach((c) => {
            out.push({ theme: t, fg: c.id, bg: 'page', ratio: contrast(resolve(c.value, theme), page) });
        });
        BUILT_IN_PALETTES.highlight.forEach((h) => {
            const hl = resolve(h.value, theme);
            out.push({ theme: t, fg: 'text', bg: `${h.id} highlight`, ratio: contrast(text, hl) });
            BUILT_IN_PALETTES.color.forEach((c) => {
                out.push({ theme: t, fg: c.id, bg: `${h.id} highlight`, ratio: contrast(resolve(c.value, theme), hl) });
            });
        });
    });
    return out;
}

describe('built-in palettes: readable in every stock theme', () => {
    const all = pairs();

    if (process.env.PRINT_CONTRAST) {
        const themes = Object.keys(THEMES);
        const rows = Array.from(new Set(all.map((p) => `${p.fg} on ${p.bg}`)));
        const cell = (row: string, t: string) => all.find((p) => `${p.fg} on ${p.bg}` === row && p.theme === t)!.ratio.toFixed(2);
        console.log([`| pair | ${themes.join(' | ')} |`, `|---|${themes.map(() => '---').join('|')}|`]
            .concat(rows.map((r) => `| ${r} | ${themes.map((t) => cell(r, t)).join(' | ')} |`)).join('\n'));
    }

    it('resolves the pinned theme values the way a browser does', () => {
        // Spot checks against values worked out by hand.
        expect(resolve('var(--error, #de1b1b)', THEMES.dark)).toEqual([245, 83, 83]);
        expect(resolve('var(--qual-1, #7d3cbd)', {})).toEqual([125, 60, 189]);
        expect(resolve('color-mix(in srgb, #ffffff 25%, #000000)', {})).toEqual([63.75, 63.75, 63.75]);
        expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
        expect(contrast([0x76, 0x76, 0x76], [255, 255, 255])).toBeCloseTo(4.54, 2);
    });

    it(`keeps every text colour at ${MIN}:1 on the page`, () => {
        expect(all.filter((p) => p.bg === 'page' && p.ratio < MIN)).toEqual([]);
    });

    it(`keeps the theme's text colour at ${MIN}:1 on every highlight`, () => {
        expect(all.filter((p) => p.fg === 'text' && p.ratio < MIN)).toEqual([]);
    });

    it(`keeps every text colour at ${MIN}:1 on every highlight (red on yellow is the common case)`, () => {
        expect(all.filter((p) => p.bg !== 'page' && p.fg !== 'text' && p.ratio < MIN)).toEqual([]);
    });
});
