// Pure layout definitions for the alphanumeric (text) keyboard — no DOM, no
// React (node-tested). getRows() returns the key grid for a text layout + the
// active layer (+ shift), so the component just renders what it's given and the
// character/behaviour rules stay here and testable. The numeric keypad has its
// own grid in KeypadKeys; this is the QWERTY side.
import { NamedSymbolGroup } from '../../shared/symbols';

export type KeyAction = 'char' | 'backspace' | 'enter' | 'shift' | 'space' | 'layer';
/** 'symbols' is the ?123 layer (digits and punctuation); 'engineering' shows the
 *  shared engineering symbol groups (°, Ω, kPa), one page at a time. */
export type KeyLayer = 'letters' | 'symbols' | 'engineering';
export type TextLayout = 'text' | 'email' | 'url';

export interface KeyDef {
    /** Text shown on the key. */
    label: string;
    /** Accessible name, for a key whose label doesn't say what it does. */
    name?: string;
    /** Character inserted (for 'char' / 'space'); absent for control keys. */
    value?: string;
    action: KeyAction;
    /** For a 'layer' key: which layer to switch to. */
    layer?: KeyLayer;
    /** Relative width (default 1). */
    flex?: number;
    /** Semantic class hint for styling ('control' keys look different). */
    kind?: 'control' | 'accent' | 'symbol';
}

/** One page of the engineering layer: a symbol group, or part of a large one. */
export interface SymbolPage {
    name: string;
    /** Always SYMBOL_PAGE_ROWS rows, so the keyboard keeps its height. */
    rows: string[][];
}

/** What the text layout needs to offer the engineering layer. */
export interface SymbolLayer {
    /** Accessible name of the key that opens the layer. */
    label: string;
    /** No pages = the layer (and its key) is not offered. */
    pages: SymbolPage[];
    /** Index of the selected page. */
    page: number;
}

const c = (ch: string): KeyDef => ({ label: ch, value: ch, action: 'char' });

const LETTER_ROWS = [
    'qwertyuiop'.split(''),
    'asdfghjkl'.split(''),
    'zxcvbnm'.split('')
];

// Email/url need _, +, #, %, =, ~ (john_doe@…, a+b@…, ?id=5, #frag, %20, ~user).
// The letters layer has none of these; keep them on the shared symbols page so
// plain text can type them too.
const SYMBOL_ROWS = [
    '1234567890'.split(''),
    ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
    ['.', ',', '?', '!', "'", '_', '=', '+', '#', '%', '~']
];

const SHIFT: KeyDef = { label: '⇧', action: 'shift', flex: 1.5, kind: 'control' };
const BACKSPACE: KeyDef = { label: '⌫', action: 'backspace', flex: 1.5, kind: 'control' };
const ENTER = (label: string): KeyDef => ({ label, action: 'enter', flex: 2, kind: 'accent' });
const TO_SYMBOLS: KeyDef = { label: '?123', action: 'layer', layer: 'symbols', flex: 1.6, kind: 'control' };
const TO_LETTERS: KeyDef = { label: 'ABC', action: 'layer', layer: 'letters', flex: 1.6, kind: 'control' };

const TO_ENGINEERING = (name: string): KeyDef =>
    ({ label: 'Ω', name, action: 'layer', layer: 'engineering', flex: 1.2, kind: 'control' });
const SPACE = (flex: number): KeyDef => ({ label: 'space', value: ' ', action: 'space', flex });

const NO_SYMBOLS: SymbolLayer = { label: '', pages: [], page: 0 };

const SYMBOL_PAGE_ROWS = 2;
// Single characters go ten to a row, like the letters; units ('l/min') need
// wider keys.
const MAX_CHARS_PER_ROW = 10;
const MAX_UNITS_PER_ROW = 5;

/**
 * The symbol groups as pages for the engineering layer. A group too large for
 * keys the size of the letter keys is split evenly over several pages, named
 * '<group> 1/2', rather than shrinking the keys or scrolling them.
 */
export function symbolPages(groups: NamedSymbolGroup[]): SymbolPage[] {
    const pages: SymbolPage[] = [];
    groups.forEach((g) => {
        const single = g.symbols.every((s) => Array.from(s).length === 1);
        const capacity = SYMBOL_PAGE_ROWS * (single ? MAX_CHARS_PER_ROW : MAX_UNITS_PER_ROW);
        const count = Math.ceil(g.symbols.length / capacity);
        const perPage = Math.ceil(g.symbols.length / count);
        for (let i = 0; i < count; i++) {
            const symbols = g.symbols.slice(i * perPage, (i + 1) * perPage);
            const perRow = Math.ceil(symbols.length / SYMBOL_PAGE_ROWS);
            pages.push({
                name: count > 1 ? `${g.name} ${i + 1}/${count}` : g.name,
                rows: [symbols.slice(0, perRow), symbols.slice(perRow)]
            });
        }
    });
    return pages;
}

/** The index of the symbol page to show, or -1 when another layer shows. The
 *  layer and page are kept while the props change, so either can be stale. */
export function shownSymbolPage(layer: KeyLayer, symbols: SymbolLayer): number {
    return layer === 'engineering' ? Math.min(symbols.page, symbols.pages.length - 1) : -1;
}

/** The convenience key on the bottom row that changes with the layout. */
function bottomExtras(layout: TextLayout): KeyDef[] {
    if (layout === 'email') {
        return [c('@'), { label: '.com', value: '.com', action: 'char', flex: 1.4 }];
    }
    if (layout === 'url') {
        return [c('/'), { label: '.com', value: '.com', action: 'char', flex: 1.4 }];
    }
    return [c(','), c('.')];
}

/**
 * The key rows for a text layout + layer. `shift` upper-cases letters (letters
 * layer only). The component owns the shift/layer state and just re-renders.
 * `symbols` adds the engineering layer: a key that opens it on the other two
 * layers, and its own rows.
 */
export function getRows(
    layout: TextLayout, layer: KeyLayer, shift: boolean, enterLabel: string, symbols: SymbolLayer = NO_SYMBOLS
): KeyDef[][] {
    const page = shownSymbolPage(layer, symbols);
    if (page >= 0) {
        return [
            ...symbols.pages[page].rows.map((row) => row.map((s): KeyDef => ({ ...c(s), kind: 'symbol' }))),
            // ABC sits where the letters layer has the key that opens this one.
            [TO_SYMBOLS, TO_LETTERS, SPACE(2), BACKSPACE, ENTER(enterLabel)]
        ];
    }
    // The space key gives up the width of the Ω key, so that a translated Enter
    // ('Eingabe') still fits on a narrow panel.
    const offered = symbols.pages.length > 0;
    const toEngineering = offered ? [TO_ENGINEERING(symbols.label)] : [];
    if (layer === 'symbols') {
        const [extraA, extraB] = bottomExtras(layout);
        return [
            SYMBOL_ROWS[0].map(c),
            SYMBOL_ROWS[1].map(c),
            [TO_LETTERS, ...SYMBOL_ROWS[2].map(c), BACKSPACE],
            [...toEngineering, extraA, SPACE(offered ? 3 : 4), extraB, ENTER(enterLabel)]
        ];
    }
    // letters
    const up = (ch: string): KeyDef => (shift ? c(ch.toUpperCase()) : c(ch));
    const [extraA, extraB] = bottomExtras(layout);
    return [
        LETTER_ROWS[0].map(up),
        LETTER_ROWS[1].map(up),
        [SHIFT, ...LETTER_ROWS[2].map(up), BACKSPACE],
        [TO_SYMBOLS, ...toEngineering, extraA, SPACE(offered ? 2 : 4), extraB, ENTER(enterLabel)]
    ];
}

/** Append a character (or a whole multi-character key: '.com', 'kΩ') to the draft, respecting an optional max length (0 = unlimited). */
export function appendChar(draft: string, ch: string, maxLength: number): string {
    if (maxLength > 0 && draft.length + ch.length > maxLength) {
        return draft;
    }
    return draft + ch;
}

/** Remove the last character, also of a multi-character key: the draft is plain
 *  text and doesn't know which key typed it. By code point, so a configured
 *  symbol outside the BMP never leaves half a character behind. */
export function backspaceText(draft: string): string {
    return Array.from(draft).slice(0, -1).join('');
}
