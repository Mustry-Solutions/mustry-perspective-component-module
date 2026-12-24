/**
 * @jest-environment jsdom
 */
// Bound notes arriving in the real RichTextEditor, with real React and TipTap
// (jsdom). What goes wrong here sits between TipTap's plugins and events and
// the component, which a fake editor would not show. perspective-client is a
// virtual mock: it ships only a hashed browser bundle.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { ComponentProps, PropertyTree } from '@inductiveautomation/perspective-client';
import { RichTextEditor } from '../richtext/RichTextEditor';
import { RichTextProps, mapRteProps } from '../richtext/richTextProps';
import { propertyTreeReader } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component
}), { virtual: true });

const SHORT = '<p>short</p>';
const LONG = '<p>this one is much longer</p>';

let container: HTMLDivElement;
let outputs: Record<string, unknown>;
let events: string[];

/** The binding or the author delivers these props. */
function show(content: string, config: Record<string, unknown> = {}): void {
    const props = {
        props: mapRteProps(propertyTreeReader({ data: { content }, config }) as unknown as PropertyTree),
        eventsEnabled: true,
        store: { props: { write: (key: string, value: unknown) => { outputs[key] = value; } } },
        componentEvents: { fireComponentEvent: (name: string) => { events.push(name); } },
        emit: () => ({})
    } as unknown as ComponentProps<RichTextProps>;
    ReactDOM.render(React.createElement(RichTextEditor, props), container);
}

const shown = (): string => container.querySelector('.ProseMirror')!.textContent!;
const markedChanged = (): boolean => container.querySelector('.mustry-commit-badge:not([aria-hidden="true"])') !== null;

function clearNote(): void {
    const { editor } = container.querySelector('.ProseMirror') as unknown as
        { editor: { commands: { clearContent(emitUpdate: boolean): void } } };
    editor.commands.clearContent(true);
}

function typeAtEnd(text: string): void {
    const { editor } = container.querySelector('.ProseMirror') as unknown as
        { editor: { state: { doc: { content: { size: number } } }; commands: { insertContentAt(pos: number, text: string): void } } };
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, text);
}

/** The paste event a browser fires (jsdom has no ClipboardEvent). */
function pasteAtEnd(text: string): void {
    const dom = container.querySelector('.ProseMirror')!;
    const { editor } = dom as unknown as
        { editor: { state: { doc: { content: { size: number } } }; commands: { setTextSelection(pos: number): void } } };
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    const clipboardData = { items: [], files: [], getData: (type: string) => (type === 'text/plain' ? text : '') };
    dom.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }));
}

function deleteRange(from: number, to: number): void {
    const { editor } = container.querySelector('.ProseMirror') as unknown as
        { editor: { commands: { deleteRange(range: { from: number; to: number }): void } } };
    editor.commands.deleteRange({ from, to });
}

function press(label: 'Undo' | 'Redo'): void {
    (container.querySelector(`button[aria-label="${label}"]`) as HTMLElement).click();
}

beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
    outputs = {};
    events = [];
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
});

describe('bound content over config.charLimit (#365)', () => {
    const limit = { charLimit: 10 };

    it('replaces a note that is within the limit', () => {
        show(SHORT, limit);
        show(LONG, limit);
        expect(shown()).toBe('this one is much longer');
        expect(markedChanged()).toBe(false);
    });

    it('comes back on Discard after the operator shortened it', () => {
        show(LONG, limit);
        clearNote();
        expect(shown()).toBe('');
        (container.querySelector('.mustry-commit-discard') as HTMLElement).click();
        expect(shown()).toBe('this one is much longer');
    });

    it('the limit still stops typing, before and after such a note', () => {
        show(SHORT, limit);
        typeAtEnd(' and too long');
        expect(shown()).toBe('short');
        show(LONG, limit);
        typeAtEnd('!');
        expect(shown()).toBe('this one is much longer');
    });
});

describe('undo in a bound note over config.charLimit (#372)', () => {
    const limit = { charLimit: 10 };

    it('restores what the operator deleted, and redo deletes it again', () => {
        show(LONG, limit);
        deleteRange(1, 6);
        expect(shown()).toBe('one is much longer');
        press('Undo');
        expect(shown()).toBe('this one is much longer');
        press('Redo');
        expect(shown()).toBe('one is much longer');
    });

    it('restores the note after it was cleared and typed over', () => {
        show(SHORT, limit);
        show(LONG, limit);
        clearNote();
        typeAtEnd('new');
        expect(shown()).toBe('new');
        press('Undo');
        expect(shown()).toBe('this one is much longer');
    });

    it('typing and pasting stay refused after the undo', () => {
        show(LONG, limit);
        deleteRange(1, 6);
        press('Undo');
        typeAtEnd('!');
        expect(shown()).toBe('this one is much longer');
        pasteAtEnd('!');
        expect(shown()).toBe('this one is much longer');
        // A paste that fits does go in, so the one above was refused.
        clearNote();
        pasteAtEnd('fits');
        expect(shown()).toBe('fits');
    });

    it('does not push the next note over the limit with text from the previous one', () => {
        show('<p>a long first paragraph</p><p>rest</p>', limit);
        deleteRange(0, 24);
        expect(shown()).toBe('rest');
        (container.querySelector('.mustry-commit-save') as HTMLElement).click();
        show(SHORT, limit);
        press('Undo');
        expect(shown()).toBe('short');
    });
});

describe('undo after another note is bound', () => {
    const undoButton = (): HTMLButtonElement => container.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;

    it('does not bring text of the saved note into the next one', () => {
        show('<p>first paragraph</p><p>rest</p>');
        deleteRange(0, 17);
        expect(shown()).toBe('rest');
        (container.querySelector('.mustry-commit-save') as HTMLElement).click();
        show(SHORT);
        expect(undoButton().disabled).toBe(true);
        press('Undo');
        expect(shown()).toBe('short');
        expect(markedChanged()).toBe(false);
    });

    it('still undoes what was typed since, and stops at the bound note', () => {
        show(LONG);
        typeAtEnd(' (seen)');
        (container.querySelector('.mustry-commit-save') as HTMLElement).click();
        show(SHORT);
        typeAtEnd('!');
        expect(shown()).toBe('short!');
        press('Undo');
        expect(shown()).toBe('short');
        expect(undoButton().disabled).toBe(true);
    });

    it('starts over on Discard too', () => {
        show(SHORT);
        typeAtEnd('!');
        (container.querySelector('.mustry-commit-discard') as HTMLElement).click();
        expect(shown()).toBe('short');
        expect(undoButton().disabled).toBe(true);
    });

    it('keeps the history when the binding returns the saved note', () => {
        show(SHORT);
        typeAtEnd('!');
        (container.querySelector('.mustry-commit-save') as HTMLElement).click();
        show('<p>short!</p>');
        press('Undo');
        expect(shown()).toBe('short');
    });
});

describe('switching config.enabled (#366)', () => {
    it('leaves an untouched note unchanged, and the next note is followed', () => {
        show(SHORT, { enabled: true });
        show(SHORT, { enabled: false });
        show(SHORT, { enabled: true });
        expect(markedChanged()).toBe(false);
        expect(outputs['output.isDirty']).not.toBe(true);
        show(LONG, { enabled: true });
        expect(shown()).toBe('this one is much longer');
    });

    it('keeps an unsaved draft and its changed mark', () => {
        show(SHORT, { enabled: true });
        typeAtEnd(' note');
        show(SHORT, { enabled: false });
        show(SHORT, { enabled: true });
        expect(shown()).toBe('short note');
        expect(markedChanged()).toBe(true);
    });

    it('fires no onTaskToggle in display mode', () => {
        show(SHORT, { mode: 'display', enabled: true });
        show(SHORT, { mode: 'display', enabled: false });
        expect(events).toEqual([]);
    });
});
