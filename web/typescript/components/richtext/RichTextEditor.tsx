import * as React from 'react';
import {
    ComponentMeta,
    ComponentProps,
    PComponent,
    PropertyTree,
    Size2d
} from '@inductiveautomation/perspective-client';
import { ControlledDraftHost } from '../../shared/controlledDraftHost';
import { RichTextController } from './richTextController';
import {
    Mentionable, filterMentionables, plainTextOf, sameIgnoringMentionLabels, schemaFeaturesKey, textOutputsOf, wordCountOf
} from './richTextLogic';
import { MentionSuggestionHooks, SuggestionHooks } from './richTextExtensions';
import { EmojiHooks } from './emojiExtension';
import { EmojiEntry, filterEmoji, findEmoji } from './emojiLogic';
import { RichTextProps, mapRteProps } from './richTextProps';
import { RteToolbar } from './RteToolbar';
import { MentionMenu } from './MentionMenu';

/** The palette values the parse rules are built from (names are UI only). */
const paletteValuesKey = (p: RichTextProps): string =>
    JSON.stringify([p.palette.color.map((e) => e.value), p.palette.highlight.map((e) => e.value)]);

// Must match RichTextEditor.COMPONENT_ID on the Java side.
export const COMPONENT_TYPE = 'mustrysolutions.perspective.input.richtexteditor';

interface RichTextEditorState {
    dirty: boolean;
    linkOpen: boolean;
    linkValue: string;
    imageOpen: boolean;
    imageValue: string;
    /** Bumped on selection changes so the toolbar re-reads active states. */
    toolbarTick: number;
}

/**
 * Rich text (WYSIWYG) editor / display. CONTROLLED, read-from-data:
 * `data.content` (sanitized-by-schema HTML) is the source of truth. Edits stay
 * a local draft (dirty badge) until Save fires `onSave` with {content,
 * plainText, wordCount} — the author's script persists it and rebinds
 * data.content; a rebind matching the draft clears the dirty state (grid batch
 * semantics). `mode: 'display'` renders the same schema-constrained document
 * read-only — the safe way to SHOW rich content anywhere.
 */
export class RichTextEditor extends ControlledDraftHost<RichTextProps, RichTextEditorState> {

    private hostRef = React.createRef<HTMLDivElement>();
    private ctrl: RichTextController | null = null;
    private lastToolbarSig = '';
    private mentionMenu = React.createRef<MentionMenu>();
    private emojiMenu = React.createRef<MentionMenu>();
    private lastMentionsSig: string | null = null;
    /** Set while unmounting: the editor's teardown closes an open
     *  suggestion popup, which must not update a component on its way out. */
    private unmounting = false;
    /** data.mentionables by id (first entry wins, as in the popup), rebuilt
     *  when the bound list changes. */
    private labelsFrom: Mentionable[] | null = null;
    private labels = new Map<string, string>();

    constructor(props: ComponentProps<RichTextProps>) {
        super(props);
        this.state = { dirty: false, linkOpen: false, linkValue: '', imageOpen: false, imageValue: '', toolbarTick: 0 };
    }

    componentDidMount(): void {
        this.createEditor();
        this.emitOutputs(this.props.props.content, false);
    }

    componentWillUnmount(): void {
        this.unmounting = true;
        this.disposeEditor();
    }

    componentDidUpdate(prev: ComponentProps<RichTextProps>): void {
        const p = this.props.props;
        const q = prev.props;
        const labelsChanged = JSON.stringify(p.mentionables) !== JSON.stringify(q.mentionables);
        // Schema-shaping props changed: rebuild the editor around the current
        // doc (the new editor syncs its labels and editability itself).
        const rebuild = schemaFeaturesKey(p.features) !== schemaFeaturesKey(q.features)
            || p.mode !== q.mode || p.placeholder !== q.placeholder
            || p.charLimit !== q.charLimit || p.maxImageKb !== q.maxImageKb
            || JSON.stringify(p.fonts) !== JSON.stringify(q.fonts)
            || paletteValuesKey(p) !== paletteValuesKey(q);
        if (rebuild) {
            this.rebuildEditor((keep) => {
                this.disposeEditor();
                this.createEditor(keep);
            });
        } else {
            if (p.enabled !== q.enabled && this.ctrl) {
                this.ctrl.setEditable(this.isEditable());
            }
            if (this.ctrl && p.features.mention && labelsChanged) {
                this.ctrl.syncMentionLabels();
            }
        }
        // The controlled bound-document round-trip lives in the base.
        this.reconcileBoundDoc(prev.props);
        // plainText reads the current labels and features.mention: re-derive
        // it when either may have changed.
        if (rebuild || labelsChanged) {
            this.refreshOutputs();
        }
    }

    // --- ControlledDraftHost contract ---------------------------------------
    protected readBoundDoc(props: RichTextProps): string { return props.content; }
    protected getDraftDoc(): string { return this.ctrl ? this.ctrl.getHTML() : ''; }
    protected hasEditor(): boolean { return this.ctrl !== null; }
    protected setEditorDoc(doc: string): void { this.ctrl?.setContent(doc); }
    /** A rename in data.mentionables between Save and the write-back relabels
     *  the draft's listed chips; that alone is not unsaved work. */
    protected draftMatches(draft: string, doc: string): boolean {
        const on = this.props.props.features.mention;
        return sameIgnoringMentionLabels(draft, doc, (id) => on && this.labelFor(id) !== null);
    }

    protected deriveOutputs(html: string): Record<string, unknown> {
        // charCount from the same HTML as plainText/wordCount, not TipTap's
        // CharacterCount storage, which is only mounted when charLimit > 0
        // and always reads the live draft. charCountOfHtml uses the limit's
        // own measure (no block separators, grapheme clusters, a mention node
        // is 1), so charCount never exceeds charLimit (#162, #163). A listed
        // mention reads as its current label, as its chip does.
        return textOutputsOf(html, this.props.props.features.mention, this.labelFor);
    }

    /** `html` is always the editor's own document here (Save, a display-mode
     *  checklist toggle), so its mentions are the editor's. */
    protected buildSavePayload(html: string): object {
        const plain = plainTextOf(html);
        return { content: html, plainText: plain, wordCount: wordCountOf(plain), mentions: this.ctrl ? this.ctrl.mentionIds() : [] };
    }

    /** Save/Discard also close any open popover. */
    protected onAfterCommit(): void {
        if (this.state.linkOpen || this.state.imageOpen) {
            this.setState({ linkOpen: false, imageOpen: false });
        }
    }

    private isEditable(): boolean {
        return this.props.props.mode === 'edit' && this.props.props.enabled;
    }

    private createEditor(content?: string): void {
        if (!this.hostRef.current) {
            return;
        }
        const p = this.props.props;
        this.ctrl = new RichTextController({
            element: this.hostRef.current,
            content: content !== undefined ? content : p.content,
            editable: this.isEditable(),
            placeholder: p.placeholder,
            features: p.features,
            charLimit: p.charLimit,
            maxImageKb: p.maxImageKb,
            fonts: p.fonts,
            palette: p.palette,
            onUpdate: this.onUserEdit,
            onSelectionChange: this.onSelectionChange,
            onDocChange: this.emitMentions,
            mention: this.mentionHooks,
            emoji: this.emojiHooks,
            onMentionClick: this.mentionClick
        });
        if (p.features.mention) {
            this.ctrl.syncMentionLabels();
        }
        this.emitMentions();
    }

    /** output.mentions follows the DRAFT (unlike plainText and the counts,
     *  which follow the saved document): a script can show who a note will
     *  notify before it is saved. Written only when the list changes. */
    private emitMentions = (): void => {
        if (!this.ctrl) {
            return;
        }
        // Without the feature there is no mention node to find.
        const ids = this.props.props.features.mention ? this.ctrl.mentionIds() : [];
        const sig = JSON.stringify(ids);
        if (sig !== this.lastMentionsSig) {
            this.lastMentionsSig = sig;
            this.props.store.props.write('output.mentions', ids);
        }
    };

    private popupHooks(menu: React.RefObject<MentionMenu>): Pick<SuggestionHooks, 'show' | 'hide' | 'keyDown'> {
        return {
            show: (p) => menu.current?.show(p),
            hide: () => {
                if (!this.unmounting) {
                    menu.current?.hide();
                }
            },
            keyDown: (e) => (menu.current ? menu.current.keyDown(e) : false)
        };
    }

    private mentionHooks: MentionSuggestionHooks = {
        ...this.popupHooks(this.mentionMenu),
        active: () => !this.unmounting && this.isEditable() && this.props.props.mentionables.length > 0,
        items: (query) => filterMentionables(this.props.props.mentionables, query),
        labelFor: (id) => this.labelFor(id)
    };

    private emojis = (): EmojiEntry[] => (this.props.props.features.emoji ? this.props.props.emojis : []);

    private emojiHooks: EmojiHooks = {
        ...this.popupHooks(this.emojiMenu),
        active: () => !this.unmounting && this.isEditable(),
        items: (query) => filterEmoji(this.emojis(), query),
        find: (shortcode) => findEmoji(this.emojis(), shortcode)
    };

    private labelFor = (id: string): string | null => {
        const list = this.props.props.mentionables;
        if (list !== this.labelsFrom) {
            this.labelsFrom = list;
            this.labels = new Map();
            list.forEach((m) => {
                if (!this.labels.has(m.id)) {
                    this.labels.set(m.id, m.label);
                }
            });
        }
        const label = this.labels.get(id);
        return label !== undefined ? label : null;
    };

    private mentionClick = (m: Mentionable): void => {
        if (this.props.props.mode === 'display') {
            this.fireEvent('onMentionClick', { id: m.id, label: m.label });
        }
    };

    private disposeEditor(): void {
        if (this.ctrl) {
            this.ctrl.dispose();
            this.ctrl = null;
        }
        // TipTap appends its editor element into the host; clear leftovers on rebuild.
        if (this.hostRef.current) {
            this.hostRef.current.innerHTML = '';
        }
    }

    private onUserEdit = (): void => {
        if (this.props.props.mode === 'display') {
            // A read-only editor only changes via interactive checklist toggles:
            // emit the updated document for the author to persist (controlled —
            // the write-back round-trips through the binding as a no-op render).
            if (this.ctrl) {
                const html = this.ctrl.getHTML();
                this.lastSaved = html;   // the round-trip is our own write landing
                this.fireEvent('onTaskToggle', this.buildSavePayload(html));
            }
            return;
        }
        this.markDirty();
    };

    /** Re-render ONLY when a toolbar-relevant active state actually changed.
     *  Every ProseMirror transaction lands here (each keystroke, each selection
     *  step) — an unconditional setState would re-render per keypress and its
     *  reflow can swallow events mid-gesture (double-click selection, rapid
     *  shift-arrow extension). */
    private onSelectionChange = (): void => {
        if (!this.ctrl) {
            return;
        }
        const c = this.ctrl;
        const sig = [
            'bold', 'italic', 'underline', 'strike', 'paragraph',
            'bulletList', 'orderedList', 'link', 'table'
        ].map((n) => (c.isActive(n) ? '1' : '0')).join('')
            + (c.isActive('taskList') ? '1' : '0')
            + [1, 2, 3].map((n) => (c.isActive('heading', { level: n }) ? '1' : '0')).join('')
            + (c.canUndo() ? '1' : '0') + (c.canRedo() ? '1' : '0')
            + '|' + c.currentFont() + '|' + c.currentColor() + '|' + c.currentHighlight();
        if (sig !== this.lastToolbarSig) {
            this.lastToolbarSig = sig;
            this.setState({ toolbarTick: this.state.toolbarTick + 1 });
        }
    };

    private save = (): void => {
        this.commitSave('onSave');
    };

    private discard = (): void => {
        this.commitDiscard();
    };

    // --- link popover -------------------------------------------------------
    private linkToggle = (): void => {
        if (!this.ctrl) {
            return;
        }
        this.setState({ linkOpen: !this.state.linkOpen, linkValue: this.ctrl.currentLink() });
    };

    private linkApply = (): void => {
        if (this.ctrl) {
            this.ctrl.setLink(this.state.linkValue);
        }
        this.setState({ linkOpen: false });
    };

    private linkRemove = (): void => {
        if (this.ctrl) {
            this.ctrl.setLink(null);
        }
        this.setState({ linkOpen: false });
    };

    private imageToggle = (): void => {
        this.setState({ imageOpen: !this.state.imageOpen, imageValue: '' });
    };

    private imagePick = (src: string): void => {
        if (this.ctrl && src) {
            this.ctrl.setImage(src);
        }
        this.setState({ imageOpen: false });
    };

    private imageApply = (): void => {
        if (this.ctrl && this.state.imageValue) {
            this.ctrl.setImage(this.state.imageValue);
        }
        this.setState({ imageOpen: false });
    };

    render() {
        const p = this.props.props;
        const editing = p.mode === 'edit';
        const classes = ['mustry-rte'];
        if (!editing) {
            classes.push('mustry-rte--display');
        }
        if (!p.enabled) {
            classes.push('is-disabled');
        }
        return (
            <div {...this.props.emit({ classes })}>
                {editing && p.showToolbar && (
                    <RteToolbar
                        labels={p.labels}
                        features={p.features}
                        enabled={p.enabled}
                        dirty={this.state.dirty}
                        canUndo={this.ctrl ? this.ctrl.canUndo() : false}
                        canRedo={this.ctrl ? this.ctrl.canRedo() : false}
                        fonts={p.fonts}
                        currentFont={this.ctrl ? this.ctrl.currentFont() : ''}
                        onFont={(f) => this.ctrl && this.ctrl.setFont(f)}
                        imageLibrary={p.imageLibrary}
                        onImagePick={this.imagePick}
                        isActive={(name, attrs) => (this.ctrl ? this.ctrl.isActive(name, attrs) : false)}
                        onCommand={(cmd, arg) => this.ctrl && this.ctrl.command(cmd, arg)}
                        linkOpen={this.state.linkOpen}
                        linkValue={this.state.linkValue}
                        onLinkToggle={this.linkToggle}
                        onLinkChange={(v) => this.setState({ linkValue: v })}
                        onLinkApply={this.linkApply}
                        onLinkRemove={this.linkRemove}
                        imageOpen={this.state.imageOpen}
                        imageValue={this.state.imageValue}
                        onImageToggle={this.imageToggle}
                        onImageChange={(v) => this.setState({ imageValue: v })}
                        onImageApply={this.imageApply}
                        symbolGroups={p.symbolGroups}
                        onInsertText={(t) => this.ctrl && this.ctrl.insertText(t)}
                        onFocusEditor={() => this.ctrl && this.isEditable() && this.ctrl.focus()}
                        palette={p.palette}
                        currentColor={this.ctrl ? this.ctrl.currentColor() : ''}
                        currentHighlight={this.ctrl ? this.ctrl.currentHighlight() : ''}
                        onColor={(v) => this.ctrl && this.ctrl.setColor(v)}
                        onHighlight={(v) => this.ctrl && this.ctrl.setHighlight(v)}
                        onSave={this.save}
                        onDiscard={this.discard}
                    />
                )}
                <div className="mustry-rte-content" ref={this.hostRef} />
                {editing && p.features.mention && (
                    <MentionMenu
                        ref={this.mentionMenu}
                        listLabel={p.labels.mentionList}
                        emptyLabel={p.labels.mentionEmpty}
                        themeSource={() => this.hostRef.current}
                    />
                )}
                {editing && p.features.emoji && (
                    <MentionMenu
                        ref={this.emojiMenu}
                        listLabel={p.labels.emojiList}
                        // Not shown: the `:` popup closes when nothing matches.
                        emptyLabel={p.labels.mentionEmpty}
                        // ' :no' can be plain text: Enter must not replace it.
                        startUnselected
                        themeSource={() => this.hostRef.current}
                    />
                )}
            </div>
        );
    }
}

export class RichTextEditorMeta implements ComponentMeta {

    getComponentType(): string {
        return COMPONENT_TYPE;
    }

    getViewComponent(): PComponent {
        // PComponent is typed over PlainObject props; getPropsReducer below is
        // what actually guarantees the shape this class receives.
        return RichTextEditor as unknown as PComponent;
    }

    getDefaultSize(): Size2d {
        return { width: 560, height: 320 };
    }

    getPropsReducer(tree: PropertyTree): RichTextProps {
        return mapRteProps(tree);
    }
}
