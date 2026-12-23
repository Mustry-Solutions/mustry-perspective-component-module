// Names of the built-in engineering symbol groups (shared/symbols.ts), per
// locale. Shared by every component that offers the symbol table, so the names
// are translated once. A configured group's own `name` wins over these.
import { primaryLang } from './common';
import { SymbolGroupId } from '../symbols';

export type SymbolGroupNames = { [K in SymbolGroupId]: string };

const PACKS: { [lang: string]: SymbolGroupNames } = {
    en: {
        degree: 'Degree', temperature: 'Temperature', fraction: 'Fractions', math: 'Math',
        greekLower: 'Greek (lower case)', greekUpper: 'Greek (upper case)',
        resistance: 'Resistance', capacitance: 'Capacitance', voltage: 'Voltage', current: 'Current',
        power: 'Power', pressure: 'Pressure', length: 'Length', flow: 'Flow'
    },
    fr: {
        degree: 'Degré', temperature: 'Température', fraction: 'Fractions', math: 'Maths',
        greekLower: 'Grec (minuscules)', greekUpper: 'Grec (majuscules)',
        resistance: 'Résistance', capacitance: 'Capacité', voltage: 'Tension', current: 'Courant',
        power: 'Puissance', pressure: 'Pression', length: 'Longueur', flow: 'Débit'
    },
    de: {
        degree: 'Grad', temperature: 'Temperatur', fraction: 'Brüche', math: 'Mathematik',
        greekLower: 'Griechisch (klein)', greekUpper: 'Griechisch (groß)',
        resistance: 'Widerstand', capacitance: 'Kapazität', voltage: 'Spannung', current: 'Strom',
        power: 'Leistung', pressure: 'Druck', length: 'Länge', flow: 'Durchfluss'
    },
    es: {
        degree: 'Grado', temperature: 'Temperatura', fraction: 'Fracciones', math: 'Matemáticas',
        greekLower: 'Griego (minúsculas)', greekUpper: 'Griego (mayúsculas)',
        resistance: 'Resistencia', capacitance: 'Capacidad', voltage: 'Tensión', current: 'Corriente',
        power: 'Potencia', pressure: 'Presión', length: 'Longitud', flow: 'Caudal'
    },
    nl: {
        degree: 'Graden', temperature: 'Temperatuur', fraction: 'Breuken', math: 'Wiskunde',
        greekLower: 'Grieks (kleine letters)', greekUpper: 'Grieks (hoofdletters)',
        resistance: 'Weerstand', capacitance: 'Capaciteit', voltage: 'Spanning', current: 'Stroom',
        power: 'Vermogen', pressure: 'Druk', length: 'Lengte', flow: 'Debiet'
    },
    it: {
        degree: 'Grado', temperature: 'Temperatura', fraction: 'Frazioni', math: 'Matematica',
        greekLower: 'Greco (minuscole)', greekUpper: 'Greco (maiuscole)',
        resistance: 'Resistenza', capacitance: 'Capacità', voltage: 'Tensione', current: 'Corrente',
        power: 'Potenza', pressure: 'Pressione', length: 'Lunghezza', flow: 'Portata'
    },
    pt: {
        degree: 'Grau', temperature: 'Temperatura', fraction: 'Frações', math: 'Matemática',
        greekLower: 'Grego (minúsculas)', greekUpper: 'Grego (maiúsculas)',
        resistance: 'Resistência', capacitance: 'Capacitância', voltage: 'Tensão', current: 'Corrente',
        power: 'Potência', pressure: 'Pressão', length: 'Comprimento', flow: 'Vazão'
    }
};

/** The built-in symbol group names for a locale (English when not bundled). */
export function symbolGroupNames(locale: string): SymbolGroupNames {
    return PACKS[primaryLang(locale)] || PACKS.en;
}
