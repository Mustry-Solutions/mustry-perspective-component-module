// Reads the Perspective PropertyTree into the typed props the component uses.
// Kept separate (and PropertyTree-thin) so it stays testable with a fake reader.
import { PropertyTree } from '@inductiveautomation/perspective-client';
import { RteLabels, rteLabelBase, rtePaletteNames } from '../../shared/labels/richtext';
import { symbolGroupNames } from '../../shared/labels/symbols';
import { NamedSymbolGroup, readSymbolConfig, resolveSymbolGroups } from '../../shared/symbols';
import { ALL_FEATURES, Mentionable, RteFeatures, readMentionables } from './richTextLogic';
import { EmojiEntry, resolveEmoji } from './emojiLogic';
import { RtePalettes, resolvePalette } from './paletteLogic';

export type RteMode = 'edit' | 'display';

export interface RichTextProps {
    mode: RteMode;
    enabled: boolean;
    showToolbar: boolean;
    placeholder: string;
    locale: string;
    labels: RteLabels;
    features: RteFeatures;
    charLimit: number;
    maxImageKb: number;
    fonts: string[];
    content: string;
    imageLibrary: Array<{ label: string; src: string }>;
    /** The symbols menu's groups: config.symbols merged into the built-in table. */
    symbolGroups: NamedSymbolGroup[];
    /** Who the `@` popup offers (data.mentionables). */
    mentionables: Mentionable[];
    /** What `:shortcode:` can insert: config.emoji merged into the built-in table. */
    emojis: EmojiEntry[];
    /** The text colour and highlight swatches: config.palette, or the
     *  built-in palettes when a list is empty. */
    palette: RtePalettes;
}

export function mapRteProps(tree: PropertyTree): RichTextProps {
    const locale = tree.readString('config.locale', '');
    // config.locale picks the built-in label language; config.labels.* overrides per key.
    const base = rteLabelBase(locale);
    const labels = {} as Record<string, string>;
    (Object.keys(base) as Array<keyof RteLabels>).forEach((k) => {
        const v = tree.readString(`config.labels.${k}`, '');
        labels[k] = v !== '' ? v : base[k];
    });

    const features = {} as Record<string, boolean>;
    (Object.keys(ALL_FEATURES) as Array<keyof RteFeatures>).forEach((k) => {
        features[k] = tree.readBoolean(`config.features.${k}`, true);
    });

    return {
        mode: tree.readString('config.mode', 'edit') === 'display' ? 'display' : 'edit',
        enabled: tree.readBoolean('config.enabled', true),
        showToolbar: tree.readBoolean('config.showToolbar', true),
        placeholder: tree.readString('config.placeholder', ''),
        locale,
        labels: labels as unknown as RteLabels,
        features: features as unknown as RteFeatures,
        charLimit: tree.readNumber('config.charLimit', 0),
        maxImageKb: tree.readNumber('config.maxImageKb', 256),
        fonts: (tree.readArray('config.fonts', []) || [])
            .map((f: unknown) => String(f ?? '').trim()).filter((f: string) => f.length > 0),
        content: tree.readString('data.content', ''),
        imageLibrary: (tree.readArray('data.imageLibrary', []) || [])
            .map((e: unknown) => {
                const o = (e || {}) as { label?: unknown; src?: unknown };
                return { label: String(o.label ?? ''), src: String(o.src ?? '') };
            })
            .filter((e: { label: string; src: string }) => e.src.length > 0),
        symbolGroups: resolveSymbolGroups(readSymbolConfig({
            mode: tree.readString('config.symbols.mode', 'extend'),
            groups: tree.readArray('config.symbols.groups', [])
        }), symbolGroupNames(locale)),
        mentionables: readMentionables(tree.readArray('data.mentionables', [])),
        // Read whole: a path through it throws when a bad-quality binding made it null.
        emojis: resolveEmoji(tree.read('config.emoji')),
        palette: {
            color: resolvePalette('color', tree.readArray('config.palette.color', []), rtePaletteNames(locale)),
            highlight: resolvePalette('highlight', tree.readArray('config.palette.highlight', []), rtePaletteNames(locale))
        }
    };
}
