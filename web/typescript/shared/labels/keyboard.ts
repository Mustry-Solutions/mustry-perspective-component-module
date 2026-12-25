// Built-in UI-text pack for the On-Screen Keyboard. `config.locale` picks the
// default language (primary subtag, English fallback); `config.labels.*`
// overrides any single key, except `placeholder`, which `config.placeholder`
// overrides. Re-exported through shared/labelPacks.ts.
//
// Translations are pragmatic industrial-UI register, not native-reviewed; the
// per-key overrides exist so deployments can correct or rebrand them.

import { primaryLang } from './common';

export interface KeyboardLabels {
    enter: string;        // commit key
    clear: string;        // clear-all key
    backspace: string;    // backspace key aria-label
    sign: string;         // +/- key aria-label
    outOfRange: string;   // shown when the value is outside min/max
    placeholder: string;  // popover trigger text when the value is empty
    symbols: string;      // aria-label of the key that opens the symbols layer (glyph Ω)
    previousGroup: string; // symbols layer: previous group arrow aria-label
    nextGroup: string;    // symbols layer: next group arrow aria-label
}

const PACKS: { [lang: string]: KeyboardLabels } = {
    en: { enter: 'Enter', clear: 'Clear', backspace: 'Backspace', sign: 'Toggle sign', outOfRange: 'Out of range', placeholder: 'Tap to enter…', symbols: 'Symbols', previousGroup: 'Previous group', nextGroup: 'Next group' },
    fr: { enter: 'Entrée', clear: 'Effacer', backspace: 'Retour arrière', sign: 'Inverser le signe', outOfRange: 'Hors plage', placeholder: 'Touchez pour saisir…', symbols: 'Symboles', previousGroup: 'Groupe précédent', nextGroup: 'Groupe suivant' },
    de: { enter: 'Eingabe', clear: 'Löschen', backspace: 'Rücktaste', sign: 'Vorzeichen umschalten', outOfRange: 'Außerhalb des Bereichs', placeholder: 'Tippen zum Eingeben…', symbols: 'Symbole', previousGroup: 'Vorherige Gruppe', nextGroup: 'Nächste Gruppe' },
    es: { enter: 'Entrar', clear: 'Borrar', backspace: 'Retroceso', sign: 'Cambiar signo', outOfRange: 'Fuera de rango', placeholder: 'Toque para introducir…', symbols: 'Símbolos', previousGroup: 'Grupo anterior', nextGroup: 'Grupo siguiente' },
    nl: { enter: 'Enter', clear: 'Wissen', backspace: 'Backspace', sign: 'Teken omschakelen', outOfRange: 'Buiten bereik', placeholder: 'Tik om in te voeren…', symbols: 'Symbolen', previousGroup: 'Vorige groep', nextGroup: 'Volgende groep' },
    it: { enter: 'Invio', clear: 'Cancella', backspace: 'Backspace', sign: 'Inverti segno', outOfRange: 'Fuori intervallo', placeholder: 'Tocca per inserire…', symbols: 'Simboli', previousGroup: 'Gruppo precedente', nextGroup: 'Gruppo successivo' },
    pt: { enter: 'Enter', clear: 'Limpar', backspace: 'Retrocesso', sign: 'Inverter sinal', outOfRange: 'Fora do intervalo', placeholder: 'Toque para inserir…', symbols: 'Símbolos', previousGroup: 'Grupo anterior', nextGroup: 'Próximo grupo' }
};

export const EN_KEYBOARD_LABELS: KeyboardLabels = PACKS.en;

/** The keyboard's default label set for a locale (English when not bundled). */
export function keyboardLabelBase(locale: string): KeyboardLabels {
    return PACKS[primaryLang(locale)] || PACKS.en;
}
