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
