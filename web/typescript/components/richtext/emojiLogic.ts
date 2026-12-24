// Pure logic behind emoji by shortcode (config.features.emoji): the built-in
// table, the config.emoji merge rules, and where in a text a `:shortcode:`
// may stand. No DOM, node-tested. An emoji goes into the note as plain text,
// so nothing here touches the document schema.
import { Mentionable, MENTION_RESULTS, fold } from './richTextLogic';

export interface EmojiEntry {
    /** Without its colons, lower case. */
    shortcode: string;
    /** Inserted as-is. */
    emoji: string;
}

// The names GitHub and Slack use, so they are the ones people know. Emoji
// that browsers draw as black text by default carry U+FE0F, which asks for
// the colour form. `cross_mark` doubles `x`, which is too short for the popup.
export const DEFAULT_EMOJI: readonly EmojiEntry[] = ([
    ['warning', '⚠️'], ['white_check_mark', '✅'], ['x', '❌'], ['cross_mark', '❌'],
    ['stop_sign', '🛑'], ['no_entry', '⛔'], ['rotating_light', '🚨'], ['construction', '🚧'],
    ['fire', '🔥'], ['zap', '⚡'], ['droplet', '💧'], ['oil_drum', '🛢️'],
    ['thermometer', '🌡️'], ['snowflake', '❄️'], ['biohazard', '☣️'], ['radioactive', '☢️'],
    ['wrench', '🔧'], ['hammer_and_wrench', '🛠️'], ['gear', '⚙️'], ['nut_and_bolt', '🔩'],
    ['electric_plug', '🔌'], ['battery', '🔋'], ['lock', '🔒'], ['safety_vest', '🦺'],
    ['red_circle', '🔴'], ['yellow_circle', '🟡'], ['green_circle', '🟢'], ['bell', '🔔'],
    ['hourglass', '⌛'], ['information_source', 'ℹ️'], ['question', '❓'], ['exclamation', '❗'],
    ['mag', '🔍'], ['memo', '📝'], ['package', '📦'], ['truck', '🚚'],
    ['factory', '🏭'], ['test_tube', '🧪'], ['recycle', '♻️'], ['thumbsup', '👍']
] as const).map(([shortcode, emoji]) => ({ shortcode, emoji }));

/** A shortcode as an author may write it: ':Pump:' is 'pump'. '' when it holds
 *  a character that cannot be typed as part of one (a space, a colon). */
function cleanShortcode(raw: unknown): string {
    const code = raw === null || raw === undefined ? '' : String(raw).trim().replace(/^:|:$/g, '').toLowerCase();
    return /^[\p{L}\p{N}_+-]+$/u.test(code) ? code : '';
}

/**
 * The emoji to offer, in order: config.emoji merged into the built-in table,
 * by the rules of config.symbols (shared/symbols.ts). 'extend' starts from
 * the built-in table, 'replace' from an empty one. An entry whose shortcode
 * is already there updates it in place, any other is added at the end. An
 * empty `emoji` removes the entry; one left out (or not a string) keeps the
 * emoji it has, so in 'replace' a built-in shortcode alone brings that emoji
 * back. `raw` is what the prop tree holds; anything but an object counts as
 * nothing configured.
 */
export function resolveEmoji(raw: unknown): EmojiEntry[] {
    const cfg = (raw && typeof raw === 'object' ? raw : {}) as { mode?: unknown; items?: unknown };
    const list = new Map<string, string>();
    if (cfg.mode !== 'replace') {
        DEFAULT_EMOJI.forEach((e) => list.set(e.shortcode, e.emoji));
    }
    (Array.isArray(cfg.items) ? cfg.items : []).forEach((item: unknown) => {
        const o = (item && typeof item === 'object' ? item : {}) as { shortcode?: unknown; emoji?: unknown };
        const code = cleanShortcode(o.shortcode);
        if (!code) {
            return;
        }
        if (typeof o.emoji === 'string') {
            list.set(code, o.emoji.trim());
        } else if (!list.has(code)) {
            list.set(code, DEFAULT_EMOJI.find((e) => e.shortcode === code)?.emoji || '');
        }
    });
    return Array.from(list, ([shortcode, emoji]) => ({ shortcode, emoji })).filter((e) => e.emoji !== '');
}

/** The emoji of a complete shortcode, null when it is not in the list. */
export function findEmoji(list: EmojiEntry[], shortcode: string): string | null {
    const code = shortcode.toLowerCase();
    return list.find((e) => e.shortcode === code)?.emoji ?? null;
}

/**
 * The popup's suggestions for what was typed after `:`, in the shape the
 * @mention popup shows. Shortcodes that start with the query come first, then
 * those with a later word that does ('check' finds white_check_mark). Unlike
 * a mention, no match in the middle of a word: most colons are ordinary text
 * (' :on'), and each loose match would open the popup over it.
 */
export function filterEmoji(list: EmojiEntry[], query: string, limit: number = MENTION_RESULTS): Mentionable[] {
    const words = (s: string): string => `_${fold(s).replace(/-/g, '_')}`;
    const q = words(query);
    const hits = list.map((e) => ({ e, at: words(e.shortcode).indexOf(q) })).filter((h) => h.at >= 0);
    return [...hits.filter((h) => h.at === 0), ...hits.filter((h) => h.at > 0)]
        .slice(0, limit)
        .map(({ e }) => ({ id: e.shortcode, label: e.emoji }));
}

// A shortcode starts a word: only opening brackets and other emoji may stand
// between it and the space or line start before it. That one rule keeps 12:30,
// 1:50, https://, C:\temp and Note:ab as typed, and a colon inside an @mention
// query with the mention popup.
const LEAD = '(?:^|\\s)(?:[([{\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}]|\\uFE0F|\\u200D|\\u20E3)*';
const COMPLETE = new RegExp(`${LEAD}(:([\\p{L}\\p{N}_+-]+):)$`, 'u');
const PARTIAL = new RegExp(`${LEAD}(:([\\p{L}\\p{N}_+-]{2,}))$`, 'u');

export interface ShortcodeMatch {
    /** What stands in the text, colons included. */
    text: string;
    code: string;
}

function matchOf(re: RegExp, before: string): ShortcodeMatch | null {
    const m = re.exec(before);
    return m ? { text: m[1], code: m[2] } : null;
}

/** The `:shortcode:` that `before` (the line up to the cursor) ends in. */
export const completeShortcode = (before: string): ShortcodeMatch | null => matchOf(COMPLETE, before);

/** The `:` and two or more characters that `before` ends in. */
export const partialShortcode = (before: string): ShortcodeMatch | null => matchOf(PARTIAL, before);
