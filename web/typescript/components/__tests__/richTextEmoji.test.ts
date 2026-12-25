/**
 * @jest-environment jsdom
 */
// Emoji by :shortcode: (#288), typed into the real RichTextEditor with real
// React and TipTap (jsdom). Each character and key goes through the handlers
// a browser's input reaches, so the input rule, the `:` popup, the mention
// popup, autolink, undo and charLimit all take part. perspective-client is a
// virtual mock: it ships only a hashed browser bundle.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import type { Editor } from '@tiptap/core';
import { ComponentProps, PropertyTree } from '@inductiveautomation/perspective-client';
import { RichTextEditor } from '../richtext/RichTextEditor';
import { RichTextProps, mapRteProps } from '../richtext/richTextProps';
import { DEFAULT_EMOJI, resolveEmoji } from '../richtext/emojiLogic';
import { countChars } from '../richtext/richTextLogic';
import { propertyTreeReader } from './_stubReader';

jest.mock('@inductiveautomation/perspective-client', () => ({
    Component: (require('react') as typeof React).Component
}), { virtual: true });

let container: HTMLDivElement;
let outputs: Record<string, unknown>;
let saved: Array<{ content: string; plainText: string }>;

function show(content: string, config: Record<string, unknown> = {}, data: Record<string, unknown> = {}): void {
    const props = {
        props: mapRteProps(propertyTreeReader({ data: { content, ...data }, config }) as unknown as PropertyTree),
        eventsEnabled: true,
        store: { props: { write: (key: string, value: unknown) => { outputs[key] = value; } } },
        componentEvents: { fireComponentEvent: (_name: string, payload: unknown) => { saved.push(payload as typeof saved[0]); } },
        emit: () => ({})
    } as unknown as ComponentProps<RichTextProps>;
    ReactDOM.render(React.createElement(RichTextEditor, props), container);
}

const editor = (): Editor => (container.querySelector('.ProseMirror') as unknown as { editor: Editor }).editor;
const shown = (): string => editor().getText({ blockSeparator: '\n' });
const press = (label: string): void => (container.querySelector(`button[aria-label="${label}"]`) as HTMLElement).click();

/** An empty (or given) note with the cursor at its end and the focus in it. */
function start(content = '', config: Record<string, unknown> = {}, data: Record<string, unknown> = {}): void {
    show(content, config, data);
    const dom = editor().view.dom;
    dom.tabIndex = 0;   // jsdom does not focus a contenteditable by itself
    dom.focus();
    editor().commands.setTextSelection(editor().state.doc.content.size - 1);
}

/** Type as a browser does: ask the handlers, else insert the character. */
function type(text: string): void {
    const { view } = editor();
    for (const ch of Array.from(text)) {
        const { from, to } = view.state.selection;
        const insert = () => view.state.tr.insertText(ch, from, to);
        if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, insert))) {
            view.dispatch(insert());
        }
    }
}

function key(name: string): boolean {
    const { view } = editor();
    const event = new KeyboardEvent('keydown', { key: name });
    return !!view.someProp('handleKeyDown', (f) => f(view, event));
}

/** The paste event a browser fires (jsdom has no ClipboardEvent). */
function paste(text: string): void {
    const clipboardData = { items: [], files: [], getData: (t: string) => (t === 'text/plain' ? text : '') };
    editor().view.dom.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }));
}

/** The popup's rows once its suggestions are in. */
async function options(): Promise<string[]> {
    await new Promise((r) => { setTimeout(r, 0); });
    return Array.from(document.querySelectorAll('.mustry-rte-mention-pop [role="option"]')).map((el) => el.textContent!);
}
const popups = (): number => document.querySelectorAll('.mustry-rte-mention-pop').length;

// jsdom has no layout; an undo scrolls to the cursor, which asks for it.
beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => document.body.getBoundingClientRect();
});

beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
    outputs = {};
    saved = [];
});

afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
});

describe('typing a complete shortcode', () => {
    it('inserts the emoji where it was typed', () => {
        start();
        type('Leak :warning: at pump 3 :white_check_mark:');
        expect(shown()).toBe('Leak ⚠️ at pump 3 ✅');
    });

    it('ignores case, and takes one-character shortcodes', () => {
        start();
        type(':Warning: :x:');
        expect(shown()).toBe('⚠️ ❌');
    });

    it('works after an opening bracket, another emoji and a line break', () => {
        start();
        type('(:fire:) :warning::fire:');
        expect(shown()).toBe('(🔥) ⚠️🔥');
        editor().commands.setHardBreak();
        type(':fire:');
        expect(shown()).toBe('(🔥) ⚠️🔥\n🔥');
    });

    it('works in a list item', () => {
        start('<ul><li><p>a</p></li></ul>');
        editor().commands.setTextSelection(4);
        type(' :fire:');
        expect(editor().getHTML()).toBe('<ul><li><p>a 🔥</p></li></ul>');
    });

    it('keeps the formatting it is typed in', () => {
        start('<p><strong>Stop</strong></p>');
        type(' :fire: now');
        expect(editor().getHTML()).toBe('<p><strong>Stop 🔥 now</strong></p>');
    });

    it('Backspace after it does not bring the shortcode back', () => {
        start();
        type('a :fire:');
        key('Backspace');   // the browser deletes the emoji itself
        expect(shown()).not.toContain(':fire:');
    });
});

describe('text that merely contains colons stays as typed', () => {
    it.each([
        'Stopped at 12:30, back at 12:30:45',
        'Mix 1:50 or 2:1:ok:',
        'See https://example.com:8080/a:fire:b and http://x',
        'C:\\temp\\fire: or C:/fire:/x',
        'Note:ab Note:fire: Note:warning:',
        'std::fire::x ::fire:',
        'a : b :) :-) :D :/ ;:',
        ':nosuchthing: :zz9:',
        '"a":fire: a/:fire:'
    ])('%s', async (text) => {
        start();
        type(text);
        expect(shown()).toBe(text);
        expect(await options()).toEqual([]);
        expect(popups()).toBe(0);
        // No popup, so Enter still starts a paragraph.
        key('Enter');
        expect(shown()).toBe(`${text}\n`);
    });

    it('no popup opens at any character of such a text', async () => {
        start();
        for (const ch of Array.from('12:30 1:50 https://fire Note:fire C:\\fire a::fire :zz :8080 :f')) {
            type(ch);
            expect([shown(), await options()]).toEqual([shown(), []]);
        }
    });

    it('autolink still links a URL, and one typed after an emoji', () => {
        start();
        type('https://example.com/a :fire: https://example.com/b ');
        expect(Array.from(container.querySelectorAll('.ProseMirror a')).map((a) => a.textContent))
            .toEqual(['https://example.com/a', 'https://example.com/b']);
        expect(shown()).toBe('https://example.com/a 🔥 https://example.com/b ');
    });

    it('a pasted or bound shortcode stays text and opens no popup', async () => {
        start('<p>bound :fire: :wa</p>');
        expect(shown()).toBe('bound :fire: :wa');
        expect(await options()).toEqual([]);
        type(' ');
        paste(':warning: pasted :wa');
        expect(shown()).toBe('bound :fire: :wa :warning: pasted :wa');
        expect(await options()).toEqual([]);
    });

    it('a note bound while the editor has the focus opens no popup', async () => {
        start('<p>one</p>');
        show('<p>next :wa</p>');
        expect(shown()).toBe('next :wa');
        expect(await options()).toEqual([]);
    });
});

describe('older text ending in a partial shortcode opens no popup', () => {
    /** The position right after the first `text` in the note. */
    const after = (text: string): number => {
        let at = -1;
        editor().state.doc.descendants((n, pos) => {
            if (at < 0 && n.isText && n.text!.includes(text)) {
                at = pos + n.text!.indexOf(text) + text.length;
            }
        });
        return at;
    };

    it('the Bulleted list button', async () => {
        start('<p>old :wa</p>');
        press('Bulleted list');
        expect(editor().getHTML()).toBe('<ul><li><p>old :wa</p></li></ul>');
        expect(await options()).toEqual([]);
    });

    it('Tab to indent a list item', async () => {
        start('<ul><li><p>a</p></li><li><p>old :wa</p></li></ul>');
        editor().commands.setTextSelection(after(':wa'));
        expect(key('Tab')).toBe(true);
        expect(editor().getHTML()).toBe('<ul><li><p>a</p><ul><li><p>old :wa</p></li></ul></li></ul>');
        expect(await options()).toEqual([]);
    });

    it.each([
        ['paragraphs', '<p>old :wa</p><p>next</p>'],
        ['list items', '<ul><li><p>old :wa</p></li><li><p>next</p></li></ul>'],
        ['a list and a paragraph', '<ul><li><p>old :wa</p></li></ul><p>next</p>']
    ])('Backspace joining %s', async (_name, content) => {
        start(content);
        editor().commands.setTextSelection(after('next') - 4);
        for (let i = 0; i < 3 && !shown().includes(':wanext'); i++) {
            key('Backspace');
            expect(await options()).toEqual([]);
        }
        expect(shown()).toContain(':wanext');
    });

    it('moving there from a query that has the popup open', async () => {
        start('<p>old :wa and</p>');
        type(' :fir');
        expect(await options()).toEqual(['🔥fire']);
        editor().commands.setTextSelection(after(':wa'));
        expect(await options()).toEqual([]);
        expect(popups()).toBe(0);
    });

    it('typing on there does open it, and Backspace in an open query keeps it open', async () => {
        start('<p>old :wa</p>');
        type('r');
        expect(await options()).toEqual(['⚠️warning']);
        editor().commands.deleteRange({ from: 8, to: 9 });
        expect(shown()).toBe('old :wa');
        expect(await options()).toEqual(['⚠️warning']);
    });
});

describe('a deletion before the cursor', () => {
    it('that corrects a shortcode brings the popup back', async () => {
        start();
        type(':firr');
        expect(await options()).toEqual([]);
        editor().commands.deleteRange({ from: 5, to: 6 });
        expect(shown()).toBe(':fir');
        expect(await options()).toEqual(['🔥fire']);
    });

    it('that ends behind older text opens no popup', async () => {
        start('<p>old :wa and more</p>');
        editor().commands.deleteRange({ from: 8, to: 17 });
        expect(shown()).toBe('old :wa');
        expect(await options()).toEqual([]);
    });
});

describe('the : popup', () => {
    it('opens at two characters and narrows as you type', async () => {
        start();
        type('Pump :c');
        expect(await options()).toEqual([]);
        type('h');
        expect(await options()).toEqual(['✅white_check_mark']);
        editor().commands.deleteRange({ from: 7, to: 9 });
        type('ci');
        expect(await options()).toEqual(['🔴red_circle', '🟡yellow_circle', '🟢green_circle']);
        const list = document.querySelector('.mustry-rte-mention-pop')!;
        expect(list.getAttribute('aria-label')).toBe('Emoji suggestions');
        type('zz');
        await options();
        expect(popups()).toBe(0);
    });

    const selected = (): (string | null)[] => Array.from(document.querySelectorAll('.mustry-rte-mention-pop [role="option"]'))
        .map((el) => el.getAttribute('aria-selected'));

    it.each(['Valve open :no', 'Tank level :lo', 'Etat :en'])('Enter right after "%s" is a new line', async (text) => {
        start();
        type(text);
        expect(await options()).not.toEqual([]);
        expect(selected()).not.toContain('true');
        key('Enter');
        expect(shown()).toBe(`${text}\n`);
        await options();
        expect(popups()).toBe(0);
    });

    // A Perspective session applies the popup's state later than plain React
    // does, and TipTap reports a new query twice before that.
    it('no row starts selected when React batches the updates', async () => {
        start();
        type('Valve open :n');
        ReactDOM.unstable_batchedUpdates(() => type('o'));
        expect(await options()).toEqual(['⛔no_entry']);
        expect(selected()).toEqual(['false']);
        key('Enter');
        expect(shown()).toBe('Valve open :no\n');
    });

    it.each(['Enter', 'Tab'])('arrows move and %s picks', async (pick) => {
        start();
        type('Lamp :ci');
        await options();
        expect(selected()).toEqual(['false', 'false', 'false']);
        expect(key('ArrowDown')).toBe(true);
        expect(selected()).toEqual(['true', 'false', 'false']);
        key('ArrowDown');
        expect(key(pick)).toBe(true);
        expect(shown()).toBe('Lamp 🟡');
        expect(await options()).toEqual([]);
        type(' on');
        expect(shown()).toBe('Lamp 🟡 on');
    });

    it('ArrowUp starts at the last row, and typing on clears the selection', async () => {
        start();
        type('Lamp :ci');
        await options();
        key('ArrowUp');
        expect(selected()).toEqual(['false', 'false', 'true']);
        type('r');
        await options();
        expect(selected()).toEqual(['false', 'false', 'false']);
    });

    it('Tab takes the first row when none is selected, and keeps its own job without the popup', async () => {
        start();
        expect(key('Tab')).toBe(false);
        type(':ci');
        await options();
        expect(key('Tab')).toBe(true);
        expect(shown()).toBe('🔴');
        expect(key('Tab')).toBe(false);
    });

    it('Enter picks a selected row inside a list item, not a new item', async () => {
        start('<ul><li><p>a</p></li></ul>');
        editor().commands.setTextSelection(4);
        type(' :fir');
        await options();
        key('ArrowDown');
        key('Enter');
        expect(editor().getHTML()).toBe('<ul><li><p>a 🔥</p></li></ul>');
    });

    it('a click or tap picks and keeps the focus in the editor', async () => {
        start();
        type(':wre');
        await options();
        const row = document.querySelector<HTMLElement>('.mustry-rte-mention-pop [role="option"]')!;
        const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        row.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
        row.click();
        expect(shown()).toBe('🔧');
    });

    it('Escape closes it and leaves the text', async () => {
        start();
        type('a :war');
        await options();
        key('Escape');
        type('n');
        expect(await options()).toEqual([]);
        expect(shown()).toBe('a :warn');
    });

    it('disabling the editor closes it', async () => {
        start();
        type('a :war');
        expect(await options()).toHaveLength(1);
        show('', { enabled: false });
        await options();
        expect(popups()).toBe(0);
        expect(shown()).toBe('a :war');
    });

    it('works in an editor that was built disabled', async () => {
        show('', { enabled: false });
        start('');
        type(':fire: :war');
        expect(shown()).toBe('🔥 :war');
        expect(await options()).toEqual(['⚠️warning']);
    });
});

describe('next to the @mention popup', () => {
    const people = { mentionables: [{ id: 'jan', label: 'Jan' }, { id: 'fire', label: 'fire:team' }] };

    it('each trigger opens its own list, one at a time', async () => {
        start('', {}, people);
        type('@ja');
        expect(await options()).toEqual(['Janjan']);
        key('Enter');
        type(':war');
        expect(await options()).toEqual(['⚠️warning']);
        key('Tab');
        expect(shown()).toBe('@Jan ⚠️');
        expect(outputs['output.mentions']).toEqual(['jan']);
    });

    it('a colon inside an @ query stays with the mention', async () => {
        start('', {}, people);
        type('@(:fire');
        await options();
        expect(popups()).toBe(1);
        expect(document.querySelector('.mustry-rte-mention-pop')!.getAttribute('aria-label')).toBe('Mention suggestions');
    });
});

describe('undo', () => {
    it('gives back the typed shortcode, and redo the emoji', async () => {
        start();
        type('a :fire:');
        press('Undo');
        expect(shown()).toBe('a :fire:');
        expect(await options()).toEqual([]);
        press('Redo');
        expect(shown()).toBe('a 🔥');
        press('Undo');
        type(' b');
        expect(shown()).toBe('a :fire: b');
    });

    it('gives back the query after a pick, without the popup over it', async () => {
        start();
        type('a :fir');
        await options();
        key('Tab');
        expect(shown()).toBe('a 🔥');
        press('Undo');
        expect(shown()).toBe('a :fir');
        expect(await options()).toEqual([]);
    });
});

describe('config.charLimit', () => {
    it('an emoji counts as one character', () => {
        start('', { charLimit: 10 });
        type(':fire: :fire: :fire:');   // 6, then 1 + 1 + 6, then 4 + 6
        expect(shown()).toBe('🔥 🔥 🔥');
        type('12345!');
        expect(shown()).toBe('🔥 🔥 🔥12345');
    });

    it('a shortcode with no room for its last colon can still be picked', async () => {
        start('<p>12345</p>', { charLimit: 10 });
        type(' :fir');
        type('e:');
        expect(shown()).toBe('12345 :fir');
        await options();
        key('Tab');
        expect(shown()).toBe('12345 🔥');
        press('Undo');
        expect(shown()).toBe('12345 :fir');
    });
});

describe('config', () => {
    it('config.features.emoji off, and on again without losing the undo history', async () => {
        start('', { features: { emoji: false } });
        type(':fire: :war');
        expect(shown()).toBe(':fire: :war');
        expect(await options()).toEqual([]);
        show('', { features: { emoji: true } });
        type(' :fire:');
        expect(shown()).toBe(':fire: :war 🔥');
        press('Undo');
        press('Undo');
        expect(shown()).toBe('');
    });

    it('config.emoji changes what can be typed, also while the editor is open', async () => {
        start('', { emoji: { items: [{ shortcode: 'pump', emoji: '⛽' }, { shortcode: 'fire', emoji: '🧯' }] } });
        type(':pump: :fire: :zap: :pu');
        expect(shown()).toBe('⛽ 🧯 ⚡ :pu');
        expect(await options()).toEqual(['⛽pump']);
        show('', { emoji: { mode: 'replace', items: [{ shortcode: 'pump', emoji: '⛽' }] } });
        type(' :pump: :zap:');
        expect(shown()).toBe('⛽ 🧯 ⚡ :pu ⛽ :zap:');
    });

    it('an emoji entry is inserted as text, never as markup', () => {
        start('', { emoji: { items: [{ shortcode: 'bold', emoji: '<b>x</b>' }] } });
        type(':bold:');
        expect(shown()).toBe('<b>x</b>');
    });

    it.each([[null], ['x'], [5], [[]], [{ mode: null, items: null }], [{ items: 'x' }], [{ items: { 0: 'x' } }]])(
        'a config.emoji of %j, as a bad-quality binding gives, leaves the built-in set', (emoji) => {
            start('<p>note</p>', { emoji });
            type(' :fire:');
            expect(shown()).toBe('note 🔥');
        });

    it('config.locale and config.labels name the list', async () => {
        start('', { locale: 'nl' });
        type(':fir');
        await options();
        expect(document.querySelector('.mustry-rte-mention-pop')!.getAttribute('aria-label')).toBe('Emojisuggesties');
        show('', { locale: 'nl', labels: { emojiList: 'Pictogrammen' } });
        expect(document.querySelector('.mustry-rte-mention-pop')!.getAttribute('aria-label')).toBe('Pictogrammen');
    });
});

describe('resolveEmoji: config.emoji merged into the built-in table', () => {
    const codes = (mode: string, items: unknown[]): string[] => resolveEmoji({ mode, items }).map((e) => e.shortcode);

    it('nothing configured: the built-in table', () => {
        expect(resolveEmoji({ mode: 'extend', items: [] })).toEqual(DEFAULT_EMOJI);
        expect(resolveEmoji(undefined)).toEqual(DEFAULT_EMOJI);
    });

    it('extend updates in place, adds at the end, and an empty emoji removes', () => {
        const out = resolveEmoji({ mode: 'extend', items: [
            { shortcode: ':Warning:', emoji: '🔺' }, { shortcode: 'pump', emoji: '⛽' }, { shortcode: 'fire', emoji: '' }
        ] });
        expect(out[0]).toEqual({ shortcode: 'warning', emoji: '🔺' });
        expect(out[out.length - 1]).toEqual({ shortcode: 'pump', emoji: '⛽' });
        expect(out.some((e) => e.shortcode === 'fire')).toBe(false);
        expect(out).toHaveLength(DEFAULT_EMOJI.length);
    });

    it('replace keeps only the entries; a built-in shortcode alone brings its emoji back', () => {
        expect(resolveEmoji({ mode: 'replace', items: [{ shortcode: 'pump', emoji: '⛽' }, { shortcode: 'fire' }, { shortcode: 'nosuch' }] }))
            .toEqual([{ shortcode: 'pump', emoji: '⛽' }, { shortcode: 'fire', emoji: '🔥' }]);
        expect(codes('replace', [])).toEqual([]);
    });

    it('an emoji that is not a string counts as left out', () => {
        expect(resolveEmoji({ mode: 'replace', items: [{ shortcode: 'pump', emoji: { a: 1 } }, { shortcode: 'five', emoji: 5 }, { shortcode: 'fire', emoji: {} }] }))
            .toEqual([{ shortcode: 'fire', emoji: '🔥' }]);
    });

    it('drops an entry that could never be typed, or is not an entry', () => {
        expect(codes('replace', [null, 'x', { emoji: '⛽' }, { shortcode: 'a b', emoji: '⛽' }, { shortcode: 'a:b', emoji: '⛽' },
            { shortcode: 'étoile', emoji: '⭐' }])).toEqual(['étoile']);
    });
});

describe('output.charCount counts an emoji as 1 (#163)', () => {
    it.each(DEFAULT_EMOJI.map((e) => [e.shortcode, e.emoji]))('built in: %s %s', (_code, emoji) => {
        expect(countChars(emoji)).toBe(1);
    });

    it.each([['variation selector', '⚠️'], ['skin tone', '👷🏽'], ['ZWJ sequence', '👨‍🔧'], ['flag', '🇧🇪'], ['keycap', '1️⃣']])(
        'typed and saved: %s', (_name, emoji) => {
            start('', { emoji: { items: [{ shortcode: 'mine', emoji }] } });
            type('ab :mine:');
            (container.querySelector('.mustry-commit-save') as HTMLElement).click();
            expect(saved).toMatchObject([{ content: `<p>ab ${emoji}</p>`, plainText: `ab ${emoji}` }]);
            expect(outputs['output.charCount']).toBe(4);
            expect(outputs['output.plainText']).toBe(`ab ${emoji}`);
        });
});
