// Pure logic for the rich text editor: URL sanitization for links, plain-text
// derivation for the search/indexing outputs, and the feature model. No DOM,
// no TipTap at runtime (ProseMirror types only). Everything here runs under
// plain-node jest.
import type { Node as PMNode } from '@tiptap/pm/model';

/** Which formatting features the toolbar and the document schema allow. */
export interface RteFeatures {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    headings: boolean;
    bulletList: boolean;
    orderedList: boolean;
    link: boolean;
    table: boolean;
    image: boolean;
    checklist: boolean;
    /** The engineering symbols menu. Toolbar only: it inserts plain text, so
     *  it adds nothing to the document schema. */
    symbols: boolean;
    /** @mentions: a `mention` node in the schema, and the `@` suggestion
     *  popup while editing. */
    mention: boolean;
    /** Emoji by `:shortcode:`, and the `:` suggestion popup while editing. It
     *  inserts plain text, so it adds nothing to the document schema. */
    emoji: boolean;
    /** Text colour from the colour palette (config.palette.color). */
    color: boolean;
    /** Highlight from the highlight palette (config.palette.highlight). */
    highlight: boolean;
}

export const ALL_FEATURES: RteFeatures = {
    bold: true, italic: true, underline: true, strike: true,
    headings: true, bulletList: true, orderedList: true, link: true,
    table: true, image: true, checklist: true, symbols: true, mention: true, emoji: true,
    color: true, highlight: true
};

/**
 * The features that shape the document schema, as a comparable key: the
 * editor is rebuilt when it changes. `symbols` and `emoji` are left out: they
 * only insert text, and a rebuild would drop the undo history and the cursor.
 */
export function schemaFeaturesKey(f: RteFeatures): string {
    const { symbols: _symbols, emoji: _emoji, ...schema } = f;
    return JSON.stringify(schema);
}

/**
 * Allow http(s), mailto, tel and same-origin relative URLs; reject everything
 * else (javascript:, data:, vbscript:, file:, ...). Content is stored in a
 * database and rendered into every operator's session, so link hrefs are an
 * XSS surface. Returns the trimmed URL, or null when rejected.
 */
export function sanitizeUrl(raw: string | null | undefined): string | null {
    if (!raw) {
        return null;
    }
    const url = raw.trim();
    if (!url) {
        return null;
    }
    // Relative / fragment / query-only links carry no scheme and are safe.
    if (/^[/#?.]/.test(url) && !url.startsWith('//')) {
        return url;
    }
    // Scheme-relative ('//host') inherits http(s) — allowed.
    if (url.startsWith('//')) {
        return url;
    }
    const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
    if (!scheme) {
        return url;   // bare host ('example.com/page') — autolink territory, no scheme to abuse
    }
    const ok = ['http', 'https', 'mailto', 'tel'];
    return ok.indexOf(scheme[1].toLowerCase()) >= 0 ? url : null;
}

/**
 * Image sources additionally allow data:image/* — pasted images are embedded
 * as data URIs (size-capped by config.maxImageKb). Everything else follows the
 * link rules.
 */
export function sanitizeImageSrc(raw: string | null | undefined): string | null {
    if (!raw) {
        return null;
    }
    const url = raw.trim();
    if (/^data:image\//i.test(url)) {
        return url;
    }
    return sanitizeUrl(url);
}

/** data-URI size in KB (base64 expands ~4/3, so decode-adjust). */
export function dataUriKb(dataUri: string): number {
    const i = dataUri.indexOf(',');
    const body = i >= 0 ? dataUri.length - i - 1 : dataUri.length;
    return (body * 3) / 4 / 1024;
}

/**
 * The image src to keep, or null to drop the image: sanitizeImageSrc's scheme
 * rules, plus config.maxImageKb for embedded data URIs. One check for every
 * way an image enters (bound content, pasted HTML or files, the toolbar), so
 * none of them can skip the cap.
 */
export function imageSrcWithinPolicy(raw: string | null | undefined, maxKb: number): string | null {
    const src = sanitizeImageSrc(raw);
    if (src && /^data:/i.test(src) && dataUriKb(src) > maxKb) {
        return null;
    }
    return src;
}

/** Minimal entity decoding for the plain-text mirror (the common five + nbsp). */
function decodeEntities(s: string): string {
    return s
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

/** A run of an HTML string: text, a start or end tag, or markup that holds
 *  no text (a comment, doctype or processing instruction). */
interface HtmlPiece {
    kind: 'text' | 'open' | 'close' | 'skip';
    from: number;
    to: number;
    /** Lower-case tag name of a start or end tag. */
    name: string;
    /** The source between a tag's name and its closing '>'. */
    attrs: string;
}

const isLetter = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isSpace = (c: number): boolean => c === 32 || (c >= 9 && c <= 13);

/** Where the comment starting at `lt` ('<!--') ends: after '-->' or '--!>',
 *  right away for '<!-->' and '<!--->', else at the end of the input. */
function commentEnd(html: string, lt: number): number {
    if (html.startsWith('<!-->', lt)) {
        return lt + 5;
    }
    if (html.startsWith('<!--->', lt)) {
        return lt + 6;
    }
    for (let k = html.indexOf('--', lt + 4); k >= 0; k = html.indexOf('--', k + 1)) {
        if (html[k + 2] === '>') {
            return k + 3;
        }
        if (html.startsWith('!>', k + 2)) {
            return k + 4;
        }
    }
    return html.length;
}

/**
 * Splits HTML into text, start tags, end tags and skipped markup, in one
 * forward pass. It covers what this editor's HTML and pasted or bound
 * content need, not the whole HTML tokenizer: a quote delimits only an
 * attribute value right after '=' (an apostrophe in a comment or a bare
 * value is a plain character); comments, doctypes and processing
 * instructions are skipped; a '<' not followed by a letter (or '/' and a
 * letter) is text; a tag still open at the end is dropped. It does not
 * know raw-text elements (script and style content counts as text) or
 * character references (decodeEntities handles the common ones). No
 * regex, so malformed input costs linear time and no stack.
 */
function scanHtml(html: string, visit: (piece: HtmlPiece) => void): void {
    const n = html.length;
    let textFrom = 0;
    let i = 0;
    const flushText = (to: number): void => {
        if (to > textFrom) {
            visit({ kind: 'text', from: textFrom, to, name: '', attrs: '' });
        }
    };
    const skipTo = (from: number, to: number): void => {
        flushText(from);
        visit({ kind: 'skip', from, to, name: '', attrs: '' });
        i = textFrom = to;
    };
    while (i < n) {
        const lt = html.indexOf('<', i);
        if (lt < 0) {
            break;
        }
        const c1 = html.charCodeAt(lt + 1);
        if (html.startsWith('<!--', lt)) {
            skipTo(lt, commentEnd(html, lt));
            continue;
        }
        if (c1 === 33 /* ! */ || c1 === 63 /* ? */) {
            const e = html.indexOf('>', lt + 2);
            skipTo(lt, e < 0 ? n : e + 1);
            continue;
        }
        const close = c1 === 47; /* / */
        const nameFrom = close ? lt + 2 : lt + 1;
        if (!isLetter(html.charCodeAt(nameFrom))) {
            i = lt + 1;
            continue;
        }
        let j = nameFrom;
        while (j < n && !isSpace(html.charCodeAt(j)) && html[j] !== '/' && html[j] !== '>') {
            j++;
        }
        const nameTo = j;
        while (j < n && html[j] !== '>') {
            if (html[j] !== '=') {
                j++;
                continue;
            }
            j++;
            while (j < n && isSpace(html.charCodeAt(j))) {
                j++;
            }
            if (html[j] === '"' || html[j] === "'") {
                const e = html.indexOf(html[j], j + 1);
                j = e < 0 ? n : e + 1;
            } else {
                // A bare value runs to a space or '>', quotes and '=' included.
                while (j < n && !isSpace(html.charCodeAt(j)) && html[j] !== '>') {
                    j++;
                }
            }
        }
        if (j >= n) {
            skipTo(lt, n);
            break;
        }
        flushText(lt);
        visit({
            kind: close ? 'close' : 'open', from: lt, to: j + 1,
            name: html.slice(nameFrom, nameTo).toLowerCase(), attrs: html.slice(nameTo, j)
        });
        i = textFrom = j + 1;
    }
    flushText(n);
}

// One attribute of a tag the scanner found: a name, then a double-quoted,
// single-quoted or bare value (a bare value runs to the next space).
const ATTR = /([^\s/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;

/** The attributes of a start tag, read one after another as a browser does,
 *  so text inside one value never passes for another attribute. */
function attrsOf(tagBody: string): { [name: string]: string } {
    const out: { [name: string]: string } = {};
    let m: RegExpExecArray | null;
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(tagBody)) !== null) {
        const name = m[1].toLowerCase();
        if (!(name in out)) {
            const raw = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
            out[name] = raw !== undefined ? decodeEntities(raw) : '';
        }
    }
    return out;
}

/** A mention chip in HTML: a span that parses as a mention node (data-type
 *  "mention", a non-blank data-id), from its start tag to its end tag. */
interface HtmlChip {
    kind: 'chip';
    from: number;
    to: number;
    id: string;
    /** data-label, or null without one (the chip then shows the id). */
    label: string | null;
}

// Elements without an end tag: never wait for one inside a chip.
const VOID_NAME = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;

/**
 * scanHtml, with each mention span folded into one chip piece. Whatever is
 * inside the span is skipped: the mention node is a leaf, so the editor
 * shows "@label" there, never the span's own content. The chip ends at its
 * own end tag, or, left unclosed, at the end tag of an element around it
 * (a browser closes the span there), which then goes on as usual.
 */
function scanChips(html: string, visit: (piece: HtmlPiece | HtmlChip) => void): void {
    interface OpenChip { from: number; id: string; label: string | null; inside: Map<string, number> }
    let chip: OpenChip | null = null;
    const finish = (c: OpenChip, to: number): void => {
        visit({ kind: 'chip', from: c.from, to, id: c.id, label: c.label });
        chip = null;
    };
    scanHtml(html, (p) => {
        if (chip) {
            const opened = chip.inside.get(p.name) || 0;
            if (p.kind === 'open' && !VOID_NAME.test(p.name)) {
                chip.inside.set(p.name, opened + 1);
            } else if (p.kind === 'close' && opened > 0) {
                chip.inside.set(p.name, opened - 1);
            } else if (p.kind === 'close' && p.name === 'span') {
                finish(chip, p.to);
            } else if (p.kind === 'close') {
                finish(chip, p.from);
                visit(p);
            }
            return;
        }
        if (p.kind === 'open' && p.name === 'span') {
            const a = attrsOf(p.attrs);
            const id = a['data-type'] === 'mention' && a['data-id'] !== undefined ? a['data-id'].trim() : '';
            if (id) {
                chip = { from: p.from, id, label: a['data-label'] !== undefined ? a['data-label'] : null, inside: new Map() };
                return;
            }
        }
        visit(p);
    });
    if (chip) {
        finish(chip, html.length);
    }
}

// Tags that start a new line in the plain text.
const BLOCK_NAME = /^(?:p|pre|div|li|h[1-6]|br|tr)$/;

/**
 * Plain text of an HTML fragment: block-level tags become newlines, the rest
 * of the markup is stripped, entities decoded, whitespace collapsed per line.
 * With `chipText`, each mention span reads as what that returns.
 */
function textOf(html: string, chipText: ((id: string, label: string | null) => string) | null): string {
    let out = '';
    const take = (p: HtmlPiece | HtmlChip): void => {
        if (p.kind === 'text') {
            out += decodeEntities(html.slice(p.from, p.to));
        } else if (p.kind === 'chip') {
            out += chipText ? chipText(p.id, p.label) : '';
        } else if (p.kind === 'open' && BLOCK_NAME.test(p.name)) {
            out += '\n';
        }
    };
    if (chipText) {
        scanChips(html, take);
    } else {
        scanHtml(html, take);
    }
    return out
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l.length > 0)
        .join('\n');
}

/**
 * Plain text of an HTML fragment (textOf). Feeds output.plainText (DB
 * search/indexing) and the word count.
 */
export function plainTextOf(html: string): string {
    return html ? textOf(html, null) : '';
}

interface GraphemeSegmenter { segment(input: string): Iterable<unknown> }
type SegmenterCtor = new (locale?: string, opts?: { granularity: 'grapheme' }) => GraphemeSegmenter;

// Intl.Segmenter is es2022.intl (not in our lib) and missing from older
// Firefox; fall back to code points, which still counts astral chars as 1.
const Segmenter = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
const graphemes: GraphemeSegmenter | null = Segmenter ? new Segmenter(undefined, { granularity: 'grapheme' }) : null;

/**
 * User-perceived characters in `text`: grapheme clusters, so an emoji, a flag
 * or a ZWJ family is 1 (not its UTF-16 length). The ONE counter behind both
 * config.charLimit (CharacterCount's textCounter) and output.charCount.
 */
export function countChars(text: string): number {
    if (!text) {
        return 0;
    }
    if (graphemes) {
        let n = 0;
        for (const _ of graphemes.segment(text)) {
            n++;
        }
        return n;
    }
    return Array.from(text).length;
}

/**
 * UTF-16 length of the last `n` grapheme clusters of `text` (all of it when it
 * has fewer). ProseMirror positions are UTF-16 units, so this turns a
 * countChars overflow into a deleteRange span for trimming an over-limit paste.
 */
export function graphemeTailLength(text: string, n: number): number {
    if (n <= 0 || !text) {
        return 0;
    }
    const parts: string[] = [];
    if (graphemes) {
        for (const g of graphemes.segment(text) as Iterable<{ segment: string }>) {
            parts.push(g.segment);
        }
    } else {
        parts.push(...Array.from(text));
    }
    return parts.slice(-n).join('').length;
}

/**
 * Delete ranges that trim `over` characters (countChars, leaf nodes count 1,
 * as in CharacterCount) off the END of the pasted range [from, to] of `doc`.
 * Walks back through the textblocks in the range, taking grapheme tails, and
 * removes a block leaf (image) that sits wholly inside it, until the overflow
 * is used up (#168). Trimming only the textblock holding the cursor left a
 * multi-paragraph paste over the limit, and CharacterCount then rejected it.
 * Ranges come last-first, so applying them in order needs no remapping.
 */
export function pasteTrimRanges(doc: PMNode, from: number, to: number, over: number): Array<[number, number]> {
    const ranges: Array<[number, number]> = [];
    if (over <= 0 || to <= from) {
        return ranges;
    }
    const blocks: Array<{ node: PMNode; pos: number; parent: PMNode | null; index: number }> = [];
    doc.nodesBetween(from, to, (node, pos, parent, index) => {
        if (node.isTextblock || (node.isBlock && node.isLeaf)) {
            blocks.push({ node, pos, parent, index });
            return false;
        }
        return true;
    });
    let left = over;
    for (let i = blocks.length - 1; i >= 0 && left > 0; i--) {
        const { node, pos, parent, index } = blocks[i];
        if (node.isTextblock) {
            const start = Math.max(from, pos + 1);
            const end = Math.min(to, pos + node.nodeSize - 1);
            if (end <= start) {
                continue;
            }
            const text = doc.textBetween(start, end, undefined, ' ');
            const n = Math.min(left, countChars(text));
            const len = graphemeTailLength(text, n);
            if (len > 0) {
                ranges.push([end - len, end]);
                left -= n;
            }
        } else if (pos >= from && pos + node.nodeSize <= to && parent && parent.canReplace(index, index + 1)) {
            ranges.push([pos, pos + node.nodeSize]);
            left -= 1;
        }
    }
    return ranges;
}

/**
 * output.charCount: countChars of the plain text WITHOUT the block
 * separators plainTextOf inserts — the limit (TipTap textSize) doesn't count
 * them either, so a document the editor accepted never reports charCount >
 * charLimit. plainTextOf also collapses whitespace, so this can only come
 * out at or below the editor's own count, never above it.
 */
export function charCountOf(plain: string): number {
    return countChars(plain.replace(/\n/g, ''));
}

/**
 * output.charCount of an HTML document. A mention is a single node, and the
 * limit (CharacterCount, pasteTrimToLimit) counts every leaf node as one
 * character, so its "@Label" text counts as one here too: charCount stays
 * within charLimit for a document the editor accepted. A span that the
 * editor shows as text (no data-id, or `mentionOn` false because
 * config.features.mention is off) counts as that text.
 */
export function charCountOfHtml(html: string, mentionOn: boolean): number {
    return charCountOf(textOf(html, mentionOn ? () => '@' : null));
}

/**
 * output.plainText, wordCount and charCount of an HTML document as the editor
 * shows it: a mention reads as its chip does, "@" and the current
 * data.mentionables label for a listed id (labelFor), else its stored
 * data-label (else the id). The span's own text is not shown, so it counts
 * for nothing, whatever it says.
 */
export function textOutputsOf(html: string, mentionOn: boolean, labelFor: (id: string) => string | null)
    : { plainText: string; wordCount: number; charCount: number } {
    const plainText = textOf(html, mentionOn ? (id, stored) => {
        const label = labelFor(id);
        return `@${label !== null ? label : stored !== null ? stored : id}`;
    } : null);
    return { plainText, wordCount: wordCountOf(plainText), charCount: charCountOfHtml(html, mentionOn) };
}

/**
 * Whether two documents differ at most in the labels of mentions whose id
 * `isListed` (in data.mentionables now). The editor rewrites those labels on
 * its own (mentionLabelPlugin) when the list changes, so a draft that
 * differs from the saved document only there holds no unsaved work. An
 * unlisted chip keeps its label, so a different one there is an edit (the
 * chip was deleted and pasted back), as is any other difference.
 */
export function sameIgnoringMentionLabels(a: string, b: string, isListed: (id: string) => boolean): boolean {
    if (a === b) {
        return true;
    }
    const strip = (html: string): string => {
        let out = '';
        scanChips(html, (p) => {
            out += p.kind === 'chip' && isListed(p.id) ? `<mention ${JSON.stringify(p.id)}>` : html.slice(p.from, p.to);
        });
        return out;
    };
    return strip(a) === strip(b);
}

export function wordCountOf(text: string): number {
    const t = text.trim();
    return t ? t.split(/\s+/).length : 0;
}

// --- @mentions ---------------------------------------------------------------

/** One person (or anything else) the `@` popup offers: an entry of
 *  data.mentionables. Extra user fields on the entry are ignored. */
export interface Mentionable {
    id: string;
    label: string;
}

/** The most suggestions the popup lists; typing more narrows the rest down. */
export const MENTION_RESULTS = 8;

/**
 * data.mentionables as the prop tree hands it over, coerced: ids and labels
 * become strings (an id bound from a numeric column still matches), an entry
 * without an id is dropped, a missing label falls back to the id, and a
 * repeated id keeps its first entry.
 */
export function readMentionables(raw: unknown[] | null | undefined): Mentionable[] {
    const out: Mentionable[] = [];
    const seen = new Set<string>();
    (raw || []).forEach((e) => {
        const o = (e && typeof e === 'object' ? e : {}) as { id?: unknown; label?: unknown };
        const id = o.id === null || o.id === undefined ? '' : String(o.id).trim();
        if (!id || seen.has(id)) {
            return;
        }
        seen.add(id);
        const label = o.label === null || o.label === undefined ? '' : String(o.label).trim();
        out.push({ id, label: label || id });
    });
    return out;
}

/** Lower case without accents, so 'jose' finds 'José'. */
export function fold(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * The suggestions for what was typed after `@`, best first, at most `limit`.
 * Matching ignores case and accents. A label that starts with the query
 * ranks first, then a label with a word that starts with it ('pee' finds
 * 'Jan Peeters'), then a label that contains it anywhere, then an id that
 * contains it. Ties keep the order of data.mentionables. An empty query
 * lists the first entries as they are.
 */
export function filterMentionables(items: Mentionable[], query: string, limit: number = MENTION_RESULTS): Mentionable[] {
    const q = fold(query.trim());
    if (!q) {
        return items.slice(0, limit);
    }
    const ranked: Array<{ item: Mentionable; rank: number; index: number }> = [];
    items.forEach((item, index) => {
        const label = fold(item.label);
        let rank = -1;
        if (label.startsWith(q)) {
            rank = 0;
        } else if (label.split(/[\s\-_.,/()]+/).some((w) => w.startsWith(q))) {
            rank = 1;
        } else if (label.indexOf(q) >= 0) {
            rank = 2;
        } else if (fold(item.id).indexOf(q) >= 0) {
            rank = 3;
        }
        if (rank >= 0) {
            ranked.push({ item, rank, index });
        }
    });
    ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
    return ranked.slice(0, limit).map((r) => r.item);
}

/**
 * output.mentions and the save payload's `mentions`: the distinct ids of the
 * document's mention nodes, in document order.
 */
export function mentionIdsOf(doc: PMNode): string[] {
    const ids: string[] = [];
    doc.descendants((node) => {
        if (node.type.name === 'mention') {
            const id = node.attrs.id === null || node.attrs.id === undefined ? '' : String(node.attrs.id);
            if (id && ids.indexOf(id) < 0) {
                ids.push(id);
            }
            return false;
        }
        return true;
    });
    return ids;
}

/**
 * The mentions whose label should change: each mention with an id that
 * `labelFor` knows (data.mentionables) and a different stored label. A
 * mention's label is text from the document, which anyone can paste or
 * bind: `data-id="ceo" data-label="Mia Vermeer"` would show Mia but notify
 * ceo. So a listed id always shows its current label (a rename shows too);
 * an id that is not listed keeps the label it came with.
 */
export function mentionRelabels(doc: PMNode, labelFor: (id: string) => string | null): Array<{ pos: number; label: string }> {
    const out: Array<{ pos: number; label: string }> = [];
    doc.descendants((node, pos) => {
        if (node.type.name === 'mention') {
            const id = node.attrs.id === null || node.attrs.id === undefined ? '' : String(node.attrs.id);
            const label = id ? labelFor(id) : null;
            if (label && label !== node.attrs.label) {
                out.push({ pos, label });
            }
            return false;
        }
        return true;
    });
    return out;
}

/** What a key does while the `@` popup is open. */
export type MentionKeyResult = { kind: 'move'; index: number } | { kind: 'pick' } | null;

/** The modifier state of a key event (a KeyboardEvent fits). */
export interface KeyModifiers {
    shiftKey?: boolean;
    altKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
}

/**
 * A key pressed in the editor while the `@` popup lists `count` suggestions,
 * `active` highlighted (-1 for none). Up and Down wrap; Enter and Tab pick the
 * highlighted one. With none highlighted Tab picks the first and Enter keeps
 * its usual meaning. With nothing listed, or with a modifier held, every key keeps its
 * usual meaning: Enter still starts a new paragraph after '@nobody',
 * Shift+Tab moves focus back and Shift+Enter breaks the line. Escape is the
 * suggestion plugin's own: it closes the popup.
 */
export function mentionKey(key: string, active: number, count: number, mods: KeyModifiers = {}): MentionKeyResult {
    if (count <= 0 || mods.shiftKey || mods.altKey || mods.ctrlKey || mods.metaKey) {
        return null;
    }
    switch (key) {
        case 'ArrowDown': return { kind: 'move', index: (active + 1) % count };
        case 'ArrowUp': return { kind: 'move', index: active > 0 ? active - 1 : count - 1 };
        case 'Enter': return active < 0 ? null : { kind: 'pick' };
        case 'Tab': return { kind: 'pick' };
        default: return null;
    }
}

export { fillLabel } from '../../shared/labels/common';
