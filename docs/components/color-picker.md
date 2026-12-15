# Color Picker

A colour input for the runtime: the piece Perspective has only at design time (the property-editor colour selector). Component id `mustrysolutions.perspective.input.colorpicker`.

## Features

- **HSV selection**: a saturation/value area plus hue and (optional) alpha bars, dragged continuously; the working colour keeps its hue while passing through greys and black.
- **Formats** (`config.format`): `hex` / `rgb` / `hsl`, switchable at runtime from a segmented toggle. Parses any `#hex` (3/4/6/8-digit), `rgb()/rgba()` or `hsl()/hsla()` string typed into the field; `config.showAlpha` adds the alpha channel (`#RRGGBBAA` / `rgba()`). Written values parse back to the exact colour: `hsl()` carries one decimal (`hsl(161.9, 82.2%, 39.6%)`) and alpha three (`0.502`).
- **Three presentations**: `config.mode: inline` gives the full panel in place; `config.mode: popover` with `config.showInput: true` is a swatch + hex/rgb/hsl field that opens the panel; `config.mode: popover` with `config.showInput: false` is a compact icon button. Popover triggers carry an eyedropper glyph (contrast-aware over the current colour) so they clearly read as a control; the panel is portalled, flips on overflow, and closes on outside-click / Escape. `config.popoverScrim` (off by default) dims the page behind an open popover so it stands out over busy content.
- **Swatches & recent**: a **bound** palette (`data.swatches`) of quick picks plus a per-session recent-colours row; `config.showSwatches` / `config.showRecent`.
- **Eyedropper** (`config.showEyedropper`): sample any on-screen pixel where the browser supports the [EyeDropper API](https://developer.mozilla.org/en-US/docs/Web/API/EyeDropper) (Chromium); hidden otherwise.
- **Controlled write-back**: `value.color` is the bound truth; a pick fires **`onChange`** `{value, hex, rgb, hsl, alpha}` and the author's script persists it (same model as the editors). Read-only `output.*` mirror the bound colour: `output.hex`, `output.rgb`, `output.hsl`, `output.alpha`, `output.isValid`. Labels in the same 7 languages.

## Theming

Override the `--cp-*` variables via a style class / project stylesheet: `--cp-accent`, `--cp-text`, `--cp-muted`, `--cp-border`, `--cp-bg`, `--cp-field-bg`, `--cp-error`, and the alpha-checkerboard tiles `--cp-check-a` / `--cp-check-b`.
