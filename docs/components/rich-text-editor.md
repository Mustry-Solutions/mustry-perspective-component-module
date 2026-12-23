# Rich Text Editor

True WYSIWYG editing (and safe read-only display) of rich text: operator instructions, SOPs, shift notes, work orders. Component id `mustrysolutions.perspective.input.richtexteditor`. Built on TipTap core (vanilla, no React binding).

## Features

- **Two modes, one component**: `config.mode: 'edit'` is the full editor (toolbar, dirty badge, Save); `'display'` renders the same document read-only with clickable links: the safe way to *show* rich content anywhere (native Markdown can't render arbitrary HTML safely).
- **Controlled write-back**: `data.content` (HTML) is the bound truth. Edits stay a local draft (dirty badge, grid batch semantics) until **Save fires `onSave`** `{content, plainText, wordCount, mentions}`; your script persists and rebinds, and the round-trip clears the dirty state. Discard returns to the bound value; external changes while dirty keep the draft.
- **Sanitization is the schema**: only allowlisted node/mark types can exist in the document: unknown markup (scripts, event handlers) is dropped on parse, link hrefs pass a protocol allowlist (`http/https/mailto/tel`; `javascript:`/`data:` rejected), image sources additionally allow `data:image/*` up to `config.maxImageKb`. These rules hold on every path: bound `data.content`, pasted HTML or files, and the toolbar. An image that fails them is dropped when the document is loaded, without marking it dirty; the next Save stores the document without it.
- **Formatting allowlist** (`config.features`): bold/italic/underline/strike, H1 to H3, bullet/numbered lists, links, **tables** (insert 3×3 with header; contextual add-row/add-column/delete while inside one), **images** (by URL, or embedded as data URIs capped by `config.maxImageKb`), **checklists**. A disabled feature disappears from the toolbar *and* the schema.
- **Interactive checklists in display mode**: operators check off steps of the displayed procedure; each toggle fires **`onTaskToggle`** (same payload as `onSave`) so one write-back script keeps the state.
- **Undo/redo**: toolbar buttons (touch-friendly) plus Ctrl+Z/Ctrl+Y; bound-content arrivals are history-exempt, so undo can never blank the document.
- **Image library picker**: bind `data.imageLibrary` (`[{label, src}]`) to offer a dropdown of known images; gateway Image Management paths (`/system/images/...`) work directly and stay session-authenticated.
- **Font allowlist** (`config.fonts`, default off): list the families operators may apply (e.g. a monospace for part numbers); display mode always renders saved fonts.
- **Engineering symbols menu** (`config.features.symbols`, on by default): the Ω toolbar button opens the symbol groups (Degree, Temperature, Fractions, Math, Greek lower and upper case, Resistance, Capacitance, Voltage, Current, Power, Pressure, Length, Flow); a click or tap on a group opens its symbols beside it (hovering does not, so the pointer can cross other groups on its way), and a pick inserts the symbol as plain text at the cursor. Works by touch, mouse and keyboard (see below). `config.symbols` changes the groups.
- **@mentions** (`config.features.mention`, on by default): typing `@` lists the people bound to `data.mentionables`, filtered as you type; a pick inserts a chip. `output.mentions` and the `onSave` payload list who is mentioned, so the save script can notify them. In display mode a chip fires `onMentionClick`. See below.
- `config.charLimit` (0 = unlimited) enforced while typing; `config.placeholder`; localization (same 7 languages + `config.labels` overrides); print stylesheet (toolbar and chrome drop out).
- **Outputs**: `output.isDirty`, `output.plainText` (for DB search/indexing), `output.wordCount`, `output.charCount` (same measure as `charLimit`: user-perceived characters, block line breaks not counted, a mention counts as 1), updated on save/rebind, not per keystroke. `output.mentions` is the exception: it follows the draft.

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

## Mentions

Bind `data.mentionables` to a list of `{id, label}`, for example the users of your user source. Extra fields on an entry are ignored; the editor never fetches anyone itself. While that list is empty, `@` opens nothing.

- Type `@` at the start of a line or after a space. The popup lists up to 8 entries: a label that starts with what you typed comes first, then a label with a word that starts with it, then a label or id that contains it. Case and accents are ignored. Type more to narrow the list.
- Keyboard: Up and Down move, Enter or Tab picks, Escape closes. Touch and mouse: tap or click an entry. Focus stays in the editor, so a tablet's on-screen keyboard stays up.
- A pick inserts a chip that edits as one unit. Clicking a chip puts the cursor after it; Backspace right after a chip turns it back into `@` to pick someone else.
- `output.mentions` lists the distinct ids in the current draft, in document order. It updates while editing (the other outputs follow the saved document). The `onSave` payload's `mentions` is the same list.
- In display mode a click or tap on a chip fires `onMentionClick` with `{id, label}`.

In `data.content` a mention is `<span data-type="mention" data-id="jpeeters" data-label="Jan Peeters">@Jan Peeters</span>`. A span without `data-id` stays plain text, and every other attribute of a pasted or bound span is dropped. With `config.features.mention` off, mentions show as plain `@Label` text.

Only the id counts. The label is text from the document, and anyone can paste or bind a span whose label names someone else. So a chip whose id is in `data.mentionables` always shows that entry's current label, also after a rename, and `output.plainText` and `onMentionClick` use that label too; the editor stays clean, and the next Save stores the current label. A chip whose id is not listed (someone who left, or an id that never existed) shows the label from the content, which you cannot trust, and still counts in `output.mentions`. Bind `data.mentionables` on display instances too, so they show the current labels.

Treat the ids as user input: anyone can paste a mention of any id. Before notifying, check the ids against your user source. The `/rte-mentions` view in the verify project has a reference `onSave` script that does this:

```python
self.session.custom.rteMentionDoc = event.content   # persist the note
known = {}
for p in self.props.data.mentionables:
    known[unicode(p['id'])] = unicode(p['label'])
for i in [unicode(i) for i in event.mentions if unicode(i) in known]:
    # send the notification here (system.net.sendEmail, a notification pipeline, a table row)
    system.util.getLogger('RteMentions').info('Note saved: would notify %s (%s)' % (known[i], i))
```

## Theming

Override the `--rte-*` variables via a style class / project stylesheet: `--rte-accent`, `--rte-accent-text`, `--rte-text`, `--rte-muted`, `--rte-border`, `--rte-bg`, `--rte-toolbar-bg`. The symbols menu and the `@` popup open outside the editor's element (so nothing in the view can cover them) and take these values from the editor when they open. A chip is styled by `span[data-type='mention']`, so the saved document carries no class names.
