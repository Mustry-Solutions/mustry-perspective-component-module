# On-Screen Keyboard

A touch keyboard for the runtime: the piece Perspective leaves to the OS keyboard (Windows TabTip, Linux Squeekboard), which fails in Perspective Browser/mobile and causes the "double-keyboard" problem. Component id `mustrysolutions.perspective.input.keyboard`.

## Features

- **No OS keyboard**: the value display is a **`<div>`, not an `<input>`**, so tapping it never summons the operating system's on-screen keyboard. This is the core edge over the [Exchange keypad views](https://inductiveautomation.com/exchange/2380/overview), whose documented workaround is "don't use real input fields."
- **Numeric keypad** (`config.layout: numpad`): edits `value.value` (number): `config.min`/`max` with `enforceRange` clamping + an out-of-range badge, `config.decimals`, `config.units` suffix, `allowNegative`. Setpoint-style entry (the first key starts fresh).
- **QWERTY keyboard** (`config.layout: text` / `email` / `url`): edits `value.text` (string): one-shot shift, a `?123` symbols/numbers layer, `config.maxLength`; email/url add `@`, `.com`, `/` convenience keys.
- **Inline or popover** (`config.mode`): the keyboard in place, or a field trigger (with a keyboard glyph + `config.placeholder`, which follows `config.locale` when unset) that opens it in a portalled panel; Enter commits **and** closes, outside-click / Escape discards.
- **Controlled write-back**: Enter fires **`onCommit`** `{value, text, isValid}` (`value` is a number for numpad, a string for text; with `enforceRange`, `isValid` says whether the typed number was in range before clamping) and writes `value.value` / `value.text`; live `onChange` `{draft, value}` on every key (`config.liveUpdate` also writes live; with `enforceRange` the numpad only writes in-range numbers while typing and Enter clamps). Read-only `output.*`: `value`, `text`, `isValid`, `length`, `draft`; with `enforceRange`, `output.value` and `output.text` are clamped while `output.isValid` checks the bound `value.value` before clamping (a draft being typed doesn't change it), so it flags an out-of-range tag value. 7-language labels. All editing rules are pure + node-tested.

## Theming

Override the `--kbd-*` variables via a style class / project stylesheet: `--kbd-accent` / `--kbd-accent-text`, `--kbd-text`, `--kbd-muted`, `--kbd-border`, `--kbd-bg`, `--kbd-key-bg`, `--kbd-key-active`, `--kbd-error`.
