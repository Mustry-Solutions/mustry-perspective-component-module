// The editor's TipTap extension set, and the extensions that enforce its
// configured limits. Kept apart from the controller because none of it needs a
// DOM: the schema the features produce, and the plugins' behaviour, are tested
// under plain node.
import { Attributes, Extension, Extensions, getChangedRanges, getStyleProperty, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Color, FontFamily, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import Mention from '@tiptap/extension-mention';
import { Node as PMNode, TagParseRule } from '@tiptap/pm/model';
import { isHistoryTransaction } from '@tiptap/pm/history';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import {
    Mentionable, RteFeatures, countChars, imageSrcWithinPolicy, mentionRelabels, pasteTrimRanges, sanitizeUrl
} from './richTextLogic';
import { ColorSpelling, PaletteEntry, RtePalettes, matchPalette } from './paletteLogic';

/** What the extension set (and so the document schema) is built from. */
export interface RteSchemaOpts {
    /** Whether the editor STARTS editable. config.enabled can change that
     *  without a rebuild, so ask the editor itself for the current state. */
    editable: boolean;
    placeholder: string;
    features: RteFeatures;
    /** 0 = unlimited. Enforced by the CharacterCount extension, for the
     *  operator's edits only. */
    charLimit: number;
    /** Max embedded (data URI) image size in KB; larger images are dropped
     *  wherever they come from: bound content, paste, or the toolbar. */
    maxImageKb: number;
    /** Font families operators may pick; empty = font feature off. */
    fonts: string[];
    /** The colours text colour and highlight may use (features.color,
     *  features.highlight). Anything else is dropped on parse. */
    palette: RtePalettes;
}

/** Transaction meta: this replaces the document with bound content. */
export const BOUND_CONTENT_KEY = 'mustryBoundContent';

/** The `@` suggestion plugin's key: the controller closes it on blur. */
export const MENTION_SUGGESTION_KEY = new PluginKey('mentionSuggestion');

/** Meta on a transaction that asks for the mention labels to be checked
 *  again (data.mentionables changed); see mentionLabelPlugin. */
export const MENTION_LABEL_KEY = new PluginKey('mentionLabels');

/** How the `@` suggestion popup talks to the component that renders it. */
export interface MentionSuggestionHooks {
    /** Whether typing `@` may open the popup now (editable, something to offer). */
    active: () => boolean;
    /** The suggestions for the text typed after `@`. */
    items: (query: string) => Mentionable[];
    /** The popup opened, or its query or suggestions changed. */
    show: (props: SuggestionProps<Mentionable, Mentionable>) => void;
    /** The popup closed: picked, Escape, cursor moved away, editor destroyed. */
    hide: () => void;
    /** A key while the popup is open; true when the popup used it. */
    keyDown: (event: KeyboardEvent) => boolean;
    /** The current data.mentionables label of an id, null when not listed. */
    labelFor: (id: string) => string | null;
}

/**
 * The editor's extensions: a feature-constrained schema, where only the
 * allowlisted node and mark types can EXIST in the document. That is the
 * sanitization model, so every StarterKit member is either gated by a feature
 * or switched off explicitly.
 *
 * TipTap 3's StarterKit also bundles Link, Underline, ListKeymap and
 * TrailingNode. Left at their defaults, Link would load with TipTap's own URL
 * allowlist even when `features.link` is off, and Underline would load with
 * `features.underline` off. Both are configured here, from the features.
 *
 * `onReadOnlyChecked` is the display-mode checklist toggle. It needs the live
 * editor, so the controller supplies it, as it does `mentionHooks`, the `@`
 * popup (no popup without them: the mention node alone still parses and
 * renders mentions).
 */
export function rteExtensions(
    opts: RteSchemaOpts,
    onReadOnlyChecked: (node: PMNode, checked: boolean) => boolean,
    mentionHooks?: MentionSuggestionHooks
): Extensions {
    const f = opts.features;
    const fontsOn = opts.fonts.length > 0 || !opts.editable;
    return [
        StarterKit.configure({
            // Lean M0 schema: what the features allow, nothing else.
            bold: f.bold ? undefined : false,
            italic: f.italic ? undefined : false,
            underline: f.underline ? undefined : false,
            strike: f.strike ? undefined : false,
            heading: f.headings ? { levels: [1, 2, 3] } : false,
            bulletList: f.bulletList ? undefined : false,
            orderedList: f.orderedList ? undefined : false,
            link: f.link ? {
                // Edit mode keeps clicks for editing. Display mode needs no
                // handler: there the browser follows the link itself, and
                // TipTap's handler only ever acts in an editable editor.
                openOnClick: false,
                autolink: true,
                linkOnPaste: true,
                HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
                // `isAllowedUri`, NOT the older `validate`. This is the gate
                // parseHTML, renderHTML, setLink, paste and the autolink
                // plugin all consult. `validate` was worse than merely
                // deprecated here: extension-link only forwarded it to
                // shouldAutoLink when that option was unset, and it defaults
                // to a function, so the branch never ran. Our sanitizeUrl was
                // wired to nothing at all and links fell back to TipTap's own
                // allowlist (ftp, ftps, callto, sms, cid, xmpp beyond ours).
                isAllowedUri: (href: string) => sanitizeUrl(href) !== null
            } : false,
            code: false,
            codeBlock: false,
            blockquote: false,
            horizontalRule: false,
            // TrailingNode appends an empty paragraph after a document that
            // ends in a table, list or image. That changes bound content the
            // operator never touched (the editor's HTML stops matching
            // data.content) and pads read-only displays, so it stays off, as
            // it was under TipTap 2.
            trailingNode: false
        }),
        ...(f.table ? [
            Table.configure({ resizable: false }),
            TableRow, TableHeader, TableCell
        ] : []),
        ...(f.image ? [policyImage(opts.maxImageKb)] : []),
        ...(f.checklist ? [
            TaskList,
            TaskItem.configure({
                nested: false,
                // Display mode keeps checkboxes interactive. TipTap only flips
                // the checkbox VISUALLY in read-only mode (it never touches the
                // document), so the controller applies the attribute change.
                onReadOnlyChecked
            })
        ] : []),
        ...(f.mention ? [mentionNode(mentionHooks)] : []),
        // The font allowlist is an EDITING constraint; a read-only display
        // renders whatever fonts the saved document carries. The colour
        // palette is not: off-palette colours are dropped in both modes.
        ...((fontsOn || f.color) ? [paletteTextStyle(fontsOn, f.color ? opts.palette.color : null)] : []),
        ...(fontsOn ? [FontFamily] : []),
        ...(f.color ? [paletteColor(opts.palette.color)] : []),
        ...(f.highlight ? [paletteHighlight(opts.palette.highlight)] : []),
        // CharacterCount is only for limit enforcement while typing.
        // output.charCount is derived from plainTextOf in the component: this
        // extension is absent when unlimited, and even when present it reads
        // the live draft, not the bound/saved doc the outputs track.
        ...(opts.charLimit > 0 ? [
            pasteTrimToLimit(opts.charLimit),
            TypingLimit.configure({
                limit: opts.charLimit,
                textCounter: countChars,
                // TipTap 3 default: on the first transaction, delete
                // positions 0..overflow from a document already over the
                // limit. That cuts the START of an operator's bound document
                // and reports it as a user edit, and the component never
                // mutates bound data. The limit stays a typing limit, as it
                // was under TipTap 2.
                autoTrim: false
            })
        ] : []),
        // Shown only while the editor is editable (showOnlyWhenEditable).
        ...(opts.placeholder ? [Placeholder.configure({ placeholder: opts.placeholder })] : [])
    ];
}

/**
 * Block images whose src always passes imageSrcWithinPolicy. Stock Image
 * (allowBase64) parses any `img[src]`, so pasted HTML and bound content
 * skipped the URL policy and config.maxImageKb (#137). The parse rule now
 * drops a failing image; render leaves out a failing src, which covers nodes
 * made without parsing (commands, the `![alt](src)` input rule). The
 * controller is rebuilt when maxImageKb changes, so the closure stays current.
 */
export function policyImage(maxKb: number) {
    const allowed = (src: unknown): string | null =>
        imageSrcWithinPolicy(typeof src === 'string' ? src : null, maxKb);
    return Image.extend({
        parseHTML() {
            return [{
                tag: 'img[src]',
                getAttrs: (el: HTMLElement) => (allowed(el.getAttribute('src')) ? null : false)
            }];
        },
        renderHTML({ HTMLAttributes }) {
            const attrs = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes);
            const src = allowed(attrs.src);
            if (src) {
                attrs.src = src;
            } else {
                delete attrs.src;
            }
            return ['img', attrs];
        }
    }).configure({ inline: false, allowBase64: true });
}

/**
 * The browser's spelling of a CSS colour: what it writes into a style
 * attribute, which is what the editor's HTML holds (matchPalette says why it
 * matters). Under node, with no document, values are compared as written.
 */
export function browserColorSpelling(): ColorSpelling {
    if (typeof document === 'undefined') {
        return (v) => v;
    }
    const probe = document.createElement('span').style;
    const seen = new Map<string, string>();
    return (v) => {
        let out = seen.get(v);
        if (out === undefined) {
            probe.color = '';
            probe.color = v;
            // Not a colour the browser knows: compare it as written.
            out = probe.color || v;
            seen.set(v, out);
        }
        return out;
    };
}

/**
 * TextStyle (the `<span style>` mark that carries fonts and text colour),
 * parsing only a span with a style this schema keeps: a font family when
 * fonts are on, a palette colour when text colour is on. Stock TextStyle
 * took any span with a style attribute, so a pasted
 * `<span style="color: red">` stayed behind as an empty `<span>` after its
 * colour was dropped. The stock rule still runs first: it copies an outer
 * span's style onto nested spans, which the check then sees.
 */
export function paletteTextStyle(fonts: boolean, colors: PaletteEntry[] | null, spell: ColorSpelling = browserColorSpelling()) {
    const keeps = (el: HTMLElement): boolean => (fonts && !!getStyleProperty(el, 'font-family'))
        || (!!colors && matchPalette(getStyleProperty(el, 'color'), colors, spell) !== null);
    return TextStyle.extend({
        parseHTML() {
            return ((this.parent?.() || []) as TagParseRule[]).map((rule) => ({
                ...rule,
                getAttrs: (el: HTMLElement) => {
                    const attrs = rule.getAttrs ? rule.getAttrs(el) : null;
                    return attrs === false || !keeps(el) ? false : attrs;
                }
            }));
        }
    });
}

/**
 * TipTap's Color, held to the palette: markup can only bring in a colour
 * the palette lists, kept in the document in the palette's own spelling
 * (matchPalette), and the style written out is `color: <palette value>`
 * and nothing else.
 * Whatever else a crafted style attribute declares never reaches the
 * document. The controller is rebuilt when the palette changes.
 */
export function paletteColor(palette: PaletteEntry[], spell: ColorSpelling = browserColorSpelling()) {
    return Color.extend({
        addGlobalAttributes() {
            return [{
                types: this.options.types,
                attributes: {
                    color: {
                        default: null,
                        parseHTML: (el: HTMLElement) => matchPalette(getStyleProperty(el, 'color'), palette, spell),
                        renderHTML: (attrs: Record<string, unknown>) => {
                            const c = matchPalette(attrs.color as string | null, palette, spell);
                            return c ? { style: `color: ${c}` } : {};
                        }
                    }
                }
            }];
        }
    });
}

/**
 * TipTap's Highlight (multicolour), held to the highlight palette like
 * paletteColor: a `<mark>` parses only with a palette colour in its
 * data-color or background-color, and renders as
 * `<mark data-color="…" style="background-color: …; color: inherit">`
 * (TipTap's own form; `color: inherit` overrides the browser's black text on
 * marks, unreadable on a dark theme). The `==text==` input and paste rules
 * and the Mod-Shift-H shortcut are off: they set a highlight without a
 * colour, which the next parse would drop.
 */
export function paletteHighlight(palette: PaletteEntry[], spell: ColorSpelling = browserColorSpelling()) {
    const pick = (el: HTMLElement): string | null =>
        matchPalette(el.getAttribute('data-color') || getStyleProperty(el, 'background-color'), palette, spell);
    return Highlight.extend({
        addAttributes() {
            return {
                color: {
                    default: null,
                    parseHTML: pick,
                    renderHTML: (attrs: Record<string, unknown>) => {
                        const c = matchPalette(attrs.color as string | null, palette, spell);
                        return c ? { 'data-color': c, style: `background-color: ${c}; color: inherit` } : {};
                    }
                }
            };
        },
        parseHTML() {
            return [{ tag: 'mark', getAttrs: (el: HTMLElement) => (pick(el) ? null : false) }];
        },
        addInputRules() {
            return [];
        },
        addPasteRules() {
            return [];
        },
        addKeyboardShortcuts() {
            return {};
        }
    }).configure({ multicolor: true });
}

/**
 * The mention node: TipTap's Mention, serialized as
 * `<span data-type="mention" data-id="…" data-label="…">@Label</span>` in
 * data.content. The node is an atom, so it edits as one chip, and the
 * Backspace after it turns it back into `@` to pick again.
 *
 * Bound or pasted markup is untrusted. A span only parses as a mention when
 * it has a `data-id`; the id and label are read as plain attribute text, every
 * other attribute is dropped, and the label is rendered as a text node, never
 * as markup. Without an id the span's text stays as plain text. The trigger
 * character is fixed to `@`: Mention would otherwise read it from the markup
 * and render it in front of the label.
 */
export function mentionNode(hooks?: MentionSuggestionHooks) {
    return Mention.extend({
        parseHTML() {
            return [{
                tag: 'span[data-type="mention"]',
                getAttrs: (el: HTMLElement) => ((el.getAttribute('data-id') || '').trim() ? null : false)
            }];
        },
        addAttributes() {
            const parent: Attributes = this.parent?.() || {};
            return {
                ...parent,
                // Trimmed, so ' bob ' in pasted markup is the id 'bob' in
                // output.mentions and in what the next Save stores.
                id: { ...parent.id, parseHTML: (el: HTMLElement) => (el.getAttribute('data-id') || '').trim() || null },
                mentionSuggestionChar: { default: '@', parseHTML: () => '@', rendered: false }
            };
        },
        addProseMirrorPlugins() {
            return [...(this.parent?.() || []), ...(hooks ? [mentionLabelPlugin(hooks.labelFor)] : [])];
        }
    }).configure({
        suggestion: {
            char: '@',
            pluginKey: MENTION_SUGGESTION_KEY,
            decorationClass: 'mustry-rte-mention-query',
            // Mention's own allow() is "a mention may go here"; keep it, and
            // open only when the component has someone to offer and the
            // operator is typing here: bound content ending in '@word' puts
            // the cursor after it without anyone in the editor.
            allow: ({ editor, state, range }) => !!hooks && hooks.active() && editor.view.hasFocus()
                && !!state.doc.resolve(range.from).parent.type.contentMatch.matchType(state.schema.nodes.mention),
            items: ({ query }) => (hooks ? hooks.items(query) : []),
            render: () => ({
                onStart: (p: SuggestionProps<Mentionable, Mentionable>) => hooks?.show(p),
                onUpdate: (p: SuggestionProps<Mentionable, Mentionable>) => hooks?.show(p),
                onExit: () => hooks?.hide(),
                onKeyDown: ({ event }: SuggestionKeyDownProps) => (hooks ? hooks.keyDown(event) : false)
            })
        }
    });
}

/**
 * Keeps each mention of a listed id on its data.mentionables label
 * (mentionRelabels says why), after every document change and on a
 * MENTION_LABEL_KEY request. The fix rides on the triggering transaction,
 * so it shares its history and update behaviour: a bound document or a
 * request (both history-exempt, no update event) stays clean and out of
 * undo, and the corrected label is saved with the next Save. A paste is a
 * user edit anyway.
 */
export function mentionLabelPlugin(labelFor: (id: string) => string | null): Plugin {
    return new Plugin({
        key: new PluginKey('mentionLabelSync'),
        appendTransaction: (trs, _old, state) => {
            if (!trs.some((tr) => tr.docChanged || tr.getMeta(MENTION_LABEL_KEY))) {
                return null;
            }
            const fixes = mentionRelabels(state.doc, labelFor);
            if (!fixes.length) {
                return null;
            }
            const tr = state.tr;
            // An attribute step, not setNodeMarkup: replacing the leaf maps
            // as an edit beside the chip, and plugins that react to edited
            // ranges act on it (autolink linked the word before the chip).
            fixes.forEach(({ pos, label }) => {
                tr.setNodeAttribute(pos, 'label', label);
            });
            return tr;
        }
    });
}

// CharacterCount refuses any transaction that takes the document over the
// limit, so an over-limit note bound while another was open never reached the
// editor (#365). Bound content is always shown; the limit is for the operator.
// It refused undo in such a note too, since undo makes it longer again (#372).
// Undo and redo may go up to the size of the bound note: that covers all they
// can restore of it. Not further, because the history outlives a bound note,
// and text deleted from the previous one could be put back into this one.
const TypingLimit = CharacterCount.extend({
    addProseMirrorPlugins() {
        const { parent } = this as unknown as { parent?: () => Plugin[] };
        return (parent?.() || []).map((plugin) => {
            const limited: Plugin<number> = new Plugin<number>({
                ...plugin.spec,
                /** The size of the note as it was bound. */
                state: {
                    init: (_config, state) => docChars(state.doc),
                    apply: (tr, size) => (tr.getMeta(BOUND_CONTENT_KEY) === true ? docChars(tr.doc) : size)
                },
                filterTransaction: (tr, state) => tr.getMeta(BOUND_CONTENT_KEY) === true
                    || !plugin.spec.filterTransaction
                    || plugin.spec.filterTransaction.call(plugin, tr, state)
                    || (isHistoryTransaction(tr) && docChars(tr.doc) <= (limited.getState(state) ?? 0))
            });
            return limited;
        });
    }
});

const docChars = (doc: PMNode): number => countChars(doc.textBetween(0, doc.content.size, undefined, ' '));

// CharacterCount trims an over-limit paste by deleting `over` POSITIONS back
// from the cursor. Its textCounter (countChars) counts graphemes, and block
// boundaries take positions but count 0, so emoji and multi-paragraph pastes
// were trimmed short and then rejected outright (#163, #168). Trim first, by
// grapheme and across every pasted block, so the transaction reaching
// CharacterCount is already within the limit.
export function pasteTrimPlugin(limit: number): Plugin {
    return new Plugin({
        key: new PluginKey('pasteTrimToLimit'),
        filterTransaction: (tr, state) => {
            if (!tr.docChanged || !tr.getMeta('paste') || docChars(state.doc) > limit) {
                return true;
            }
            const over = docChars(tr.doc) - limit;
            if (over > 0) {
                // Trim inside what the paste changed, not back from $head:
                // a paste that ends on a block image leaves the head outside
                // any textblock, and the replace step can also swallow the
                // closing token of the block the cursor was in.
                const changed = getChangedRanges(tr).map((c) => c.newRange);
                const from = Math.min(...changed.map((r) => r.from));
                const to = Math.max(...changed.map((r) => r.to));
                pasteTrimRanges(tr.doc, from, to, over).forEach(([a, b]) => tr.delete(a, b));
            }
            return true;
        }
    });
}

export function pasteTrimToLimit(limit: number): Extension {
    return Extension.create({
        name: 'pasteTrimToLimit',
        priority: 101, // ahead of CharacterCount (100)
        addProseMirrorPlugins() {
            return [pasteTrimPlugin(limit)];
        }
    });
}
