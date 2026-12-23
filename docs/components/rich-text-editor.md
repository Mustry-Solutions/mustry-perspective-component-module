# Rich Text Editor

True WYSIWYG editing (and safe read-only display) of rich text: operator instructions, SOPs, shift notes, work orders. Component id `mustrysolutions.perspective.input.richtexteditor`. Built on TipTap core (vanilla, no React binding).

## Features

- **Two modes, one component**: `config.mode: 'edit'` is the full editor (toolbar, dirty badge, Save); `'display'` renders the same document read-only with clickable links: the safe way to *show* rich content anywhere (native Markdown can't render arbitrary HTML safely).
- **Controlled write-back**: `data.content` (HTML) is the bound truth. Edits stay a local draft (dirty badge, grid batch semantics) until **Save fires `onSave`** `{content, plainText, wordCount}`; your script persists and rebinds, and the round-trip clears the dirty state. Discard returns to the bound value; external changes while dirty keep the draft.
- **Sanitization is the schema**: only allowlisted node/mark types can exist in the document: unknown markup (scripts, event handlers) is dropped on parse, link hrefs pass a protocol allowlist (`http/https/mailto/tel`; `javascript:`/`data:` rejected), image sources additionally allow `data:image/*` up to `config.maxImageKb`. These rules hold on every path: bound `data.content`, pasted HTML or files, and the toolbar. An image that fails them is dropped when the document is loaded, without marking it dirty; the next Save stores the document without it.
- **Formatting allowlist** (`config.features`): bold/italic/underline/strike, H1 to H3, bullet/numbered lists, links, **tables** (insert 3×3 with header; contextual add-row/add-column/delete while inside one), **images** (by URL, or embedded as data URIs capped by `config.maxImageKb`), **checklists**. A disabled feature disappears from the toolbar *and* the schema.
- **Interactive checklists in display mode**: operators check off steps of the displayed procedure; each toggle fires **`onTaskToggle`** (same payload as `onSave`) so one write-back script keeps the state.
- **Undo/redo**: toolbar buttons (touch-friendly) plus Ctrl+Z/Ctrl+Y; bound-content arrivals are history-exempt, so undo can never blank the document.
- **Image library picker**: bind `data.imageLibrary` (`[{label, src}]`) to offer a dropdown of known images; gateway Image Management paths (`/system/images/...`) work directly and stay session-authenticated.
- **Font allowlist** (`config.fonts`, default off): list the families operators may apply (e.g. a monospace for part numbers); display mode always renders saved fonts.
- **Engineering symbols menu** (`config.features.symbols`, on by default): the Ω toolbar button opens the symbol groups (Degree, Temperature, Fractions, Math, Greek lower and upper case, Resistance, Capacitance, Voltage, Current, Power, Pressure, Length, Flow); a click or tap on a group opens its symbols beside it (hovering does not, so the pointer can cross other groups on its way), and a pick inserts the symbol as plain text at the cursor. Works by touch, mouse and keyboard (see below). `config.symbols` changes the groups.
- `config.charLimit` (0 = unlimited) enforced while typing; `config.placeholder`; localization (same 7 languages + `config.labels` overrides); print stylesheet (toolbar and chrome drop out).
- **Outputs**: `output.isDirty`, `output.plainText` (for DB search/indexing), `output.wordCount`, `output.charCount` (same measure as `charLimit`: user-perceived characters, block line breaks not counted), updated on save/rebind, not per keystroke.

## How editing works

Same philosophy as every component in this module: **controlled, read-from-data**. The editor never mutates `data.content`; `onSave`/`onTaskToggle` fire and your handler writes back. The demo at `/rte` in the verify project ships both handlers (three lines each) and a display instance bound to the same value.

## Symbols menu

`config.symbols` has two keys:

- `mode`: `'extend'` (default) keeps the built-in groups and merges `groups` into them. `'replace'` shows only `groups`.
- `groups`: `[{id, name, symbols}]`, in menu order. An entry whose `id` is already in the menu (a built-in group with `extend`, or an earlier entry) updates that group where it stands: it takes the entry's `name` and `symbols` when given and keeps its own otherwise. An empty `symbols` list hides the group. Any other entry is added at the end.

Built-in ids: `degree`, `temperature`, `fraction`, `math`, `greekLower`, `greekUpper`, `resistance`, `capacitance`, `voltage`, `current`, `power`, `pressure`, `length`, `flow`. Their names follow `config.locale`. So `{"id": "degree", "name": "Angle"}` renames a group, and with `replace`, `{"id": "pressure"}` picks a built-in group as it is. A custom group without a `name` is named by its `id`, or else by its first symbols.

```json
"symbols": {
  "mode": "extend",
  "groups": [
    { "id": "pressure", "symbols": ["bar", "barg", "mbar"] },
    { "id": "greekUpper", "symbols": [] },
    { "id": "site", "name": "Line 3", "symbols": ["P-101", "P-102", "✓"] }
  ]
}
```

Keyboard: with the Ω button focused, Enter or Space opens the menu on the first group. Up and Down move through the groups, Right or Enter opens one, the arrow keys move through its symbols, Enter picks, Left (on the first column) or Escape goes back to the groups. Escape from the groups, or Tab anywhere in the menu, closes it. A pick or a close returns focus to the editor at the cursor. Opened by mouse or touch, focus stays in the editor, so the on-screen keyboard of a tablet stays up.

## Theming

Override the `--rte-*` variables via a style class / project stylesheet: `--rte-accent`, `--rte-accent-text`, `--rte-text`, `--rte-muted`, `--rte-border`, `--rte-bg`, `--rte-toolbar-bg`. The symbols menu opens outside the editor's element (so nothing in the view can cover it) and takes these values from the editor when it opens.
