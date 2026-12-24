# Code / JSON Editor

A CodeMirror-6-based code editor (and read-only viewer) for structured text: JSON config blobs, SQL, Python snippets, XML. Component id `mustrysolutions.perspective.input.codeeditor`.

## Features

- **Languages** (`config.language`): `json` / `python` / `sql` / `xml` / `text`, with syntax highlighting driven by CSS variables so every Perspective theme restyles it.
- **Live JSON validation**: parse errors mark the gutter, an "Invalid JSON" badge appears while the draft is broken, and `output.isValid` / `output.errorMessage` describe the bound document. **Gate your commit button on `output.isValid`** and config-driven apps stop accepting broken configs.
- **Controlled write-back**: the same model as every editor in this module: `data.code` is the bound truth, edits are a local draft (dirty badge) until **Save fires `onSave`** `{code, isValid, errorMessage}`; the round-trip clears dirty, Discard reverts, external changes while dirty keep the draft.
- **Editor comforts**: line numbers + **code folding**, bracket matching, auto-indent, search (Ctrl+F), selection-match highlighting, undo/redo buttons (the history starts over when a different document is bound), **Format JSON** (pretty-print at `config.tabSize`).
- **`mode: 'display'`**: a read-only structured-data viewer with folding and search; `config.lineWrapping`, `config.placeholder`, `output.lineCount`; labels in the same 7 languages.

## Theming

Override the `--code-*` variables via a style class / project stylesheet: chrome (`--code-accent`, `--code-text`, `--code-muted`, `--code-border`, `--code-bg`, `--code-toolbar-bg`, `--code-gutter-bg`, `--code-active-line`, `--code-error`) and the syntax palette (`--code-property`, `--code-string`, `--code-number`, `--code-keyword`, `--code-comment`, `--code-function`, `--code-type`).
