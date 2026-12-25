// Built-in UI-text packs for the module's components. `config.locale` picks the
// default language (matched on the primary subtag: 'fr-BE' -> 'fr'; unknown ->
// English), and `config.labels.*` still overrides any individual key on top.
//
// Translations are pragmatic industrial-UI register, not native-reviewed; per-key
// overrides exist precisely so deployments can correct or rebrand them.

import { primaryLang } from './common';
import { CommitLabels, commitLabelBase } from './commit';

// --- rich text editor -----------------------------------------------------------
// save / discard / unsaved / undo / redo come from CommitLabels (shared with
// every editor); only the rich-text-specific strings live here.

export interface RteLabels extends CommitLabels {
    bold: string;                     // toolbar tooltips / accessible labels
    italic: string;
    underline: string;
    strike: string;
    paragraph: string;
    heading: string;                  // '{n}' = heading level
    bulletList: string;
    orderedList: string;
    checklist: string;
    link: string;
    linkPlaceholder: string;          // the link popover's input placeholder
    apply: string;                    // link popover: apply button
    removeLink: string;
    table: string;                    // insert-table button
    addRow: string;
    addColumn: string;
    deleteTable: string;
    image: string;
    imagePlaceholder: string;         // the image popover's input placeholder
    font: string;                     // font picker tooltip
    fontDefault: string;              // font picker: theme-default entry
    symbols: string;                  // symbols menu button tooltip / menu name
    mentionList: string;              // the @ popup's accessible name
    mentionEmpty: string;             // the @ popup when nothing matches
    emojiList: string;                // the : emoji popup's accessible name
    textColor: string;                // text colour button tooltip / popup name
    highlight: string;                // highlight button tooltip / popup name
    removeColor: string;              // text colour popup: back to the theme's text colour
    removeHighlight: string;          // highlight popup: no highlight
}

type RteOnly = Omit<RteLabels, keyof CommitLabels>;

const RTE_ONLY: { [lang: string]: RteOnly } = {
    en: {
        bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough',
        paragraph: 'Paragraph', heading: 'Heading {n}',
        bulletList: 'Bulleted list', orderedList: 'Numbered list', checklist: 'Checklist',
        link: 'Link', linkPlaceholder: 'https://…', apply: 'Apply', removeLink: 'Remove link',
        table: 'Table', addRow: 'Add row', addColumn: 'Add column', deleteTable: 'Delete table',
        image: 'Image', imagePlaceholder: 'https://… (image URL)',
        font: 'Font', fontDefault: 'Default',
        symbols: 'Symbols',
        mentionList: 'Mention suggestions', mentionEmpty: 'No matches',
        emojiList: 'Emoji suggestions',
        textColor: 'Text colour', highlight: 'Highlight',
        removeColor: 'Remove colour', removeHighlight: 'Remove highlight'
    },
    fr: {
        bold: 'Gras', italic: 'Italique', underline: 'Souligné', strike: 'Barré',
        paragraph: 'Paragraphe', heading: 'Titre {n}',
        bulletList: 'Liste à puces', orderedList: 'Liste numérotée', checklist: 'Liste de contrôle',
        link: 'Lien', linkPlaceholder: 'https://…', apply: 'Appliquer', removeLink: 'Supprimer le lien',
        table: 'Tableau', addRow: 'Ajouter une ligne', addColumn: 'Ajouter une colonne', deleteTable: 'Supprimer le tableau',
        image: 'Image', imagePlaceholder: "https://… (URL de l'image)",
        font: 'Police', fontDefault: 'Par défaut',
        symbols: 'Symboles',
        mentionList: 'Suggestions de mention', mentionEmpty: 'Aucun résultat',
        emojiList: "Suggestions d'emoji",
        textColor: 'Couleur du texte', highlight: 'Surligner',
        removeColor: 'Supprimer la couleur', removeHighlight: 'Supprimer le surlignage'
    },
    de: {
        bold: 'Fett', italic: 'Kursiv', underline: 'Unterstrichen', strike: 'Durchgestrichen',
        paragraph: 'Absatz', heading: 'Überschrift {n}',
        bulletList: 'Aufzählung', orderedList: 'Nummerierte Liste', checklist: 'Checkliste',
        link: 'Link', linkPlaceholder: 'https://…', apply: 'Übernehmen', removeLink: 'Link entfernen',
        table: 'Tabelle', addRow: 'Zeile hinzufügen', addColumn: 'Spalte hinzufügen', deleteTable: 'Tabelle löschen',
        image: 'Bild', imagePlaceholder: 'https://… (Bild-URL)',
        font: 'Schriftart', fontDefault: 'Standard',
        symbols: 'Symbole',
        mentionList: 'Erwähnungsvorschläge', mentionEmpty: 'Keine Treffer',
        emojiList: 'Emoji-Vorschläge',
        textColor: 'Textfarbe', highlight: 'Hervorheben',
        removeColor: 'Farbe entfernen', removeHighlight: 'Hervorhebung entfernen'
    },
    es: {
        bold: 'Negrita', italic: 'Cursiva', underline: 'Subrayado', strike: 'Tachado',
        paragraph: 'Párrafo', heading: 'Título {n}',
        bulletList: 'Lista con viñetas', orderedList: 'Lista numerada', checklist: 'Lista de verificación',
        link: 'Enlace', linkPlaceholder: 'https://…', apply: 'Aplicar', removeLink: 'Quitar enlace',
        table: 'Tabla', addRow: 'Añadir fila', addColumn: 'Añadir columna', deleteTable: 'Eliminar tabla',
        image: 'Imagen', imagePlaceholder: 'https://… (URL de la imagen)',
        font: 'Fuente', fontDefault: 'Predeterminada',
        symbols: 'Símbolos',
        mentionList: 'Sugerencias de mención', mentionEmpty: 'Sin resultados',
        emojiList: 'Sugerencias de emojis',
        textColor: 'Color del texto', highlight: 'Resaltar',
        removeColor: 'Quitar color', removeHighlight: 'Quitar resaltado'
    },
    nl: {
        bold: 'Vet', italic: 'Cursief', underline: 'Onderstreept', strike: 'Doorgestreept',
        paragraph: 'Alinea', heading: 'Kop {n}',
        bulletList: 'Opsommingslijst', orderedList: 'Genummerde lijst', checklist: 'Checklist',
        link: 'Link', linkPlaceholder: 'https://…', apply: 'Toepassen', removeLink: 'Link verwijderen',
        table: 'Tabel', addRow: 'Rij toevoegen', addColumn: 'Kolom toevoegen', deleteTable: 'Tabel verwijderen',
        image: 'Afbeelding', imagePlaceholder: 'https://… (afbeeldings-URL)',
        font: 'Lettertype', fontDefault: 'Standaard',
        symbols: 'Symbolen',
        mentionList: 'Vermeldingssuggesties', mentionEmpty: 'Geen resultaten',
        emojiList: 'Emojisuggesties',
        textColor: 'Tekstkleur', highlight: 'Markeren',
        removeColor: 'Kleur verwijderen', removeHighlight: 'Markering verwijderen'
    },
    it: {
        bold: 'Grassetto', italic: 'Corsivo', underline: 'Sottolineato', strike: 'Barrato',
        paragraph: 'Paragrafo', heading: 'Titolo {n}',
        bulletList: 'Elenco puntato', orderedList: 'Elenco numerato', checklist: 'Lista di controllo',
        link: 'Link', linkPlaceholder: 'https://…', apply: 'Applica', removeLink: 'Rimuovi link',
        table: 'Tabella', addRow: 'Aggiungi riga', addColumn: 'Aggiungi colonna', deleteTable: 'Elimina tabella',
        image: 'Immagine', imagePlaceholder: 'https://… (URL immagine)',
        font: 'Carattere', fontDefault: 'Predefinito',
        symbols: 'Simboli',
        mentionList: 'Suggerimenti di menzione', mentionEmpty: 'Nessun risultato',
        emojiList: 'Suggerimenti di emoji',
        textColor: 'Colore del testo', highlight: 'Evidenzia',
        removeColor: 'Rimuovi colore', removeHighlight: 'Rimuovi evidenziazione'
    },
    pt: {
        bold: 'Negrito', italic: 'Itálico', underline: 'Sublinhado', strike: 'Tachado',
        paragraph: 'Parágrafo', heading: 'Título {n}',
        bulletList: 'Lista com marcadores', orderedList: 'Lista numerada', checklist: 'Lista de verificação',
        link: 'Link', linkPlaceholder: 'https://…', apply: 'Aplicar', removeLink: 'Remover link',
        table: 'Tabela', addRow: 'Adicionar linha', addColumn: 'Adicionar coluna', deleteTable: 'Excluir tabela',
        image: 'Imagem', imagePlaceholder: 'https://… (URL da imagem)',
        font: 'Fonte', fontDefault: 'Padrão',
        symbols: 'Símbolos',
        mentionList: 'Sugestões de menção', mentionEmpty: 'Nenhum resultado',
        emojiList: 'Sugestões de emojis',
        textColor: 'Cor do texto', highlight: 'Realçar',
        removeColor: 'Remover cor', removeHighlight: 'Remover realce'
    }
};

export const EN_RTE_LABELS: RteLabels = { ...commitLabelBase('en'), ...RTE_ONLY.en };

/** The rich text editor's default label set for a locale (English when not bundled). */
export function rteLabelBase(locale: string): RteLabels {
    return { ...commitLabelBase(locale), ...(RTE_ONLY[primaryLang(locale)] || RTE_ONLY.en) };
}

// --- palette names -----------------------------------------------------------
// Names of the built-in text colour and highlight swatches (their tooltips and
// accessible names). Not config.labels keys: an author who wants other names
// lists the palette in config.palette, with a name per entry.

export type PaletteColorId = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'grey';
export type PaletteNames = { [K in PaletteColorId]: string };

const PALETTE_NAMES: { [lang: string]: PaletteNames } = {
    en: { red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue', purple: 'Purple', grey: 'Grey' },
    fr: { red: 'Rouge', orange: 'Orange', yellow: 'Jaune', green: 'Vert', blue: 'Bleu', purple: 'Violet', grey: 'Gris' },
    de: { red: 'Rot', orange: 'Orange', yellow: 'Gelb', green: 'Grün', blue: 'Blau', purple: 'Lila', grey: 'Grau' },
    es: { red: 'Rojo', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', blue: 'Azul', purple: 'Morado', grey: 'Gris' },
    nl: { red: 'Rood', orange: 'Oranje', yellow: 'Geel', green: 'Groen', blue: 'Blauw', purple: 'Paars', grey: 'Grijs' },
    it: { red: 'Rosso', orange: 'Arancione', yellow: 'Giallo', green: 'Verde', blue: 'Blu', purple: 'Viola', grey: 'Grigio' },
    pt: { red: 'Vermelho', orange: 'Laranja', yellow: 'Amarelo', green: 'Verde', blue: 'Azul', purple: 'Roxo', grey: 'Cinza' }
};

/** The built-in swatch names for a locale (English when not bundled). */
export function rtePaletteNames(locale: string): PaletteNames {
    return PALETTE_NAMES[primaryLang(locale)] || PALETTE_NAMES.en;
}
