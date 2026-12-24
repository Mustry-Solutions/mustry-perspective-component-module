/**
 * @jest-environment jsdom
 */
// Bound documents arriving in the real CodeEditor, with real React and
// CodeMirror (jsdom). perspective-client is a virtual mock: it ships only a
// hashed browser bundle.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { EditorView } from '@codemirror/view';
import { ComponentProps, PropertyTree } from '@inductiveautomation/perspective-client';
import { CodeEditor } from '../code/CodeEditor';
import { CodeProps, mapCodeProps } from '../code/codeProps';
import { propertyTreeReader } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component
}), { virtual: true });

let container: HTMLDivElement;

/** The binding delivers this document. */
function show(code: string): void {
    const props = {
        props: mapCodeProps(propertyTreeReader({ data: { code }, config: { language: 'text' } }) as unknown as PropertyTree),
        eventsEnabled: true,
        store: { props: { write: () => undefined } },
        componentEvents: { fireComponentEvent: () => undefined },
        emit: () => ({})
    } as unknown as ComponentProps<CodeProps>;
    ReactDOM.render(React.createElement(CodeEditor, props), container);
}

const view = (): EditorView => EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!;
const shown = (): string => view().state.doc.toString();
const button = (label: string): HTMLButtonElement => container.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
const save = (): void => (container.querySelector('.mustry-commit-save') as HTMLElement).click();

beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
});

describe('undo after another document is bound', () => {
    it('does not bring text of the saved document into the next one', () => {
        show('first line\nrest');
        view().dispatch({ changes: { from: 0, to: 11 } });
        expect(shown()).toBe('rest');
        save();
        show('short');
        expect(button('Undo').disabled).toBe(true);
        button('Undo').click();
        expect(shown()).toBe('short');
    });

    it('still undoes what was typed since, and stops at the bound document', () => {
        show('first');
        view().dispatch({ changes: { from: 0, insert: 'x' } });
        save();
        show('second');
        view().dispatch({ changes: { from: 6, insert: '!' } });
        expect(shown()).toBe('second!');
        button('Undo').click();
        expect(shown()).toBe('second');
        expect(button('Undo').disabled).toBe(true);
    });
});
