// The TipTap lifecycle wrapper: builds the editor with a feature-constrained
// schema (only allowlisted node/mark types can EXIST in the document — that is
// the sanitization model: unknown markup is dropped on parse, scripts and
// event-handler attributes can never enter), and exposes the small imperative
// surface the class component drives. DOM-facing, hence untested; anything
// with logic lives in richTextLogic.ts, and the extension set (which decides
// the schema) in richTextExtensions.ts.
import { Editor } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { Mentionable, imageSrcWithinPolicy, mentionIdsOf, sanitizeUrl } from './richTextLogic';
import { exitSuggestion } from '@tiptap/suggestion';
import { EMOJI_SUGGESTION_KEY, EmojiHooks, emojiShortcodes } from './emojiExtension';
import {
    BOUND_CONTENT_KEY, MENTION_LABEL_KEY, MENTION_SUGGESTION_KEY, MentionSuggestionHooks, RteSchemaOpts, rteExtensions
} from './richTextExtensions';

export interface RteControllerOpts extends RteSchemaOpts {
    element: HTMLElement;
    content: string;
    /** Document changed by user input (typing, toolbar commands) — in a
     *  read-only editor this only happens via checklist toggles. */
    onUpdate: () => void;
    /** Selection or stored-marks changed — the toolbar re-reads active states. */
    onSelectionChange: () => void;
    /** The document changed, however (typing, a command, new bound content). */
    onDocChange: () => void;
    /** The `@` suggestion popup (config.features.mention). */
    mention: MentionSuggestionHooks;
    /** Emoji by shortcode and its `:` popup (config.features.emoji). */
    emoji: EmojiHooks;
    /** A mention clicked or tapped in a read-only editor (display mode). */
    onMentionClick: (mention: Mentionable) => void;
}

export class RichTextController {
    private editor: Editor;
    private maxImageKb: number;

    constructor(opts: RteControllerOpts) {
        const f = opts.features;
        this.maxImageKb = opts.maxImageKb;
        this.editor = new Editor({
            element: opts.element,
            editable: opts.editable,
            content: opts.content,
            extensions: [
                ...rteExtensions(opts, (node, checked) => this.applyReadOnlyCheck(node, checked), opts.mention),
                emojiShortcodes(opts.emoji)
            ],
            editorProps: {
                // A mention chip. Display mode: a button for the author's
                // script (open a profile, call someone). Editing: the cursor
                // goes right after the chip. Left to the browser, the click
                // put the caret inside the non-editable chip, where typing
                // went nowhere.
                handleClickOn: (view, _pos, node, nodePos, _event, direct) => {
                    if (node.type.name !== 'mention' || !direct) {
                        return false;
                    }
                    if (this.editor.isEditable) {
                        const after = TextSelection.create(view.state.doc, nodePos + node.nodeSize);
                        view.dispatch(view.state.tr.setSelection(after));
                        return true;
                    }
                    const id = node.attrs.id === null || node.attrs.id === undefined ? '' : String(node.attrs.id);
                    const label = node.attrs.label === null || node.attrs.label === undefined ? '' : String(node.attrs.label);
                    opts.onMentionClick({ id, label: label || id });
                    return true;
                },
                // Pasted image FILES embed as size-capped data URIs; oversized
                // or non-image pastes fall through to default handling.
                handlePaste: (_view, e: ClipboardEvent) => {
                    if (!f.image || !this.editor.isEditable || !e.clipboardData) {
                        return false;
                    }
                    const items = Array.from(e.clipboardData.items).filter((i) => i.type.startsWith('image/'));
                    if (!items.length) {
                        return false;
                    }
                    const file = items[0].getAsFile();
                    if (!file) {
                        return false;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                        const src = imageSrcWithinPolicy(String(reader.result || ''), opts.maxImageKb);
                        // The editor may have been disabled during the read.
                        if (src && this.editor.isEditable) {
                            this.editor.chain().focus().setImage({ src }).run();
                        }
                    };
                    reader.readAsDataURL(file);
                    return true;
                }
            },
            onUpdate: () => opts.onUpdate(),
            // Focus left the editor (Tab, another window) with a suggestion
            // popup open: close it, or it would hang over the page with nothing
            // typing into it. A press on the popup itself keeps the focus.
            onBlur: () => this.closeSuggestionPopups(),
            onSelectionUpdate: () => opts.onSelectionChange(),
            onTransaction: ({ transaction }) => {
                opts.onSelectionChange();
                if (transaction.docChanged) {
                    opts.onDocChange();
                }
            }
        });
    }

    dispose(): void {
        this.editor.destroy();
    }

    /** A display-mode checklist toggle. Applies the attribute change TipTap
     *  only shows visually; the dispatched transaction fires onUpdate, and the
     *  component turns that into onTaskToggle. */
    private applyReadOnlyCheck(node: PMNode, checked: boolean): boolean {
        const { state, view } = this.editor;
        let done = false;
        state.doc.descendants((n, pos) => {
            if (done) {
                return false;
            }
            if (n === node) {
                view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, checked }));
                done = true;
                return false;
            }
            return true;
        });
        return done;
    }

    getHTML(): string {
        return this.editor.getHTML();
    }

    /** Bring the mention labels in line with data.mentionables after it
     *  changed. History-exempt and no update event: the editor stays clean
     *  (a display-mode editor fires no onTaskToggle), and the next Save
     *  stores the current labels. */
    syncMentionLabels(): void {
        this.editor.view.dispatch(this.editor.state.tr
            .setMeta(MENTION_LABEL_KEY, true)
            .setMeta('addToHistory', false)
            .setMeta('preventUpdate', true));
    }

    /** The distinct ids mentioned in the document, in order. */
    mentionIds(): string[] {
        return mentionIdsOf(this.editor.state.doc);
    }

    /** Replace the document (external/bound content — no user-update event, and
     *  NOT undoable: without the history opt-out, the binding's arrival becomes
     *  an undo step and Ctrl-Z could blank the document). The history of the
     *  document it replaces goes too, or undo would bring that one's text into
     *  this one. Marked as bound, so charLimit lets it through. */
    setContent(html: string): void {
        // A new state is ProseMirror's way to clear the history. Before the
        // new content, so the toolbar follows from that transaction.
        const { state, view } = this.editor;
        view.updateState(EditorState.create({ doc: state.doc, selection: state.selection, plugins: state.plugins }));
        this.editor.chain()
            .command(({ tr }) => {
                tr.setMeta('addToHistory', false).setMeta(BOUND_CONTENT_KEY, true);
                return true;
            })
            .setContent(html, { emitUpdate: false })
            .run();
    }

    /** Disabling closes a suggestion popup first: left open, a pick from it
     *  would still insert into the disabled editor. (Chromium blurs a
     *  focused editor that stops being editable, which also closes it; this
     *  does not rely on that.) No update event: TipTap sends one by default,
     *  which would pass for a user edit (#366). */
    setEditable(editable: boolean): void {
        if (!editable) {
            this.closeSuggestionPopups();
        }
        this.editor.setEditable(editable, false);
    }

    private closeSuggestionPopups(): void {
        [MENTION_SUGGESTION_KEY, EMOJI_SUGGESTION_KEY].forEach((key) => {
            const s = key.getState(this.editor.state) as { active?: boolean } | undefined;
            if (s && s.active) {
                exitSuggestion(this.editor.view, key);
            }
        });
    }

    isActive(name: string, attrs?: Record<string, unknown>): boolean {
        return this.editor.isActive(name, attrs);
    }

    /** Toolbar commands, routed through one entry point. */
    command(cmd: string, arg?: number): void {
        const c = this.editor.chain().focus();
        switch (cmd) {
            case 'bold': c.toggleBold().run(); break;
            case 'italic': c.toggleItalic().run(); break;
            case 'underline': c.toggleUnderline().run(); break;
            case 'strike': c.toggleStrike().run(); break;
            case 'paragraph': c.setParagraph().run(); break;
            case 'heading': c.toggleHeading({ level: (arg || 1) as 1 | 2 | 3 }).run(); break;
            case 'bulletList': c.toggleBulletList().run(); break;
            case 'orderedList': c.toggleOrderedList().run(); break;
            case 'checklist': c.toggleTaskList().run(); break;
            case 'insertTable': c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
            case 'addRow': c.addRowAfter().run(); break;
            case 'addColumn': c.addColumnAfter().run(); break;
            case 'deleteTable': c.deleteTable().run(); break;
            case 'undo': c.undo().run(); break;
            case 'redo': c.redo().run(); break;
        }
    }

    canUndo(): boolean {
        return this.editor.can().undo();
    }

    canRedo(): boolean {
        return this.editor.can().redo();
    }

    /** The selection's font family ('' = theme default). */
    currentFont(): string {
        return (this.editor.getAttributes('textStyle').fontFamily as string) || '';
    }

    /** Apply a font family to the selection; '' returns to the theme default. */
    setFont(family: string): void {
        const c = this.editor.chain().focus();
        if (family) {
            c.setFontFamily(family).run();
        } else {
            c.unsetFontFamily().run();
        }
    }

    /** The selection's text colour, '' for the theme's own. */
    currentColor(): string {
        return (this.editor.getAttributes('textStyle').color as string) || '';
    }

    /** Colour the selection with a palette value; '' removes the colour.
     *  The value is a palette entry, which paletteColor renders as is. */
    setColor(value: string): void {
        // Focus now, not through the chain's focus(): see focus().
        this.focus();
        const c = this.editor.chain();
        if (value) {
            c.setColor(value).run();
        } else {
            c.unsetColor().run();
        }
    }

    /** The selection's highlight colour, '' when not highlighted. */
    currentHighlight(): string {
        return (this.editor.getAttributes('highlight').color as string) || '';
    }

    /** Highlight the selection with a palette value; '' removes it. */
    setHighlight(value: string): void {
        this.focus();
        const c = this.editor.chain();
        if (value) {
            c.setHighlight({ color: value }).run();
        } else {
            c.unsetHighlight().run();
        }
    }

    /** Insert an image by (sanitized) URL: http(s), relative, or data:image/*
     *  within config.maxImageKb. */
    setImage(src: string): void {
        const safe = imageSrcWithinPolicy(src, this.maxImageKb);
        if (safe) {
            this.editor.chain().focus().setImage({ src: safe }).run();
        }
    }

    /** The current selection's link href, '' when none. */
    currentLink(): string {
        return (this.editor.getAttributes('link').href as string) || '';
    }

    /** Apply a (sanitized) link to the selection; null/empty removes it. */
    setLink(url: string | null): void {
        const safe = url ? sanitizeUrl(url) : null;
        const c = this.editor.chain().focus().extendMarkRange('link');
        if (safe) {
            c.setLink({ href: safe }).run();
        } else {
            c.unsetLink().run();
        }
    }

    /** Insert plain text at the cursor (replacing a selection) with the marks
     *  in effect there, then show the cursor. Not insertContent: that parses
     *  a string as HTML, so a configured symbol such as '<b>' would become
     *  markup instead of text. */
    insertText(text: string): void {
        if (!text) {
            return;
        }
        this.focus();
        this.editor.commands.command(({ tr, dispatch }) => {
            if (dispatch) {
                tr.insertText(text).scrollIntoView();
            }
            return true;
        });
    }

    /** Focus the editor at its cursor NOW. TipTap's focus command waits for
     *  the next animation frame, and a toolbar menu that closes in the
     *  meantime leaves focus on <body>: a key pressed in that frame is lost. */
    focus(): void {
        this.editor.view.focus();
    }
}
