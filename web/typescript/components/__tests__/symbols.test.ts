import { DEFAULT_SYMBOL_GROUPS, SymbolGroupId, readSymbolConfig, resolveSymbolGroups } from '../../shared/symbols';
import { symbolGroupNames } from '../../shared/labels/symbols';
import { mapRteProps } from '../richtext/richTextProps';
import { propertyTreeReader, stubReader } from './_stubReader';

const EN = symbolGroupNames('en');
const ids = (groups: ReadonlyArray<{ id: string }>) => groups.map((g) => g.id);
const resolve = (raw: unknown, locale = 'en') => resolveSymbolGroups(readSymbolConfig(raw), symbolGroupNames(locale));

describe('the built-in symbol table', () => {
    it('offers the groups the issue asks for, each with symbols and no duplicates', () => {
        const builtIn = ids(DEFAULT_SYMBOL_GROUPS);
        ['degree', 'fraction', 'greekLower', 'greekUpper', 'resistance', 'capacitance',
            'power', 'pressure', 'temperature', 'length', 'math'].forEach((id) => expect(builtIn).toContain(id));
        DEFAULT_SYMBOL_GROUPS.forEach((g) => {
            expect(g.symbols.length).toBeGreaterThan(0);
            expect(new Set(g.symbols).size).toBe(g.symbols.length);
        });
    });

    it('uses one code point per look-alike: Ω is U+03A9 and µ is U+00B5', () => {
        const all = DEFAULT_SYMBOL_GROUPS.map((g) => g.symbols.join('')).join('');
        expect(all).not.toContain('\u2126');   // ohm sign
        expect(all).toContain('\u03A9');       // Greek capital omega
        expect(all).not.toMatch(/\u03BC[a-zA-Z]/);   // Greek mu used as the micro prefix
        expect(DEFAULT_SYMBOL_GROUPS.find((g) => g.id === 'capacitance')!.symbols).toContain('\u00B5F');
    });

    it('has a name for every built-in group in every bundled language', () => {
        ['en', 'fr', 'de', 'es', 'nl', 'it', 'pt'].forEach((lang) => {
            const names = symbolGroupNames(lang);
            DEFAULT_SYMBOL_GROUPS.forEach((g) => expect(names[g.id as SymbolGroupId]).toBeTruthy());
            expect(Object.keys(names).sort()).toEqual(ids(DEFAULT_SYMBOL_GROUPS).sort());
        });
        expect(symbolGroupNames('nl-BE').resistance).toBe('Weerstand');
        expect(symbolGroupNames('xx')).toEqual(EN);
    });
});

describe('config.symbols', () => {
    it('unset: the built-in groups in order, named for the locale', () => {
        const groups = resolve(undefined, 'fr');
        expect(ids(groups)).toEqual(ids(DEFAULT_SYMBOL_GROUPS));
        expect(groups.find((g) => g.id === 'resistance')!.name).toBe('Résistance');
        expect(groups.find((g) => g.id === 'resistance')!.symbols).toEqual(['mΩ', 'Ω', 'kΩ', 'MΩ']);
    });

    it('extend: a new group is appended after the built-in ones', () => {
        const groups = resolve({ groups: [{ id: 'site', name: 'Site', symbols: ['P-101', '✓'] }] });
        expect(ids(groups)).toEqual([...ids(DEFAULT_SYMBOL_GROUPS), 'site']);
        expect(groups[groups.length - 1]).toEqual({ id: 'site', name: 'Site', symbols: ['P-101', '✓'] });
    });

    it('extend: a built-in id replaces that group in place and keeps its translated name', () => {
        const groups = resolve({ mode: 'extend', groups: [{ id: 'pressure', symbols: ['bar', 'barg'] }] }, 'de');
        const at = ids(DEFAULT_SYMBOL_GROUPS).indexOf('pressure');
        expect(groups[at]).toEqual({ id: 'pressure', name: 'Druck', symbols: ['bar', 'barg'] });
        expect(groups).toHaveLength(DEFAULT_SYMBOL_GROUPS.length);
    });

    it('extend: a built-in id can rename the group, and an empty list hides it', () => {
        const groups = resolve({
            groups: [{ id: 'degree', name: 'Angle', symbols: ['°'] }, { id: 'greekUpper', symbols: [] }]
        });
        expect(groups[0]).toEqual({ id: 'degree', name: 'Angle', symbols: ['°'] });
        expect(ids(groups)).not.toContain('greekUpper');
    });

    it('extend: a name alone renames a built-in group and keeps its symbols', () => {
        const groups = resolve({ groups: [{ id: 'degree', name: 'Angle' }] });
        expect(groups[0]).toEqual({ id: 'degree', name: 'Angle', symbols: ['°', '′', '″'] });
        expect(groups).toHaveLength(DEFAULT_SYMBOL_GROUPS.length);
    });

    it('a missing symbols list keeps the symbols, only an explicit empty one hides the group', () => {
        expect(ids(resolve({ groups: [{ id: 'flow', symbols: null }] }))).toContain('flow');
        expect(ids(resolve({ groups: [{ id: 'flow', symbols: [] }] }))).not.toContain('flow');
    });

    it('a later entry with the same id updates the earlier one', () => {
        const groups = resolve({
            mode: 'replace',
            groups: [
                { id: 'site', name: 'Site', symbols: ['P-101'] },
                { id: 'site', symbols: ['P-102'] },
                { id: 'site', name: 'Line 3' }
            ]
        });
        expect(groups).toEqual([{ id: 'site', name: 'Line 3', symbols: ['P-102'] }]);
    });

    it('replace: a built-in id without symbols brings that built-in group back', () => {
        const groups = resolve({ mode: 'replace', groups: [{ id: 'pressure' }, { id: 'site', name: 'Site' }] }, 'fr');
        expect(groups).toEqual([{ id: 'pressure', name: 'Pression', symbols: DEFAULT_SYMBOL_GROUPS.find((g) => g.id === 'pressure')!.symbols }]);
    });

    it('an id that is an Object.prototype member is just an id', () => {
        const groups = resolve({ mode: 'replace', groups: [{ id: 'constructor', symbols: ['a'] }, { id: 'toString', symbols: ['b'] }] });
        expect(groups.map((g) => g.name)).toEqual(['constructor', 'toString']);
    });

    it('replace: only the configured groups', () => {
        const groups = resolve({
            mode: 'replace',
            groups: [{ id: 'resistance', symbols: ['Ω'] }, { name: 'Line 3', symbols: ['L3-A', 'L3-B'] }]
        });
        expect(groups).toEqual([
            { id: 'resistance', name: 'Resistance', symbols: ['Ω'] },
            { id: '', name: 'Line 3', symbols: ['L3-A', 'L3-B'] }
        ]);
    });

    it('a group without a name falls back to its id, then to its first symbols', () => {
        const groups = resolve({ mode: 'replace', groups: [{ id: 'units', symbols: ['a'] }, { symbols: ['x', 'y', 'z', 'w'] }] });
        expect(groups.map((g) => g.name)).toEqual(['units', 'x y z']);
    });

    it('drops empty and repeated entries, and tolerates junk values', () => {
        const groups = resolve({ mode: 'replace', groups: [{ id: 'g', symbols: ['°', '', null, '°', 5] }, null, 'x'] });
        expect(groups).toEqual([{ id: 'g', name: 'g', symbols: ['°', '5'] }]);
        expect(ids(resolve({ mode: 'bogus', groups: 'nope' }))).toEqual(ids(DEFAULT_SYMBOL_GROUPS));
    });

    it('resolving never changes the shared table', () => {
        resolve({ groups: [{ id: 'math', symbols: ['∫'] }] });
        expect(DEFAULT_SYMBOL_GROUPS.find((g) => g.id === 'math')!.symbols).toContain('±');
    });
});

describe('mapRteProps: the editor reads config.symbols and config.features.symbols', () => {
    const map = (data: unknown) => mapRteProps(stubReader(data) as unknown as Parameters<typeof mapRteProps>[0]);

    it('defaults: the menu is on with every built-in group, in English', () => {
        const p = map({});
        expect(p.features.symbols).toBe(true);
        expect(p.labels.symbols).toBe('Symbols');
        expect(ids(p.symbolGroups)).toEqual(ids(DEFAULT_SYMBOL_GROUPS));
        expect(p.symbolGroups[0].name).toBe(EN.degree);
    });

    it('a config.symbols that is not an object gives the built-in groups, as a bad-quality binding does', () => {
        [null, 'text', [], 5, { mode: null, groups: null }].forEach((symbols) => {
            const p = mapRteProps(propertyTreeReader({ config: { symbols } }) as unknown as Parameters<typeof mapRteProps>[0]);
            expect(ids(p.symbolGroups)).toEqual(ids(DEFAULT_SYMBOL_GROUPS));
        });
    });

    it('feature off, locale, label override and custom groups', () => {
        const p = map({
            config: {
                locale: 'nl-BE',
                features: { symbols: false },
                labels: { symbols: 'Tekens' },
                symbols: { mode: 'replace', groups: [{ id: 'flow', symbols: ['m³/h'] }] }
            }
        });
        expect(p.features.symbols).toBe(false);
        expect(p.labels.symbols).toBe('Tekens');
        expect(p.symbolGroups).toEqual([{ id: 'flow', name: 'Debiet', symbols: ['m³/h'] }]);
    });
});
