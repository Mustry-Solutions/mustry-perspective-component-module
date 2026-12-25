# Mustry Perspective Components — User Manual

Custom Perspective components for Ignition 8.3+. This manual covers
installation, the concepts shared by every component, and a chapter per
component. It is generated into the release PDF by
`scripts/build_manual_pdf.sh`; the Markdown source in `docs/user_manual.md`
is always the current copy.

## 1. Overview

Mustry Perspective Components adds fifteen production-grade components to
Ignition Perspective:

| Component | Palette name | What it adds |
|---|---|---|
| Date/Time Range Picker | Date/Time Range Picker | Range selection Perspective's native pickers lack |
| Calendar / Scheduler | Calendar | Month/week/day calendar with drag create/move/resize |
| Resource Timeline | Resource Timeline | Scheduling board (resources × time, drag bars) |
| Data Grid | Data Grid | Excel-like editable grid with frozen columns and validation |
| Pan & Zoom View | Pan & Zoom View | Embed any view and navigate it like a map |
| Rich Text Editor | Rich Text Editor | WYSIWYG editing for SOPs, notes, work orders |
| Code / JSON Editor | Code Editor | CodeMirror-6 editing with live JSON validation |
| Color Picker | Color Picker | Runtime colour input (HSV panel, swatches, eyedropper) |
| On-Screen Keyboard | On-Screen Keyboard | Touch keyboard that never raises the OS keyboard |
| Schedule Manager | Schedule Manager | Edit gateway user schedules by painting availability |
| Roster Manager | Roster Manager | Order alarm-escalation rosters by drag |
| User Manager | User Manager | Full user-source administration at runtime |
| Holiday Manager | Holiday Manager | Edit the gateway holiday list schedules observe |
| Branching Diagram | Branching Diagram | Decision-tree / flow-path renderer with auto layout |
| Idle Guard | Idle Guard | Alarm-aware screensaver for Perspective pages |

All components appear in the Designer palette under the **Mustry
Solutions** category.

## 2. Requirements & installation

- Ignition **8.3.6 or newer**. Ignition 2027 needs a separate 2027 build of the
  module; while 2027 is in beta, those are beta builds, not for production.
- Perspective module installed.
- Maker Edition gateways work too: the module declares itself Maker Edition
  compatible, which a Maker Edition gateway requires before it loads a module.

Install `Mustry-Perspective-Components.modl` via **Gateway → Config → Modules →
Install or Upgrade a Module**, accept the license agreement and the signing
certificate, and restart is not required — components register live. Open
any Perspective view in the Designer and the components appear in the
palette.

## 3. Concepts shared by every component

### 3.1 Controlled components

The components never mutate their own bound data. Gestures and editors
fire **events** (`onChange`, `onCellEdit`, `onScheduleSave`, …) carrying the
full desired result; your event script persists it (to a database, tag, or
`system.*` call) and the binding refresh closes the loop. Every demo view in
this manual's screenshots ships a working reference script.

### 3.2 Prop sections

Every component uses the same four sections:

- **`config`** — set-and-forget behaviour and appearance.
- **`data`** — bound content (rows, events, schedules…). Item schemas are
  open: extra fields on your rows ride along untouched and come back in
  event payloads.
- **`state`** — two-way runtime state (selection, view mode, zoom). Written
  by the component on interaction; writing to it drives the component.
- **`output`** — read-only derived values (`isValid`, `isDirty`, counts).
  Bind *from* them, never into them.

### 3.3 Localisation

`config.locale` (BCP-47, e.g. `nl-NL`) selects both Intl-driven
date/weekday formatting and the built-in UI text, which ships in English,
French, German, Spanish, Dutch, Italian and Portuguese. Any single string
can be overridden via `config.labels.*` regardless of locale.
`config.weekStart` sets the first day of the week (any day, default
Monday) for the calendar, the date/time picker and its week presets, and
the timeline's mini month navigator.

### 3.4 Theming

Each component exposes a prefixed set of CSS custom properties
(`--kbd-*`, `--cp-*`, `--adm-*`, …) whose defaults track the active
Perspective theme. Override them from a style class or project stylesheet;
they are declared on the component root so portalled panels inherit them.

### 3.5 Touch

Drag gestures use pointer events with touch-size thresholds, paint surfaces
declare `touch-action: none`, and destructive actions confirm in two steps.
The On-Screen Keyboard exists specifically so kiosk deployments can avoid
the OS keyboard entirely.

## 4. Date/Time Range Picker

Select a date or date-time **range** with a two-month calendar, presets and
manual entry. `value.start` / `value.end` are two-way; `onCommit` fires on
apply. Theming: `--dtp-*`.

## 5. Calendar / Scheduler

Month, week, day and agenda views over `data.events`. With
`config.editable` and `config.selectable`, events drag to move/resize and
empty time drags to create (`onChange` / `onSelect`); an optional built-in
editor popover covers simple cases. Categories drive colours and a legend
filter; shift boundaries can be drawn on the time axis; recurring events
are supported. Timezone-aware via `config.timezone`.

## 6. Resource Timeline

A scheduling board: resources down the side, time across, bars that drag
between resources and resize at the edges (`onChange`). Resource groups
collapse; DST-correct. The classic production-planning and shift-board
surface.

Zoom presets run from week and day down to hour, minute, second and
millisecond for machine-cycle views; `config.zooms` picks the toolbar
buttons and `config.shifts` adds a shift preset. For an exact range, set or
bind `state.windowStart` and `state.windowEnd` (ISO instant or epoch ms),
for example one 06:00-14:00 shift or the last 45 seconds; paging, Today and
Live keep the window's length and alignment, also across DST. New events
fade in the first time their id appears; on a board that receives new
events every few seconds, set `config.animations` to `false`, and keep
event ids stable across refreshes.

## 7. Data Grid

An editable grid for write-back workflows: per-column editors and
validation, frozen columns, sorting/filtering, row virtualisation (tested
to thousands of rows), batch edit with a Save/Discard tail. `onCellEdit`
carries the row, column and new value; your script persists. Typed and
pasted numbers follow `config.locale` (empty = the browser's): `1,234.5`
in `en`, `1.234,5` in `de`. Input that is malformed or ambiguous for that
locale, such as `4,5` in `en`, shows an error instead of being guessed.
The error shows an example in that locale's format: `Must be a number,
like 1,234.5` in `en`.
Every row needs its own `config.idField` value: a row without one, or
sharing one with another row, is shown read-only and can't be selected or
deleted.

## 8. Pan & Zoom View

Embeds **any** Perspective view by path + params and navigates it like a
map: drag-pan (clicks inside the embedded view still work), wheel/pinch
zoom toward the cursor, home/fit controls. `state.center` / `state.zoom`
are two-way, so a script can fly the viewport to a piece of equipment on
alarm.

## 9. Rich Text Editor

TipTap-based WYSIWYG for formatted operational text: headings, lists,
tables, task lists, images (URL or library picker), fonts from an
allowlist. Draft-based with Save/Discard; `display` mode renders read-only
with live checklist write-back (`onTaskToggle`). A symbols menu inserts
units and symbols (°, Ω, µF, ±, ¼) by touch, mouse or keyboard;
`config.symbols` extends or replaces its groups.
Typing `@` mentions someone from `data.mentionables`; `output.mentions`
and the `onSave` payload list who to notify.
Typing `:warning:` inserts an emoji, and `:` plus two letters lists matching
ones; `config.emoji` extends or replaces the set.
Text colour and highlight come from a fixed palette of theme colours
(`config.palette`), so notes stay readable in light and dark themes.

## 10. Code / JSON Editor

CodeMirror 6 for JSON / Python / SQL / XML / plain text. Live JSON parse
validation surfaces in a lint gutter and `output.isValid` /
`output.errorMessage` — gate your commit button on it. Format-JSON button,
folding, search, bracket matching; bound content stays out of undo history.

## 11. Color Picker

Runtime colour input: HSV area with hue/alpha bars, hex/rgb/hsl formats
switchable at runtime, bound swatch palette + recent colours, EyeDropper
where the browser supports it. Three presentations (inline panel, swatch
popover, icon button). `onChange` carries the colour in every format.

## 12. On-Screen Keyboard

A touch keyboard whose value display is a `<div>`, not an `<input>` — so
tapping it never summons the OS keyboard (the "double keyboard" problem).
Numeric keypad (min/max clamp, decimals, units) or QWERTY text/email/url
layouts, inline or popover. Enter commits (`onCommit {value, text,
isValid}`). On the text layout the Ω key opens a symbols layer (°C, kΩ, µF,
±, ½); `config.symbols` extends or replaces its groups.

## 12b. Branching Diagram

A decision-tree / flow-path renderer. Feed `data.nodes` a flat array
(`id`, `name`, `category`, `nextId[]`, colour, icon, markdown tooltip); the
root is inferred and a **layered (Sugiyama-style)** layout places each node
by its longest path — one column per depth, one row per category — so a
loop draws as a clean backward connector instead of shoving the rest of the
graph sideways. Columns stretch to the component's width and never compress
below `config.minXOffset`. Clicking a node selects it (`state.selectedNode`,
two-way) and fires `onNodeClick`.

Options worth knowing:

- **`config.orientation`** — `horizontal` (default) or `vertical` (top-to-bottom).
- **`config.showArrows`** — arrowheads at each connector's target (off by default).
- **`data.edgeLabels`** — per-edge overrides `[{from, to, label?, color?, style?, width?}]`: a mid-point label plus optional colour, line `style` (`solid`/`dashed`/`dotted`) and width — e.g. a dashed red fallback branch.
- **Hover info card** — a node's `tooltip` renders as markdown on hover.
- **`output.warnings`** — when a dataset won't fully draw (no edges, a cycle, edges to unknown ids, nodes unreachable from the root) the reason is surfaced here and in the empty-state message, instead of a blank canvas.

Theming: `--brn-*`.

## 13. The admin family

Four components that bring Vision's gateway administration to Perspective:
schedules, rosters, users and holidays. They share one visual language
(rail + detail + footer action bar), one theming set (`--adm-*`), and one
contract: bind gateway data in, persist events out via `system.user.*` /
`system.roster.*`.

![Admin Console — the four components composed in a tab container](images/admin-console.png)

**Security note:** these components are UI only, and their capability flags
(`editable`, `allowCreate`, `allowDelete`, `allowPasswordChange`,
`allowRoleManagement`) are a UX layer, **not a security boundary**: they hide
controls, but a client can still send the events with any payload. Authorize
every write on the gateway: check the session user's roles and re-read the flags
in the event script, and set the access of `props.config` to `PROTECTED` so a
client can't rewrite the flags. The reference scripts and their `adminAuth`
project library show how; see "Capability flags are not security" in `docs/components/admin-family.md`.
Perspective security levels limit who can open a page, but they don't authorize
individual events, so they don't replace those checks.

**Never expose the verify or demo project on a network you don't fully trust.**
Neither asks anyone to log in, and their sample views let anonymous sessions
write, which includes setting `admin`'s password. In a real project, delete
`DEMO_ANONYMOUS_VIEWS` from the `adminAuth` library.

Neither flags nor role
checks protect reads: `data.users`, for one, sends contact details and roles to
the page. With the reference scripts a Supervisor can edit an Administrator's
contact details and schedule, which affects where alarm notifications go; decide
whether that suits your project. The bindings marked `DEMO ONLY` create demo
users with a known password for any session: never copy them. The User Manager's
password and role-catalog features should stay off unless the event scripts
authorize those writes (see §16).

Every rail row has a **⋯ menu** (visible on hover and on the selected row)
with **Duplicate** — which opens the create flow prefilled from that row —
and a two-step **Delete**.

## 14. Schedule Manager

![Schedule Manager](images/schedule-manager.png)

Master-detail over `system.user.getSchedules()`. The week grid is a
paint surface: drag empty space to add availability (snapped to
`config.snapMinutes`), drag block edges to resize, click a block to
remove. Name/description/flags edit inline; alternating (A/B) schedules
render week A read-only. The preview strip answers *"active now? until
when?"* live, and a red line marks the current time. The strip and the
active dots read the weekly hours only: on a holiday, a schedule that
observes holidays still shows as active, although Ignition treats it as
inactive. Save fires `onScheduleSave {schedule, isNew, oldName?}` — the
payload is a 1:1 mirror of Ignition's `BasicScheduleModel`, so
persistence is a few lines of `system.user.editSchedule`/`addSchedule`.

## 15. Roster Manager

![Roster Manager](images/roster-manager.png)

Alarm rosters are **ordered** — the escalation sequence pipelines walk —
so rows carry *Contact 1/2/3* ordinals and reorder by dragging a grip. A
typeahead picker adds users from the bound directory; rows warn when a
user has **no contact info**. Because `system.roster` is append-only,
`onRosterSave {name, users, isNew}` carries the full desired order and the
reference script rewrites it wholesale (`removeUsers` + `addUsers` with
resolved User objects).

## 16. User Manager

![User Manager](images/user-manager.png)

A filterable user rail plus a detail form: names, schedule, language,
notes, role chips, contact rows, and **availability adjustments**
(vacation / extra cover date-ranges). Passwords are **opt-in and
payload-only** (`config.allowPasswordChange`, default off): a staged
password travels only in the `onUserSave` payload — never through props,
state or output. `config.allowRoleManagement` (default off) adds
role-catalog editing (add/rename/delete) with an inline warning that
security policies reference roles by name. AD/LDAP sources are read-only:
set `config.editable: false` for a directory viewer.

## 17. Holiday Manager

![Holiday Manager](images/holiday-manager.png)

The gateway holiday list, sorted by **next occurrence** (annual repeats
compute their next date; past one-offs sink and dim). Pairs with the
Schedule Manager: schedules with *Observes holidays* enabled are
inactive on these dates in Ignition. The Schedule Manager's *active now*
display doesn't take the holidays into account. Strict calendar
validation on the date field; save/delete via `onHolidaySave` /
`onHolidayDelete`.

## 18. Composing an Admin Console

Don't wait for a mega-component: place the four admin components in a
native **Tab Container** (children need `position: {tabIndex: N}`), choose
which controls each tab shows with its capability flags, and move sensitive
tabs to their own page if you want a security level to limit who can open them.
The flags only hide UI: the event
scripts must still authorize each write (see the security note in §13). The module's verify project ships a reference
`AdminConsole` view doing exactly this, with all tabs sharing one refresh
tick so a save in one refreshes the others.

## 18b. Toasts

`system.mustry.toast()` shows a short notification at the top right of a
Perspective page. It works from any script and needs no component in the
view: the gateway loads the toast bundle on every page.

```python
system.mustry.toast(message=u"Order 1042 was saved.", title=u"Saved", type="success")
```

Arguments: `message` (required unless `title` is given), `title`, `type`
(`info`, `success`, `warning`, `error`; default `info`), `duration` in
seconds (default 5, `0` keeps the toast until it is closed), `className`
for project styling, and `sessionId` / `pageId` to choose the target.

Without ids the toast goes to the calling page, or to every page of the
calling session when the script has no page. A gateway-scope script (timer,
gateway message handler, WebDev) has no session of its own and must pass
`sessionId`; add `pageId` to reach one page only. The function returns the
number of pages it reached and raises a `ValueError` for an unknown type or a
missing session.

Toasts stack up to five, pause while hovered or keyboard-focused, close with their
close button or `Escape`, and are announced to screen readers. They follow
the Perspective theme; see `docs/components/toasts.md` for the `--mustry-toast-*` variables.

## 18c. Idle Guard (screensaver)

A screensaver for Perspective pages on unattended screens. Put **one** Idle
Guard in a view in a **shared dock**, so it is on every page and survives
navigation; it is invisible in sessions and shows as a chip in the Designer.

- After `config.timeoutSec` without input (pointer beyond a small jitter
  threshold, touch, key, wheel), the page shows the idle mode in
  `config.mode`: the clock by default, or an animated mode (pipes, aurora,
  halo and starfield follow the `data.lines[]` you bind to tags; synthwave, lava,
  tunnel, flow, bounce, pong and ducks are for screens that just need to look
  good; shuffle rotates through them).
- Any touch, key or mouse movement wakes the page; the tap that wakes it never
  presses the button underneath.
- An alarm at or above `config.alarm.wakePriority` wakes it and keeps it awake; lower
  ones down to `config.alarm.pinPriority` show a banner. **An active Critical alarm is
  never covered.** If the guard loses contact with the gateway, it removes
  itself.
- At night (`config.burnIn.night`, 22:00–06:00) an idle screen shows a dimmed clock.
- `output.idle`, `output.mode` and the `onIdle` / `onWake` events let the
  project react.
- On a public or lobby screen set `config.alarm.sources`: every session with a guard
  receives the labels of the matching alarms, whoever is logged in.

The guard is a browser overlay, **not an access control or a safety
function**. Engineering detail: `docs/idle-guard.md`.

## 19. Support

- Component reference and prop tables: `docs/components/` in the repository.
- Questions: https://mustrysolutions.com/contact-us
