// Built-in UI-text packs for the module's components. `config.locale` picks the
// default language (matched on the primary subtag: 'fr-BE' -> 'fr'; unknown ->
// English), and `config.labels.*` still overrides any individual key on top.
// Date, weekday and month names are NOT here — they come from Intl via the same
// locale. The label-set interfaces live here too so the shared layer has no
// dependency on any component.
//
// Translations are pragmatic industrial-UI register, not native-reviewed; per-key
// overrides exist precisely so deployments can correct or rebrand them.

import { primaryLang } from './common';

// --- pan & zoom view --------------------------------------------------------------

export interface PzLabels {
    zoomIn: string;
    zoomOut: string;
    home: string;                     // reset to config.home
    fit: string;                      // fit the whole content
    goTo: string;                     // POI list placeholder
    overview: string;                 // minimap aria-label
    back: string;                     // history: the previous view
    forward: string;                  // history: the next view
    poiGroup: string;                 // grouped edge indicator, '{n}' = count, '{name}' = most urgent POI
    poiPriority: string;              // edge indicator with a priority, '{name}' = POI or group, '{priority}' = name below
    diagnostic: string;               // alarm priority names
    low: string;
    medium: string;
    high: string;
    critical: string;
}

export const EN_PZ_LABELS: PzLabels = {
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    home: 'Reset view',
    fit: 'Fit to view',
    goTo: 'Go to…',
    overview: 'Overview',
    back: 'Previous view',
    forward: 'Next view',
    poiGroup: '{n} flagged, most urgent {name}',
    poiPriority: '{name}, priority {priority}',
    diagnostic: 'Diagnostic',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    critical: 'Critical',
};

const PZ_PACKS: { [lang: string]: PzLabels } = {
    fr: { zoomIn: 'Zoomer', zoomOut: 'Dézoomer', home: 'Réinitialiser la vue', fit: 'Ajuster à la vue', goTo: 'Aller à…', overview: 'Vue d’ensemble', back: 'Vue précédente', forward: 'Vue suivante', poiGroup: '{n} signalés, le plus urgent {name}', poiPriority: '{name}, priorité {priority}', diagnostic: 'Diagnostic', low: 'Basse', medium: 'Moyenne', high: 'Haute', critical: 'Critique' },
    de: { zoomIn: 'Vergrößern', zoomOut: 'Verkleinern', home: 'Ansicht zurücksetzen', fit: 'Einpassen', goTo: 'Gehe zu…', overview: 'Übersicht', back: 'Vorherige Ansicht', forward: 'Nächste Ansicht', poiGroup: '{n} markiert, am dringendsten {name}', poiPriority: '{name}, Priorität {priority}', diagnostic: 'Diagnose', low: 'Niedrig', medium: 'Mittel', high: 'Hoch', critical: 'Kritisch' },
    es: { zoomIn: 'Acercar', zoomOut: 'Alejar', home: 'Restablecer vista', fit: 'Ajustar a la vista', goTo: 'Ir a…', overview: 'Vista general', back: 'Vista anterior', forward: 'Vista siguiente', poiGroup: '{n} marcados, el más urgente {name}', poiPriority: '{name}, prioridad {priority}', diagnostic: 'Diagnóstico', low: 'Baja', medium: 'Media', high: 'Alta', critical: 'Crítica' },
    nl: { zoomIn: 'Inzoomen', zoomOut: 'Uitzoomen', home: 'Weergave herstellen', fit: 'Passend maken', goTo: 'Ga naar…', overview: 'Overzicht', back: 'Vorige weergave', forward: 'Volgende weergave', poiGroup: '{n} gemarkeerd, meest dringend {name}', poiPriority: '{name}, prioriteit {priority}', diagnostic: 'Diagnose', low: 'Laag', medium: 'Middel', high: 'Hoog', critical: 'Kritiek' },
    it: { zoomIn: 'Ingrandisci', zoomOut: 'Riduci', home: 'Reimposta vista', fit: 'Adatta alla vista', goTo: 'Vai a…', overview: 'Panoramica', back: 'Vista precedente', forward: 'Vista successiva', poiGroup: '{n} segnalati, il più urgente {name}', poiPriority: '{name}, priorità {priority}', diagnostic: 'Diagnostica', low: 'Bassa', medium: 'Media', high: 'Alta', critical: 'Critica' },
    pt: { zoomIn: 'Aproximar', zoomOut: 'Afastar', home: 'Redefinir vista', fit: 'Ajustar à vista', goTo: 'Ir para…', overview: 'Visão geral', back: 'Vista anterior', forward: 'Vista seguinte', poiGroup: '{n} sinalizados, o mais urgente {name}', poiPriority: '{name}, prioridade {priority}', diagnostic: 'Diagnóstico', low: 'Baixa', medium: 'Média', high: 'Alta', critical: 'Crítica' },
};

/** The pan/zoom label pack for a locale (primary subtag; unknown -> English). */
export function pzLabelBase(locale: string): PzLabels {
    return PZ_PACKS[primaryLang(locale)] || EN_PZ_LABELS;
}
