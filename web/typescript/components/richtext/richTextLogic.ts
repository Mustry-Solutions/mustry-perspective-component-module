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
}

export const ALL_FEATURES: RteFeatures = {
    bold: true, italic: true, underline: true, strike: true,
    headings: true, bulletList: true, orderedList: true, link: true,
    table: true, image: true, checklist: true, symbols: true, mention: true
};

/**
 * The features that shape the document schema, as a comparable key: the
 * editor is rebuilt when it changes. `symbols` is left out: the menu only
 * inserts text, and a rebuild would drop the undo history and the cursor.
 */
export function schemaFeaturesKey(f: RteFeatures): string {
    const { symbols: _toolbarOnly, ...schema } = f;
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

// A tag's attributes, quoted values whole: getHTML escapes " and & in an
// attribute value but not < or >, so data-label="A > B" must not end the tag.
// Each alternative starts on a different character, so a failed match only
// gives back iterations one by one, never re-splits them (no exponential
// backtracking).
const TAG_PART = `(?:"[^"]*"|'[^']*'|[^"'>])`;
const BLOCK_TAG = new RegExp(`<(?:p|div|li|h[1-6]|br|tr)${TAG_PART}*>`, 'gi');
const ANY_TAG = new RegExp(`<${TAG_PART}+>`, 'g');

/**
 * Plain text of an HTML fragment: block-level tags become newlines, the rest
 * of the markup is stripped, entities decoded, whitespace collapsed per line.
 * Feeds output.plainText (DB search/indexing) and the word count.
 */
export function plainTextOf(html: string): string {
    if (!html) {
        return '';
    }
    const withBreaks = html
        .replace(BLOCK_TAG, '\n$&')
        .replace(ANY_TAG, '');
    return decodeEntities(withBreaks)
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l.length > 0)
        .join('\n');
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

// A span with no markup inside, as getHTML writes a mention (the label is
// escaped text). Group 1 is its attributes, group 2 its text.
const TEXT_SPAN = new RegExp(`<span(?=[\\s>/])(${TAG_PART}*)>([^<]*)<\\/span>`, 'gi');
// One attribute: name, then a double-quoted, single-quoted or bare value.
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** The attributes of an opening tag, read one after another as a browser does,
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

/** The id of a span that parses as a mention (mentionNode: data-type
 *  "mention" and a non-blank data-id, trimmed), else null. */
function mentionSpanId(tagBody: string): string | null {
    const a = attrsOf(tagBody);
    const id = a['data-type'] === 'mention' && a['data-id'] !== undefined ? a['data-id'].trim() : '';
    return id || null;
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
    const collapsed = mentionOn ? html.replace(TEXT_SPAN, (span, attrs: string) => (mentionSpanId(attrs) ? '@' : span)) : html;
    return charCountOf(plainTextOf(collapsed));
}

/**
 * output.plainText, wordCount and charCount of an HTML document as the editor
 * shows it: a mention of a listed id reads as its current data.mentionables
 * label (labelFor), like its chip, not the label stored in the span, which
 * may be stale or made up. An unlisted id keeps its stored text.
 */
export function textOutputsOf(html: string, mentionOn: boolean, labelFor: (id: string) => string | null)
    : { plainText: string; wordCount: number; charCount: number } {
    const shown = mentionOn ? html.replace(TEXT_SPAN, (span, attrs: string) => {
        const id = mentionSpanId(attrs);
        const label = id ? labelFor(id) : null;
        return label ? `<span${attrs}>@${escapeText(label)}</span>` : span;
    }) : html;
    const plainText = plainTextOf(shown);
    return { plainText, wordCount: wordCountOf(plainText), charCount: charCountOfHtml(html, mentionOn) };
}

/**
 * Whether two documents differ at most in mention labels. The editor
 * rewrites a listed mention's label on its own (mentionLabelPlugin) when
 * data.mentionables changes, so a draft that differs from the saved
 * document only there holds no unsaved work. The operator cannot change a
 * label: a chip is one node, inserted with the current label.
 */
export function sameIgnoringMentionLabels(a: string, b: string, mentionOn: boolean): boolean {
    if (a === b || !mentionOn) {
        return a === b;
    }
    const strip = (html: string): string => html.replace(TEXT_SPAN, (span, attrs: string) => {
        const id = mentionSpanId(attrs);
        return id ? `<span data-type="mention" data-id="${escapeText(id).replace(/"/g, '&quot;')}"></span>` : span;
    });
    return strip(a) === strip(b);
}

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
function fold(s: string): string {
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
 * `active` highlighted. Up and Down wrap; Enter and Tab pick the highlighted
 * one. With nothing listed, or with a modifier held, every key keeps its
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
        case 'ArrowUp': return { kind: 'move', index: (active - 1 + count) % count };
        case 'Enter':
        case 'Tab': return { kind: 'pick' };
        default: return null;
    }
}

export { fillLabel } from '../../shared/labels/common';
