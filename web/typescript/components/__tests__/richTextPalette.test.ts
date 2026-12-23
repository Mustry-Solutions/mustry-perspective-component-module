// Text colour and highlight (#287): the palette as configured, the check that
// keeps any other colour out of the document, and the swatch popup's keys.
// Plain node, as in richTextExtensions.test.ts: parse rules get a stand-in
// element (what they read is getAttribute and the style attribute), render
// goes through the mark's toDOM.
import { getSchema } from '@tiptap/core';
import { DOMOutputSpec, Schema, TagParseRule } from '@tiptap/pm/model';
import { RteSchemaOpts, rteExtensions } from '../richtext/richTextExtensions';
import { ALL_FEATURES, RteFeatures, schemaFeaturesKey } from '../richtext/richTextLogic';
import {
    BUILT_IN_PALETTES, PALETTE_COLS, RtePalettes, matchPalette, paletteKey, resolvePalette, safeCssColor
} from '../richtext/paletteLogic';
import { mapRteProps } from '../richtext/richTextProps';
import { rtePaletteNames } from '../../shared/labels/richtext';
import { stubReader } from './_stubReader';
import { PropertyTree } from '@inductiveautomation/perspective-client';

const EN = rtePaletteNames('en');
const PALETTES: RtePalettes = {
    color: resolvePalette('color', [], EN),
    highlight: resolvePalette('highlight', [], EN)
};
const RED = 'color-mix(in srgb, var(--error, #de1b1b) 60%, var(--neutral-90, #323232))';
const YELLOW = 'color-mix(in srgb, #ffd400 20%, var(--neutral-10, #fafafa))';

function schema(over: Partial<Omit<RteSchemaOpts, 'features'>> & { features?: Partial<RteFeatures> } = {}): Schema {
    const opts: RteSchemaOpts = {
        editable: true, placeholder: '', charLimit: 0, maxImageKb: 256, fonts: [], palette: PALETTES,
        ...over,
        features: { ...ALL_FEATURES, ...(over.features || {}) }
    };
    return getSchema(rteExtensions(opts, () => false));
}

/** A parsed element as the rules see it: attributes, no children. */
function el(attrs: Record<string, string>): HTMLElement {
    return {
        getAttribute: (n: string) => (n in attrs ? attrs[n] : null),
        hasAttribute: (n: string) => n in attrs,
        children: [],
        style: {}
    } as unknown as HTMLElement;
}

/** The attributes a mark's first parse rule gives `attrs`, or false when
 *  the element is not that mark. */
function parse(s: Schema, mark: string, attrs: Record<string, string>): Record<string, unknown> | false | null | undefined {
    const rule = (s.marks[mark].spec.parseDOM || [])[0] as TagParseRule;
    return rule.getAttrs ? rule.getAttrs(el(attrs)) : rule.attrs;
}

/** What a mark with `attrs` renders: tag and attributes. */
function render(s: Schema, mark: string, attrs: Record<string, unknown>): [string, Record<string, string>] {
    const spec = s.marks[mark].spec.toDOM!(s.marks[mark].create(attrs), true) as DOMOutputSpec;
    return spec as unknown as [string, Record<string, string>];
}

describe('BUILT_IN_PALETTES: stored in every note, so they never change', () => {
    // Spelled out on purpose. A failure here means notes saved with the old
    // value lose that colour on their next load: keep the old spelling as a
    // parse alias (see BUILT_IN_PALETTES) instead of editing this list.
    it('keeps the exact text colour values', () => {
        expect(BUILT_IN_PALETTES.color).toEqual([
            { id: 'red', value: 'color-mix(in srgb, var(--error, #de1b1b) 60%, var(--neutral-90, #323232))' },
            { id: 'orange', value: 'color-mix(in srgb, var(--warning, #ad5f00) 65%, var(--neutral-90, #323232))' },
            { id: 'green', value: 'color-mix(in srgb, var(--success, #038537) 65%, var(--neutral-90, #323232))' },
            { id: 'blue', value: 'color-mix(in srgb, var(--info, #3272d9) 65%, var(--neutral-90, #323232))' },
            { id: 'purple', value: 'color-mix(in srgb, var(--qual-1, #7d3cbd) 50%, var(--neutral-90, #323232))' },
            { id: 'grey', value: 'color-mix(in srgb, var(--neutral-60, #767676) 60%, var(--neutral-90, #323232))' }
        ]);
    });

    it('keeps the exact highlight values', () => {
        expect(BUILT_IN_PALETTES.highlight).toEqual([
            { id: 'yellow', value: 'color-mix(in srgb, #ffd400 20%, var(--neutral-10, #fafafa))' },
            { id: 'orange', value: 'color-mix(in srgb, var(--warning, #ad5f00) 20%, var(--neutral-10, #fafafa))' },
            { id: 'red', value: 'color-mix(in srgb, var(--error, #de1b1b) 20%, var(--neutral-10, #fafafa))' },
            { id: 'green', value: 'color-mix(in srgb, var(--success, #038537) 20%, var(--neutral-10, #fafafa))' },
            { id: 'blue', value: 'color-mix(in srgb, var(--info, #3272d9) 20%, var(--neutral-10, #fafafa))' }
        ]);
    });
});

describe('safeCssColor: what a palette value may hold', () => {
    it('accepts colour syntax, collapsing whitespace', () => {
        expect(safeCssColor('  #C00000 ')).toBe('#C00000');
        expect(safeCssColor('var(--error,   #de1b1b)')).toBe('var(--error, #de1b1b)');
        expect(safeCssColor('rgb(200 0 0 / 50%)')).toBe('rgb(200 0 0 / 50%)');
        expect(safeCssColor(YELLOW)).toBe(YELLOW);
    });

    it('rejects anything that could leave the declaration or load something', () => {
        for (const bad of [
            'red; background: url(x)', 'red}', 'red !important', 'url(https://evil.example/x.png)',
            'image-set("x.png" 1x)', 'expression(alert(1))', '"red"', 'red\\', 'attr(data-x)', '', '   ', 'a'.repeat(201)
        ]) {
            expect(safeCssColor(bad)).toBeNull();
        }
        expect(safeCssColor(42)).toBeNull();
        expect(safeCssColor(null)).toBeNull();
    });
});

describe('matchPalette: only palette colours enter the document', () => {
    it('returns the palette spelling for a match, ignoring case and spacing', () => {
        expect(matchPalette(RED, PALETTES.color)).toBe(RED);
        expect(matchPalette('COLOR-MIX(IN SRGB,VAR(--ERROR,#DE1B1B) 60%,VAR(--NEUTRAL-90,#323232))', PALETTES.color)).toBe(RED);
        expect(matchPalette(' color-mix( in srgb , var( --error , #de1b1b ) 60% , var(--neutral-90, #323232) ) ', PALETTES.color)).toBe(RED);
    });

    it('matches the browser\'s spelling of a palette colour, as a saved note holds it', () => {
        // What a browser writes into a style attribute: literal colours as
        // rgb(), values with var() as written.
        const browser = (v: string): string => (v.toLowerCase() === '#c00000' ? 'rgb(192, 0, 0)' : v);
        const own = [{ value: '#C00000', name: 'Alarm' }];
        expect(matchPalette('rgb(192, 0, 0)', own, browser)).toBe('#C00000');
        expect(matchPalette('#c00000', own, browser)).toBe('#C00000');
        expect(matchPalette('rgb(192, 0, 1)', own, browser)).toBeNull();
        expect(matchPalette('rgb(192, 0, 0)', own)).toBeNull();
    });

    it('drops a colour outside the palette, even one that looks the same on screen', () => {
        expect(matchPalette('red', PALETTES.color)).toBeNull();
        expect(matchPalette('#de1b1b', PALETTES.color)).toBeNull();
        expect(matchPalette('var(--error)', PALETTES.color)).toBeNull();
        expect(matchPalette('var(--error, #de1b1b)', PALETTES.color)).toBeNull();
        expect(matchPalette(null, PALETTES.color)).toBeNull();
    });
});

describe('resolvePalette: config.palette as bound', () => {
    it('falls back to the built-in palette, named in the locale', () => {
        const nl = resolvePalette('color', [], rtePaletteNames('nl-BE'));
        expect(nl.map((e) => e.value)).toEqual(BUILT_IN_PALETTES.color.map((b) => b.value));
        expect(nl[0]).toEqual({ value: RED, name: 'Rood' });
        expect(resolvePalette('highlight', undefined, EN)[0]).toEqual({ value: YELLOW, name: 'Yellow' });
    });

    it('replaces the built-in palette with the configured entries, in order', () => {
        const green = BUILT_IN_PALETTES.color[2].value;
        const blue = BUILT_IN_PALETTES.color[3].value;
        expect(resolvePalette('color', [
            { value: '#c00000', name: 'Alarm' },
            { value: green },
            { value: blue },
            { value: '#123456' }
        ], EN)).toEqual([
            { value: '#c00000', name: 'Alarm' },
            { value: green, name: 'Green' },
            { value: blue, name: 'Blue' },
            { value: '#123456', name: '#123456' }
        ]);
    });

    it('drops unsafe and repeated values and non-objects; nothing left means the built-in palette', () => {
        expect(resolvePalette('color', [{ value: 'red' }, { value: 'RED', name: 'twice' }, { value: 'red;x:y' }], EN))
            .toEqual([{ value: 'red', name: 'red' }]);
        expect(resolvePalette('color', [{ value: 'url(x)' }, { name: 'no value' }, null, 7, '#c00000'], EN))
            .toEqual(PALETTES.color);
    });
});

describe('mapRteProps: palettes and features', () => {
    const read = (data: object) => mapRteProps(stubReader(data) as unknown as PropertyTree);

    it('turns both features on by default, with the built-in palettes', () => {
        const p = read({});
        expect(p.features.color).toBe(true);
        expect(p.features.highlight).toBe(true);
        expect(p.palette).toEqual(PALETTES);
    });

    it('reads each palette on its own', () => {
        const p = read({ config: { locale: 'de', palette: { highlight: [{ value: '#fff3a0', name: 'Gelb hell' }] } } });
        expect(p.palette.highlight).toEqual([{ value: '#fff3a0', name: 'Gelb hell' }]);
        expect(p.palette.color[0]).toEqual({ value: RED, name: 'Rot' });
    });
});

describe('text colour in the schema', () => {
    const s = schema();

    it('round-trips a palette colour exactly', () => {
        const attrs = parse(s, 'textStyle', { style: `color: ${RED}` });
        expect(attrs).toEqual({ color: RED });
        const [tag, out] = render(s, 'textStyle', attrs as Record<string, unknown>);
        expect(tag).toBe('span');
        expect(out.style).toBe(`color: ${RED}`);
        expect(parse(s, 'textStyle', { style: out.style })).toEqual({ color: RED });
    });

    it('stores the palette spelling of a colour written differently', () => {
        expect(parse(s, 'textStyle', { style: `COLOR:${RED.toUpperCase().replace(/, /g, ',')}` })).toEqual({ color: RED });
    });

    it('drops a pasted colour outside the palette, span and all', () => {
        expect(parse(s, 'textStyle', { style: 'color:red' })).toBe(false);
        expect(parse(s, 'textStyle', { style: 'color: rgb(222, 27, 27)' })).toBe(false);
        expect(parse(s, 'textStyle', { style: 'font-weight: bold' })).toBe(false);
    });

    it('keeps only the colour of a crafted style attribute', () => {
        const crafted = `position: fixed; inset: 0; color: ${RED}; background: url(https://evil.example/x.png)`;
        const attrs = parse(s, 'textStyle', { style: crafted, onclick: 'alert(1)' });
        expect(attrs).toEqual({ color: RED });
        const [, out] = render(s, 'textStyle', attrs as Record<string, unknown>);
        expect(out).toEqual({ style: `color: ${RED}` });
    });

    it('cannot smuggle a declaration through the colour value', () => {
        expect(parse(s, 'textStyle', { style: `color: ${RED} !important` })).toBe(false);
        expect(parse(s, 'textStyle', { style: 'color: var(--error, #de1b1b)}body{display:none' })).toBe(false);
    });

    it('renders nothing for a colour that is not in the palette', () => {
        expect(render(s, 'textStyle', { color: 'red; position: fixed' })[1]).toEqual({});
    });

    it('drops every colour with the feature off', () => {
        const off = schema({ features: { color: false } });
        expect(off.marks.textStyle).toBeUndefined();
        // Fonts keep the span; the colour still goes.
        const fonts = schema({ features: { color: false }, fonts: ['Consolas'] });
        expect(parse(fonts, 'textStyle', { style: `color: ${RED}` })).toBe(false);
        expect(parse(fonts, 'textStyle', { style: `color: ${RED}; font-family: Consolas` })).toEqual({ fontFamily: 'Consolas' });
    });

    it('holds a read-only display to the palette too', () => {
        const display = schema({ editable: false });
        expect(parse(display, 'textStyle', { style: 'color: red' })).toBe(false);
        expect(parse(display, 'textStyle', { style: 'color: red; font-family: Consolas' })).toEqual({ fontFamily: 'Consolas' });
        expect(parse(display, 'textStyle', { style: `color: ${RED}` })).toEqual({ color: RED });
    });

    it('follows a configured palette', () => {
        const own = schema({ palette: { ...PALETTES, color: [{ value: '#c00000', name: 'Alarm' }] } });
        expect(parse(own, 'textStyle', { style: 'color: #C00000' })).toEqual({ color: '#c00000' });
        expect(parse(own, 'textStyle', { style: `color: ${RED}` })).toBe(false);
    });
});

describe('highlight in the schema', () => {
    const s = schema();

    it('round-trips a palette highlight exactly', () => {
        const attrs = parse(s, 'highlight', { 'data-color': YELLOW });
        expect(attrs).toEqual({ color: YELLOW });
        const [tag, out] = render(s, 'highlight', attrs as Record<string, unknown>);
        expect(tag).toBe('mark');
        expect(out).toEqual({ 'data-color': YELLOW, style: `background-color: ${YELLOW}; color: inherit` });
        expect(parse(s, 'highlight', out)).toEqual({ color: YELLOW });
    });

    it('reads the background colour when data-color is missing', () => {
        expect(parse(s, 'highlight', { style: `background-color: ${YELLOW}` })).toEqual({ color: YELLOW });
    });

    it('drops a mark without a palette colour', () => {
        expect(parse(s, 'highlight', {})).toBe(false);
        expect(parse(s, 'highlight', { style: 'background-color: yellow' })).toBe(false);
        expect(parse(s, 'highlight', { 'data-color': 'yellow; position: fixed' })).toBe(false);
    });

    it('keeps only the colour of a crafted mark', () => {
        const attrs = parse(s, 'highlight', {
            'data-color': YELLOW, style: 'position: fixed; inset: 0; background: url(https://evil.example/x.png)', class: 'evil'
        });
        expect(attrs).toEqual({ color: YELLOW });
    });

    it('has no highlight mark with the feature off', () => {
        expect(schema({ features: { highlight: false } }).marks.highlight).toBeUndefined();
    });

    it('rebuilds the editor when either feature changes', () => {
        expect(schemaFeaturesKey({ ...ALL_FEATURES, color: false })).not.toBe(schemaFeaturesKey(ALL_FEATURES));
        expect(schemaFeaturesKey({ ...ALL_FEATURES, highlight: false })).not.toBe(schemaFeaturesKey(ALL_FEATURES));
    });
});

describe('paletteKey: the swatch popup from the keyboard', () => {
    // 8 swatches in rows of 6, then the remove entry (index 8).
    const k = (key: string, i: number) => paletteKey(key, i, 8, PALETTE_COLS);

    it('steps through every entry with Left and Right, wrapping', () => {
        expect(k('ArrowRight', 0)).toEqual({ kind: 'move', index: 1 });
        expect(k('ArrowRight', 8)).toEqual({ kind: 'move', index: 0 });
        expect(k('ArrowLeft', 0)).toEqual({ kind: 'move', index: 8 });
    });

    it('moves a row with Up and Down, reaching the remove entry last', () => {
        expect(k('ArrowDown', 1)).toEqual({ kind: 'move', index: 7 });
        expect(k('ArrowDown', 3)).toEqual({ kind: 'move', index: 8 });
        expect(k('ArrowDown', 7)).toEqual({ kind: 'move', index: 8 });
        expect(k('ArrowDown', 8)).toBeNull();
        expect(k('ArrowUp', 7)).toEqual({ kind: 'move', index: 1 });
        expect(k('ArrowUp', 2)).toBeNull();
        expect(k('ArrowUp', 8)).toEqual({ kind: 'move', index: 6 });
    });

    it('jumps with Home and End, picks with Enter and Space, closes with Escape and Tab', () => {
        expect(k('Home', 5)).toEqual({ kind: 'move', index: 0 });
        expect(k('End', 0)).toEqual({ kind: 'move', index: 8 });
        expect(k('Enter', 3)).toEqual({ kind: 'pick' });
        expect(k(' ', 8)).toEqual({ kind: 'pick' });
        expect(k('Escape', 3)).toEqual({ kind: 'close' });
        expect(k('Tab', 3)).toEqual({ kind: 'close' });
        expect(k('a', 3)).toBeNull();
    });

    it('works with a palette shorter than a row', () => {
        expect(paletteKey('ArrowDown', 2, 5, PALETTE_COLS)).toEqual({ kind: 'move', index: 5 });
        expect(paletteKey('ArrowUp', 5, 5, PALETTE_COLS)).toEqual({ kind: 'move', index: 0 });
    });
});
