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
- `config.charLimit` (0 = unlimited) enforced while typing; `config.placeholder`; localization (same 7 languages + `config.labels` overrides); print stylesheet (toolbar and chrome drop out).
- **Outputs**: `output.isDirty`, `output.plainText` (for DB search/indexing), `output.wordCount`, `output.charCount` (same measure as `charLimit`: user-perceived characters, block line breaks not counted), updated on save/rebind, not per keystroke.

## How editing works

Same philosophy as every component in this module: **controlled, read-from-data**. The editor never mutates `data.content`; `onSave`/`onTaskToggle` fire and your handler writes back. The demo at `/rte` in the verify project ships both handlers (three lines each) and a display instance bound to the same value.

## Theming

Override the `--rte-*` variables via a style class / project stylesheet: `--rte-accent`, `--rte-accent-text`, `--rte-text`, `--rte-muted`, `--rte-border`, `--rte-bg`, `--rte-toolbar-bg`.
