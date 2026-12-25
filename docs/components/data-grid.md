# Data Grid

An editable virtualized data grid. Component id `mustrysolutions.perspective.input.datagrid`.

## Features

- **Virtualized rendering**: fixed `config.rowHeight` makes row windowing exact; the client-side model is intended for up to ~50k rows (see `/grid-stress` in the verify project). Sticky header, one scroll container, **frozen (pinned) columns**.
- **Columns** (`config.columns`, rendered in array order with pinned columns first): each reads `field` from every row: `header`, `type` (`text`/`number`/`boolean`/`date`/`datetime`), `align`, `width`, `pin`, typed `format`, dropdown `options`, per-column `editable`, declarative validation (`required`/`min`/`max`/`pattern`) and **conditional styling** (`cellStyles` rules matched on the value).
- **Column gestures, two-way**: drag a header to reorder, drag its edge handle to resize (or Tab to the handle and use ←/→, Shift for bigger steps, Home for the minimum), hide/show via the toolbar column chooser; the user's adjustments persist in `state.columnLayout`.
- **Read interactions, two-way**: `state.sort` (header click cycles asc → desc → off), `state.quickFilter` (case-insensitive contains across configured columns; instant local echo while the prop write round-trips), `state.selection` (`config.rowSelect`: `none` / `single` / `multi`, with Ctrl/Cmd-toggle and Shift-range over the *visible* view). CSV export of the current view (filtered + sorted, visible columns in display order, pinned first).
- **Controlled editing** (`config.editable` + per-column `editable`): double-click/Enter/F2/typing opens a **typed editor** (text, decimal, date, datetime-local, dropdown-in-cell; booleans render as live checkboxes). Validation runs before commit; Escape reverts. Number cells are read with `config.locale`'s separators (`1,234.5` in `en`, `1.234,5` in `de`); input whose grouping is malformed or ambiguous (`4,5` in `en`, `1.234` in `fr`) is rejected rather than guessed, and the error shows an example in the expected format (`Must be a number, like 1,234.5`). The grid **never mutates `data.rows`**: a commit fires `onCellEdit` (old/new value + the full row with every not-yet-rebound edit of that row applied) and overlays the value as *pending* until your write-back rebinds the rows.
- **Batch mode** (`config.editMode: 'batch'`): edits accumulate as dirty cells (italic + dot + "{n} unsaved" badge, `output.dirtyCount`); **Save fires one `onBatchSave`** with every dirty cell and each changed row, Discard reverts them all.
- **Excel range paste**: paste a TSV range from a spreadsheet onto the focused cell; each landing cell validates individually.
- **Aggregate footers**: per-column `aggregate` summarised over the current view.
- **Keyboard model**: arrows move the focused cell, Enter/Tab commit + move, Escape reverts. Space or Enter ticks a checkbox cell; checkboxes are not tab stops of their own.
- **Add / delete rows**: toolbar buttons (`config.allowAdd` / `config.allowDelete`) fire `onRowAdd` / `onRowsDelete`; you create/delete and rebind.
- Empty-state badge (`config.emptyMessage`), loading bar (`config.loading`), localization (same 7 languages via `config.locale` + `config.labels` overrides).

## How editing works

Same philosophy as the calendar/timeline: **controlled, read-from-data**. Committed edits overlay the display (`pending`) until a `data.rows` update shows that cell with the new value (your write-back landed) or with any other new value (you stored something else, so the bound data wins). An edit whose row leaves `data.rows` is dropped, so it can't attach to a later row that reuses the id; in batch mode, an unsaved edit doesn't come back if its row briefly disappears (for example from a polling query) before Save. Your `onCellEdit`/`onBatchSave` script persists and rebinds; the demo at `/grid` in the verify project ships a complete write-back script for both modes.

Edits, selection and deletes address rows by `config.idField`, so every row needs its own value there. A row without one, or sharing one with another row, stays visible but read-only: it can't be selected, edited or deleted, and when the grid can select, edit or delete it logs a console warning naming the problem (usually an `idField` whose case doesn't match the query's column).

## Theming

Override the `--dg-*` variables via a style class / project stylesheet: `--dg-accent`, `--dg-text`, `--dg-muted`, `--dg-border`, `--dg-line`, `--dg-bg`, `--dg-head-bg`, `--dg-row-odd`.

> Manual test checklist: [`docs/grid-manual-test.md`](../grid-manual-test.md).
