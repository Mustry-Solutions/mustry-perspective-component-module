import { appendChar, backspaceText, getRows, KeyDef, KeyLayer, symbolPages } from '../keyboard/keyboardLayouts';

const flat = (rows: KeyDef[][]): KeyDef[] => rows.reduce((a, r) => a.concat(r), []);
const chars = (rows: KeyDef[][]): string =>
    flat(rows).filter((k) => k.action === 'char').map((k) => k.value).join('');

describe('getRows — letters layer', () => {
    it('has the full QWERTY letter set, lower-case by default', () => {
        const rows = getRows('text', 'letters', false, 'Enter');
        const letters = flat(rows).filter((k) => k.action === 'char' && /^[a-z]$/.test(k.value!));
        expect(letters.map((k) => k.value).join('')).toBe('qwertyuiopasdfghjklzxcvbnm');
    });
    it('upper-cases letters when shifted', () => {
        const rows = getRows('text', 'letters', true, 'Enter');
        const letters = flat(rows).filter((k) => k.action === 'char' && /^[A-Z]$/.test(k.value!));
        expect(letters.length).toBe(26);
        expect(chars(rows)).toContain('Q');
    });
    it('exposes shift, backspace, enter and a layer toggle', () => {
        const acts = flat(getRows('text', 'letters', false, 'Enter')).map((k) => k.action);
        expect(acts).toContain('shift');
        expect(acts).toContain('backspace');
        expect(acts).toContain('enter');
        expect(acts).toContain('space');
        expect(flat(getRows('text', 'letters', false, 'Enter')).some((k) => k.action === 'layer' && k.layer === 'symbols')).toBe(true);
    });
});

describe('getRows — symbols layer', () => {
    it('shows digits and can switch back to letters', () => {
        const rows = getRows('text', 'symbols', false, 'Enter');
        expect(chars(rows)).toContain('1234567890');
        expect(flat(rows).some((k) => k.action === 'layer' && k.layer === 'letters')).toBe(true);
    });
    it('exposes _, =, +, #, %, ~ so email and url addresses can be typed', () => {
        for (const layout of ['text', 'email', 'url'] as const) {
            const vals = new Set(flat(getRows(layout, 'symbols', false, 'Enter')).map((k) => k.value));
            for (const ch of ['_', '=', '+', '#', '%', '~']) {
                expect(vals.has(ch)).toBe(true);
            }
        }
    });
});

describe('getRows — layout extras', () => {
    it('email adds @ and .com', () => {
        const vals = flat(getRows('email', 'letters', false, 'Enter')).map((k) => k.value);
        expect(vals).toContain('@');
        expect(vals).toContain('.com');
    });
    it('url adds / and .com', () => {
        const vals = flat(getRows('url', 'letters', false, 'Enter')).map((k) => k.value);
        expect(vals).toContain('/');
        expect(vals).toContain('.com');
    });
    it('plain text has comma and period', () => {
        const vals = flat(getRows('text', 'letters', false, 'Enter')).map((k) => k.value);
        expect(vals).toContain(',');
        expect(vals).toContain('.');
    });
});

describe('symbols layer on the text layout (#286)', () => {
    const group = (name: string, symbols: string[]) => ({ id: name, name, symbols });
    const letters = (n: number): string[] => Array.from('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ').slice(0, n);
    const layer = (page = 0) => ({
        label: 'Symbols', page, pages: symbolPages([group('Resistance', ['mΩ', 'Ω', 'kΩ']), group('Degree', ['°'])])
    });
    const rowsOf = (l: KeyLayer, page = 0) => getRows('text', l, false, 'Enter', layer(page));
    const opensSymbols = (rows: KeyDef[][]) => flat(rows).filter((k) => k.layer === 'engineering');

    it('the letters and the ?123 layer both get a key that opens it, named by the label', () => {
        (['letters', 'symbols'] as const).forEach((l) => {
            expect(opensSymbols(rowsOf(l))).toHaveLength(1);
            expect(opensSymbols(rowsOf(l))[0].name).toBe('Symbols');
        });
    });

    it('shows the selected group, with the keys to go back, type a space, delete and commit', () => {
        const rows = rowsOf('engineering');
        expect(rows.slice(0, 2).map((r) => r.map((k) => k.value))).toEqual([['mΩ', 'Ω'], ['kΩ']]);
        expect(rows[2].map((k) => k.layer || k.action)).toEqual(['symbols', 'letters', 'space', 'backspace', 'enter']);
        expect(flat(rowsOf('engineering', 1)).filter((k) => k.action === 'char').map((k) => k.value)).toEqual(['°']);
    });

    it('a page that no longer exists shows the last one, and no pages at all shows the letters', () => {
        expect(rowsOf('engineering', 9)).toEqual(rowsOf('engineering', 1));
        const none = { label: 'Symbols', pages: [], page: 0 };
        expect(getRows('text', 'engineering', false, 'Enter', none)).toEqual(getRows('text', 'letters', false, 'Enter'));
        expect(opensSymbols(getRows('text', 'letters', false, 'Enter', none))).toHaveLength(0);
    });

    it('every page has two rows, never with more keys than the letter rows', () => {
        [1, 2, 3, 10, 20, 21, 24, 50].forEach((n) => {
            const pages = symbolPages([group('g', letters(n))]);
            pages.forEach((p) => {
                expect(p.rows).toHaveLength(2);
                p.rows.forEach((r) => expect(r.length).toBeLessThanOrEqual(10));
            });
            // Nothing lost, and still in order.
            expect(pages.map((p) => p.rows.map((r) => r.join('')).join('')).join('')).toBe(letters(n).join(''));
        });
    });

    it('splits a large group evenly over numbered pages', () => {
        const pages = symbolPages([group('Greek', letters(24)), group('Degree', ['°'])]);
        expect(pages.map((p) => p.name)).toEqual(['Greek 1/2', 'Greek 2/2', 'Degree']);
        expect(pages.map((p) => p.rows.map((r) => r.length))).toEqual([[6, 6], [6, 6], [1, 0]]);
    });

    it('gives multi-character entries at least a fifth of the width', () => {
        const pages = symbolPages([group('Site', letters(12).map((l) => `P-${l}`))]);
        expect(pages.map((p) => p.rows.map((r) => r.length))).toEqual([[3, 3], [3, 3]]);
    });
});

describe('appendChar / backspaceText', () => {
    it('appends and respects maxLength (0 = unlimited)', () => {
        expect(appendChar('ab', 'c', 0)).toBe('abc');
        expect(appendChar('abc', 'd', 3)).toBe('abc');       // at limit
        expect(appendChar('ab', '.com', 4)).toBe('ab');      // multi-char would overflow
        expect(appendChar('ab', '.com', 0)).toBe('ab.com');
    });
    it('a unit goes in whole or not at all', () => {
        expect(appendChar('47 ', 'kΩ', 5)).toBe('47 kΩ');
        expect(appendChar('470 ', 'kΩ', 5)).toBe('470 ');
    });
    it('backspace takes one character off a unit, and never half of one', () => {
        expect(backspaceText('47 kΩ')).toBe('47 k');
        expect(backspaceText('ok 😀')).toBe('ok ');
    });
    it('backspaces to empty', () => {
        expect(backspaceText('abc')).toBe('ab');
        expect(backspaceText('')).toBe('');
    });
});
