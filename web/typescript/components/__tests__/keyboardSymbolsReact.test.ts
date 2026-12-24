/**
 * @jest-environment jsdom
 */
// The symbols layer in the real OnScreenKeyboard (jsdom): what a tap writes and
// fires. perspective-client is a virtual mock: it ships only a hashed browser
// bundle.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { ComponentProps } from '@inductiveautomation/perspective-client';
import { OnScreenKeyboard } from '../keyboard/OnScreenKeyboard';
import { KeyboardProps, mapKeyboardProps } from '../keyboard/keyboardProps';
import { propertyTreeReader } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component
}), { virtual: true });

let container: HTMLDivElement;
let written: Record<string, unknown>;
let events: Array<{ name: string; payload: unknown }>;

function show(config: Record<string, unknown> = {}, text = ''): void {
    const props = {
        props: mapKeyboardProps(propertyTreeReader({ config: { layout: 'text', ...config }, value: { text } })),
        eventsEnabled: true,
        store: { props: { write: (key: string, value: unknown) => { written[key] = value; } } },
        componentEvents: { fireComponentEvent: (name: string, payload: unknown) => { events.push({ name, payload }); } },
        emit: () => ({})
    } as unknown as ComponentProps<KeyboardProps>;
    ReactDOM.render(React.createElement(OnScreenKeyboard, props), container);
}

const key = (name: string): HTMLButtonElement | undefined =>
    Array.from(container.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent) === name);
const tap = (...names: string[]): void => names.forEach((n) => key(n)!.click());
const display = (): string => container.querySelector('.mustry-kbd-value')!.textContent!;
const group = (): string | null => {
    const active = container.querySelector('[aria-pressed="true"]');
    return active && active.textContent;
};

beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
    written = {};
    events = [];
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
});

it('a unit is typed whole, with the events and commit of any other key', () => {
    show({}, '47 ');
    tap('Symbols', 'Resistance', 'kΩ');
    expect(display()).toBe('47 kΩ');
    expect(written['output.draft']).toBe('47 kΩ');
    expect(events).toEqual([{ name: 'onChange', payload: { draft: '47 kΩ', value: '47 kΩ' } }]);
    tap('Enter');
    expect(written['value.text']).toBe('47 kΩ');
    expect(events[1]).toEqual({ name: 'onCommit', payload: { value: '47 kΩ', text: '47 kΩ', isValid: true } });
});

it('ABC returns to the letters, and the layer reopens on the group last used', () => {
    show();
    tap('Symbols', 'Pressure', 'ABC');
    expect(group()).toBeNull();
    expect(key('q')).toBeDefined();
    tap('Symbols');
    expect(group()).toBe('Pressure');
});

it('the arrows step through the groups and wrap around', () => {
    show({ symbols: { mode: 'replace', groups: [{ id: 'degree' }, { id: 'flow' }] } });
    tap('Symbols');
    expect(group()).toBe('Degree');
    tap('Previous group');
    expect(group()).toBe('Flow');
    tap('Next group');
    expect(group()).toBe('Degree');
});

it('opening the layer drops a pending shift, as ?123 does', () => {
    show();
    tap('⇧', 'Symbols', '°', 'ABC', 'q');
    expect(display()).toBe('°q');
});

it('a unit that would pass maxLength is refused whole', () => {
    show({ maxLength: 4 }, '470');
    tap('Symbols', 'Resistance', 'kΩ');
    expect(display()).toBe('470');
    tap('Ω');
    expect(display()).toBe('470Ω');
});

it('disabled: every key of the layer is off', () => {
    show();
    tap('Symbols');
    show({ enabled: false });
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(10);
    expect(buttons.every((b) => b.disabled)).toBe(true);
});

it('changing the layout or emptying the groups leaves the layer', () => {
    show();
    tap('Symbols');
    show({ layout: 'email' });
    expect(key('q')).toBeDefined();
    expect(key('Symbols')).toBeUndefined();
    show({ symbols: { mode: 'replace', groups: [] } });
    expect(key('q')).toBeDefined();
    expect(key('Symbols')).toBeUndefined();
});
