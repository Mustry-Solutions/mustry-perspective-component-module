import { mapKeyboardProps } from '../keyboard/keyboardProps';
import { propertyTreeReader, stubReader } from './_stubReader';

describe('mapKeyboardProps: placeholder (#153)', () => {
    it('follows config.locale when unset', () => {
        expect(mapKeyboardProps(stubReader({})).labels.placeholder).toBe('Tap to enter…');
        expect(mapKeyboardProps(stubReader({ config: { locale: 'fr-BE' } })).labels.placeholder)
            .toBe('Touchez pour saisir…');
        expect(mapKeyboardProps(stubReader({ config: { locale: 'xx' } })).labels.placeholder)
            .toBe('Tap to enter…');
    });
    it('the old materialized English default does not shadow the locale pack', () => {
        const p = mapKeyboardProps(stubReader({ config: { locale: 'de', placeholder: 'Tap to enter…' } }));
        expect(p.labels.placeholder).toBe('Tippen zum Eingeben…');
    });
    it('a set config.placeholder wins', () => {
        const p = mapKeyboardProps(stubReader({ config: { locale: 'nl', placeholder: 'Naam…' } }));
        expect(p.labels.placeholder).toBe('Naam…');
    });
    it('every bundled language has its own placeholder', () => {
        const seen = ['en', 'fr', 'de', 'es', 'nl', 'it', 'pt']
            .map((locale) => mapKeyboardProps(stubReader({ config: { locale } })).labels.placeholder);
        seen.forEach((s) => expect(s).not.toBe(''));
        expect(new Set(seen).size).toBe(seen.length);
    });
    it('other labels still come from config.labels', () => {
        const p = mapKeyboardProps(stubReader({ config: { locale: 'fr', labels: { enter: 'OK' } } }));
        expect(p.labels.enter).toBe('OK');
        expect(p.labels.clear).toBe('Effacer');
    });
});

describe('mapKeyboardProps: symbols layer (#286)', () => {
    const names = (config: object) => mapKeyboardProps(stubReader({ config })).symbolPages.map((p) => p.name);

    it('the text layout offers the shared groups, named for the locale', () => {
        expect(names({ layout: 'text' })).toEqual(expect.arrayContaining(['Degree', 'Resistance', 'Greek (lower case) 1/2']));
        expect(names({ layout: 'text', locale: 'nl-BE' })).toContain('Weerstand');
    });
    it('no other layout offers any', () => {
        ['numpad', 'email', 'url', undefined].forEach((layout) => expect(names({ layout })).toEqual([]));
    });
    it('config.symbols changes the groups with the rich text editor rules', () => {
        const groups = [{ id: 'pressure', symbols: ['barg'] }, { id: 'site', name: 'Line 3', symbols: ['P-101'] }];
        const extended = names({ layout: 'text', symbols: { groups } });
        expect(extended).toContain('Degree');
        expect(extended[extended.length - 1]).toBe('Line 3');
        expect(names({ layout: 'text', symbols: { mode: 'replace', groups } })).toEqual(['Pressure', 'Line 3']);
        expect(names({ layout: 'text', symbols: { mode: 'replace' } })).toEqual([]);
    });
    it('a config.symbols that is not an object gives the built-in groups, as a bad-quality binding does', () => {
        const builtIn = names({ layout: 'text' });
        [null, 'text', [], 5, { mode: null, groups: null }].forEach((symbols) => {
            const p = mapKeyboardProps(propertyTreeReader({ config: { layout: 'text', symbols } }));
            expect(p.symbolPages.map((s) => s.name)).toEqual(builtIn);
        });
    });
    it('the new key names are translated and can be overridden', () => {
        const p = mapKeyboardProps(stubReader({ config: { locale: 'fr', labels: { nextGroup: 'Suivant' } } }));
        expect([p.labels.symbols, p.labels.previousGroup, p.labels.nextGroup]).toEqual(['Symboles', 'Groupe précédent', 'Suivant']);
    });
});
