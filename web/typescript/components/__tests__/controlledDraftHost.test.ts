// The controlled-document round-trip shared by the Rich Text and Code editors,
// driven through a fake editor. perspective-client ships only a hashed browser
// bundle (nothing node can resolve), so its Component is a virtual mock: a
// bare class with a synchronous setState. Everything else is the real
// ControlledDraftHost.
import { ComponentProps } from '@inductiveautomation/perspective-client';
import { ControlledDraftHost, DraftHostState } from '../../shared/controlledDraftHost';
import { sameIgnoringMentionLabels } from '../richtext/richTextLogic';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: class {
        props: unknown;
        state: unknown;
        constructor(props: unknown) {
            this.props = props;
        }
        setState(patch: object): void {
            this.state = { ...(this.state as object), ...patch };
        }
    }
}), { virtual: true });

interface DocProps {
    doc: string;
}

/** A host whose "editor" is a string; outputs land in `written`. */
class FakeEditorHost extends ControlledDraftHost<DocProps, DraftHostState> {
    editorDoc: string;
    readonly written: Record<string, unknown>;

    constructor(doc: string) {
        const written: Record<string, unknown> = {};
        super({
            props: { doc },
            eventsEnabled: false,
            store: { props: { write: (k: string, v: unknown) => { written[k] = v; } } }
        } as unknown as ComponentProps<DocProps>);
        this.written = written;
        this.state = { dirty: false };
        this.editorDoc = doc;
    }

    protected readBoundDoc(props: DocProps): string { return props.doc; }
    protected getDraftDoc(): string { return this.editorDoc; }
    protected hasEditor(): boolean { return true; }
    protected setEditorDoc(doc: string): void { this.editorDoc = doc; }
    protected deriveOutputs(doc: string): Record<string, unknown> { return { length: doc.length }; }
    protected buildSavePayload(doc: string): object { return { doc }; }

    // --- what the operator and the binding do -------------------------------
    type(doc: string): void {
        this.editorDoc = doc;
        this.markDirty();
    }

    save(): void {
        this.commitSave('onSave');
    }

    /** The binding delivers a new bound document (componentDidUpdate). */
    bind(doc: string): void {
        const prev = this.props.props;
        (this.props as { props: DocProps }).props = { doc };
        this.reconcileBoundDoc(prev);
    }
}

describe('ControlledDraftHost bound-document round-trip', () => {
    it('our save landing clears dirty when the editor still holds it', () => {
        const host = new FakeEditorHost('a');
        host.type('ab');
        host.save();
        host.bind('ab');
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        expect(host.editorDoc).toBe('ab');
    });

    it('typing after Save stays dirty when the save lands (#134)', () => {
        const host = new FakeEditorHost('a');
        host.type('ab');
        host.save();
        host.type('abc');
        host.bind('ab');
        expect(host.state.dirty).toBe(true);
        expect(host.written['output.isDirty']).toBe(true);
        expect(host.editorDoc).toBe('abc');
        // Outputs follow the bound doc, as for any external change while dirty.
        expect(host.written['output.length']).toBe(2);
    });

    it('a later external change does not overwrite that typing (#134)', () => {
        const host = new FakeEditorHost('a');
        host.type('ab');
        host.save();
        host.type('abc');
        host.bind('ab');
        host.bind('external');
        expect(host.editorDoc).toBe('abc');
        expect(host.state.dirty).toBe(true);
    });

    it('saving the newer draft then clears dirty', () => {
        const host = new FakeEditorHost('a');
        host.type('ab');
        host.save();
        host.type('abc');
        host.bind('ab');
        host.save();
        host.bind('abc');
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        expect(host.editorDoc).toBe('abc');
    });

    it('an external change while clean replaces the editor document', () => {
        const host = new FakeEditorHost('a');
        host.bind('b');
        expect(host.editorDoc).toBe('b');
        expect(host.state.dirty).toBe(false);
    });

    it('going back to a note saved before, after showing another, follows it', () => {
        const host = new FakeEditorHost('note A');
        host.type('note A, edited');
        host.save();
        host.bind('note B');   // the operator moves on before the save is written back
        host.bind('note A, edited');
        expect(host.editorDoc).toBe('note A, edited');
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        expect(host.written['output.length']).toBe('note A, edited'.length);
    });
});

// The rich text editor relabels a listed mention on its own (no user edit)
// when data.mentionables changes. Its draft then differs from the landed save
// in that label only, which must not count as unsaved work.
class MentionHost extends FakeEditorHost {
    protected draftMatches(draft: string, doc: string): boolean {
        return sameIgnoringMentionLabels(draft, doc, (id) => id === 'mvermeer');
    }

    /** The label sync: the editor rewrites its own document, no update event. */
    relabel(doc: string): void {
        this.editorDoc = doc;
    }
}

describe('a mention relabel between Save and the write-back', () => {
    const chip = (label: string): string =>
        `<span data-type="mention" data-id="mvermeer" data-label="${label}">@${label}</span>`;
    const before = `<p>Ask ${chip('Mia Vermeer')}</p>`;
    const saved = `<p>Ask ${chip('Mia Vermeer')} today</p>`;
    const renamed = `<p>Ask ${chip('Mia Vermeer-Smit')} today</p>`;

    it('the landed save counts as clean, and the next bound content is followed', () => {
        const host = new MentionHost(before);
        host.type(saved);
        host.save();
        host.relabel(renamed);
        host.bind(saved);
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        host.bind('<p>from the script</p>');
        expect(host.editorDoc).toBe('<p>from the script</p>');
    });

    it('typing since the save still counts as unsaved', () => {
        const host = new MentionHost(before);
        host.type(saved);
        host.save();
        host.type(`<p>Ask ${chip('Mia Vermeer')} today!</p>`);
        host.relabel(`<p>Ask ${chip('Mia Vermeer-Smit')} today!</p>`);
        host.bind(saved);
        expect(host.state.dirty).toBe(true);
        expect(host.written['output.isDirty']).toBe(true);
    });
});

// Outputs that read more than the document (rich text: current mention
// labels) are re-derived on demand, from the document they last showed,
// which is neither the last save nor the bound document in every case.
class SuffixHost extends FakeEditorHost {
    suffix = '';
    protected deriveOutputs(doc: string): Record<string, unknown> { return { text: doc + this.suffix }; }
    refresh(suffix: string): void {
        this.suffix = suffix;
        this.refreshOutputs();
    }
}

describe('refreshOutputs', () => {
    it('re-derives from the bound document that replaced an older save', () => {
        const host = new SuffixHost('a');
        host.type('draft A');
        host.save();
        host.bind('next note');
        host.refresh('!');
        expect(host.written['output.text']).toBe('next note!');
        expect(host.written['output.isDirty']).toBe(false);
    });

    it('re-derives from the bound document while the draft is dirty, and keeps it dirty', () => {
        const host = new SuffixHost('a');
        host.type('typing');
        host.bind('external');
        host.refresh('!');
        expect(host.written['output.text']).toBe('external!');
        expect(host.written['output.isDirty']).toBe(true);
        expect(host.editorDoc).toBe('typing');
    });

    it('re-derives from the save itself before its write-back lands', () => {
        const host = new SuffixHost('a');
        host.type('saved');
        host.save();
        host.refresh('!');
        expect(host.written['output.text']).toBe('saved!');
    });
});

// An editor that re-parses what it is given, as TipTap drops a trailing
// space and collapses double spaces. Its own draft, once saved, is exact;
// only a rebuild or bound content goes through the parser.
class ParsingHost extends FakeEditorHost {
    protected setEditorDoc(doc: string): void { this.editorDoc = ParsingHost.parse(doc); }
    static parse(doc: string): string { return doc.replace(/ +/g, ' ').replace(/ $/, ''); }

    /** Props that shape the editor change, with or without a new bound doc,
     *  in one update (componentDidUpdate: rebuild, then reconcile). */
    rebuildWith(doc?: string): void {
        const prev = this.props.props;
        if (doc !== undefined) {
            (this.props as { props: DocProps }).props = { doc };
        }
        this.rebuildEditor((keep) => { this.editorDoc = ParsingHost.parse(keep); });
        this.reconcileBoundDoc(prev);
    }
}

describe('a rebuild around a Save and its write-back', () => {
    const saved = 'Ask @Mia ';   // a picked mention leaves a space after the chip

    it('the write-back arriving in the same update as the rebuild is clean', () => {
        const host = new ParsingHost('a');
        host.type(saved);
        host.save();
        host.rebuildWith(saved);
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        host.bind('next note');
        expect(host.editorDoc).toBe('next note');
    });

    it('the write-back arriving after the rebuild is clean', () => {
        const host = new ParsingHost('a');
        host.type(saved);
        host.save();
        host.rebuildWith();
        host.bind(saved);
        expect(host.state.dirty).toBe(false);
        expect(host.written['output.isDirty']).toBe(false);
        host.bind('next note');
        expect(host.editorDoc).toBe('next note');
    });

    it('a draft that is dirty when the rebuild happens stays, and stays dirty', () => {
        const host = new ParsingHost('a');
        host.type(saved);
        host.save();
        host.type('Ask @Mia  and Jan');
        host.rebuildWith(saved);
        expect(host.state.dirty).toBe(true);
        expect(host.editorDoc).toBe('Ask @Mia and Jan');
        host.bind('external');
        expect(host.editorDoc).toBe('Ask @Mia and Jan');
        expect(host.state.dirty).toBe(true);
    });
});
