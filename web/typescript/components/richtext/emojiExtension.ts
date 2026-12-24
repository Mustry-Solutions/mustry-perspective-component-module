// Emoji by `:shortcode:` as a TipTap extension: the input rule and the `:`
// suggestion popup. Apart from richTextExtensions.ts, which decides the
// document schema: an emoji is plain text and adds nothing to it. The rules
// for where a shortcode may stand are in emojiLogic.ts.
import { Extension, InputRule } from '@tiptap/core';
import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history';
import { PluginKey, Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Suggestion } from '@tiptap/suggestion';
import { completeShortcode, partialShortcode } from './emojiLogic';
import { BOUND_CONTENT_KEY, SuggestionHooks, popupRender } from './richTextExtensions';
import { Mentionable } from './richTextLogic';

/** The `:` emoji suggestion plugin's key: the controller closes it on blur. */
export const EMOJI_SUGGESTION_KEY = new PluginKey('emojiSuggestion');

export interface EmojiHooks extends SuggestionHooks {
    /** The emoji of a complete shortcode, null when there is none (or the
     *  feature is off). */
    find: (shortcode: string) => string | null;
}

/** Whether `tr` typed right before the cursor, or deleted part of the word
 *  there (correcting ':firr'). A list button, an indent, a join or a longer
 *  deletion only changes the document around older text. */
function typesAtCursor(tr: Transaction): boolean {
    return tr.steps.some((step, i) => {
        if (!(step instanceof ReplaceStep)
            || tr.mapping.slice(i + 1).map(step.from + step.slice.size) !== tr.selection.from) {
            return false;
        }
        const { content, size } = step.slice;
        // A block boundary counts as a space: a join is not a correction.
        return size > 0 ? content.textBetween(0, content.size) !== ''
            : /^\S+$/.test(tr.docs[i].textBetween(step.from, step.to, ' ', ' '))
                && tr.docs[i].resolve(step.from).sameParent(tr.docs[i].resolve(step.to));
    });
}

/**
 * Emoji by shortcode: typing the closing colon of a known `:shortcode:`
 * replaces it with the emoji, and `:` plus two characters opens the popup.
 * Either way the replacement is an undo step of its own, so undo gives back
 * the text as it was typed. Pasted and bound text is never converted.
 * Always mounted: toggling config.features.emoji does not rebuild the editor
 * (schemaFeaturesKey), so the hooks answer for the current config.
 */
export function emojiShortcodes(hooks: EmojiHooks): Extension {
    return Extension.create({
        name: 'emojiShortcodes',
        priority: 101, // ahead of the keymaps (100), for the popup's keys
        addInputRules() {
            return [new InputRule({
                find: (before) => {
                    const m = completeShortcode(before);
                    const emoji = m && hooks.find(m.code);
                    return m && emoji ? { index: before.length - m.text.length, text: m.text, data: { emoji } } : null;
                },
                handler: ({ state, range, match }) => {
                    state.tr.insertText(match.data?.emoji, range.from, range.to);
                },
                // Backspace deletes the emoji, as it does after a pick;
                // TipTap would bring the shortcode back.
                undoable: false
            })];
        },
        addProseMirrorPlugins() {
            return [Suggestion<Mentionable, Mentionable>({
                editor: this.editor,
                char: ':',
                pluginKey: EMOJI_SUGGESTION_KEY,
                decorationClass: 'mustry-rte-mention-query',
                findSuggestionMatch: ({ $position }) => {
                    // One character per inline leaf, so offsets stay positions.
                    const before = $position.parent.textBetween(0, $position.parentOffset, undefined,
                        (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : '\uFFFC'));
                    const m = partialShortcode(before);
                    return m && {
                        range: { from: $position.pos - m.text.length, to: $position.pos }, query: m.code, text: m.text
                    };
                },
                allow: ({ editor }) => hooks.active() && editor.view.hasFocus(),
                // Opens only for text being typed, not when the cursor lands
                // behind older text or something other than typing changes the
                // note around it, and then stays with that query. No "No
                // matches" box either: a colon is mostly just a colon.
                shouldShow: ({ editor, range, query, transaction }) => {
                    // A plugin's follow-up belongs to the change it follows.
                    const tr: Transaction = transaction.getMeta('appendedTransaction') || transaction;
                    if (isHistoryTransaction(tr) || tr.getMeta('paste') || tr.getMeta(BOUND_CONTENT_KEY)) {
                        return false;
                    }
                    // The state before this change.
                    const open = EMOJI_SUGGESTION_KEY.getState(editor.state);
                    const sameQuery = !!open?.active && tr.mapping.map(open.range.from) === range.from;
                    return (sameQuery || typesAtCursor(tr)) && hooks.items(query).length > 0;
                },
                items: ({ query }) => hooks.items(query),
                command: ({ editor, range, props }) => {
                    editor.view.dispatch(closeHistory(editor.state.tr)
                        .insertText(props.label, range.from, range.to));
                },
                render: popupRender(hooks)
            })];
        }
    });
}
