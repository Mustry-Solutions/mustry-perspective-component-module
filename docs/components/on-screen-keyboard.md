# On-Screen Keyboard

A touch keyboard for the runtime: the piece Perspective leaves to the OS keyboard (Windows TabTip, Linux Squeekboard), which fails in Perspective Browser/mobile and causes the "double-keyboard" problem. Component id `mustrysolutions.perspective.input.keyboard`.

## Features

- **No OS keyboard**: the value display is a **`<div>`, not an `<input>`**, so tapping it never summons the operating system's on-screen keyboard. This is the core edge over the [Exchange keypad views](https://inductiveautomation.com/exchange/2380/overview), whose documented workaround is "don't use real input fields."
- **Numeric keypad** (`config.layout: numpad`): edits `value.value` (number): `config.min`/`max` with `enforceRange` clamping + an out-of-range badge, `config.decimals`, `config.units` suffix, `allowNegative`. Setpoint-style entry (the first key starts fresh).
- **QWERTY keyboard** (`config.layout: text` / `email` / `url`): edits `value.text` (string): one-shot shift, a `?123` symbols/numbers layer, `config.maxLength`; email/url add `@`, `.com`, `/` convenience keys.
- **Symbols layer** (`text` layout only): the **Ω** key opens units and symbols that are hard to type (°C, kΩ, µF, ±, ½, Greek letters), grouped by quantity; **ABC** returns to the letters, **?123** goes to the digits. See below; `config.symbols` changes the groups.
- **Inline or popover** (`config.mode`): the keyboard in place, or a field trigger (with a keyboard glyph + `config.placeholder`, which follows `config.locale` when unset) that opens it in a portalled panel; Enter commits **and** closes, outside-click / Escape discards.
- **Controlled write-back**: Enter fires **`onCommit`** `{value, text, isValid}` (`value` is a number for numpad, a string for text; with `enforceRange`, `isValid` says whether the typed number was in range before clamping) and writes `value.value` / `value.text`; live `onChange` `{draft, value}` on every key (`config.liveUpdate` also writes live; with `enforceRange` the numpad only writes in-range numbers while typing and Enter clamps). Read-only `output.*`: `value`, `text`, `isValid`, `length`, `draft`; with `enforceRange`, `output.value` and `output.text` are clamped while `output.isValid` checks the bound `value.value` before clamping (a draft being typed doesn't change it), so it flags an out-of-range tag value. 7-language labels. All editing rules are pure + node-tested.

## Symbols layer

Pick a group by tapping its name (the names scroll sideways) or step through the groups with the arrows. The layer reopens on the group last used. A group with too many symbols for keys the size of the letter keys is split over numbered pages (`Greek (lower case) 1/2`).

A symbol key behaves like any other key: it adds to the end of the text, fires `onChange` and follows `config.liveUpdate`. An entry such as `kΩ` is inserted whole, or not at all when it would pass `config.maxLength`. Backspace removes one character at a time, so `kΩ` takes two presses (as `.com` takes four).

`config.symbols` (`{mode, groups}`) extends or replaces the groups, with the same shape, built-in ids and rules as the [Rich Text Editor's](rich-text-editor.md#symbols-menu), so one value can be bound to both. `mode: 'replace'` without groups removes the Ω key. Group names follow `config.locale`; `config.labels.symbols`, `previousGroup` and `nextGroup` name the Ω key and the arrows for screen readers. An entry too long for its key is cut off on the key, not in the text.

## Theming

Override the `--kbd-*` variables via a style class / project stylesheet: `--kbd-accent` / `--kbd-accent-text`, `--kbd-text`, `--kbd-muted`, `--kbd-border`, `--kbd-bg`, `--kbd-key-bg`, `--kbd-key-active`, `--kbd-error`.
