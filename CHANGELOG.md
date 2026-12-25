# Changelog

All notable changes to the Mustry Perspective Components module.
Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow
semver. **Pre-1.0, the prop schemas may still change** — the CI schema guard
(`ops/schema-guard.sh`) flags any removed/renamed key so breakage is always a
deliberate decision, never an accident.

## [Unreleased]

### Added
- Pan & Zoom View: `config.locked`, a view-only mode for wall displays. No
  user gesture moves the viewport (drag, pinch, wheel, double-click, minimap
  dragging) and the controls are hidden, while scripts and bindings still fly
  it through `state.zoom` / `state.center` / `state.target`. Clicks inside the
  embedded view and POI edge indicators keep working (#316).
- Pan & Zoom View: box zoom. Shift + mouse drag draws a rectangle and the
  viewport flies to fit it; Escape or a tiny rectangle cancels, and a
  shift-click still reaches the embedded view. `config.zoom.box` (default on)
  and `config.locked` turn it off (#318).
- Calendar: events take `location`, `url` and `busy`. The hover popover and the
  built-in editor show the location and a Join action that opens the link in a
  new tab; only `http` and `https` links are rendered. `busy: false` draws the
  event faded. The `.ics` export writes `LOCATION`, `URL` and, for free events,
  `TRANSP:TRANSPARENT`. New labels `location`, `link`, `join` and `free` (#270).
- Calendar: `onChange` carries `previous`, the event before the change (absent
  on create), so a write-back script can keep an audit trail or check its stored
  row before writing. For a recurring series it is the series ("All events") or
  the occurrence as shown ("This event") (#270).
- Pan & Zoom View: back/forward viewport history. Two buttons in the controls
  step through the views visited by discrete moves (a POI, `state.target`,
  home, fit, a minimap jump, double-click, box zoom), like a browser; plain
  pans and zooms and `state.zoom` / `state.center` writes are not recorded.
  Keeps the last 50 views. When locked, the buttons are hidden with the
  other controls and nothing is recorded (#317).
- Calendar: `config.showWeekNumbers` shows ISO 8601 week numbers after the week
  and day view title and down the left of the month view. A week that starts on
  another day than Monday shows the ISO week holding most of its days. New label
  `weekNumber` (#271).
- Calendar: a two-way `state.filter` shows only the events whose title,
  description or location contains the text, and `config.showSearch` adds a
  toolbar search box that writes it. It combines with the legend filter, and the
  month "+N more", the day popover and the list view count matches only. New
  labels `search` and `noMatches` (#271).
- Calendar: `config.workdayStart`, `workdayEnd` and `workDays` dim the time
  outside working hours, and every day off, in week and day view. The shading is
  a hatched tint under background bands, shift lines and events, themable with
  `--cal-offhours-bg` and `--cal-offhours-line` (#271).
- Calendar: a work week view (`state.view = "workweek"`) shows only the days in
  `config.workDays`, and `config.showWorkWeek` adds its button to the toolbar.
  Unlike `showWeekends` it leaves the other views alone and follows any work
  week. New label `workWeek` (#271).
- Calendar: multiple calendars. `data.calendars` (`{id, name, color, visible,
  editable}`) and `event.calendarId` give each event a calendar; the legend lists
  them and writes a two-way `state.hiddenCalendars`. An event without its own
  colour draws in its calendar's colour, which is never written back through
  `onChange`. A read-only calendar's events can't be dragged, resized, edited or
  deleted, and the editor's new Calendar field offers only writable calendars.
  With calendars configured, an event on no calendar or an unlisted one is
  view-only. `editable` is a UI hint, not access control: the docs and the
  `calendarAuth` reference library show how the `onChange` script authorizes
  each write. `onChange` and `onEventClick` carry `calendarId` when the event has
  one. New labels `calendar`, `calendars`, `readOnly` and `calendarReadOnly`
  (#272).
- Pan & Zoom View docs: two recipes, both with a reference route in the verify
  project. **Sync groups**: bind `state.zoom` and `state.center` of several
  views bidirectionally to one session property, and they show the same
  position without feeding each other (`/panzoom-sync`); memory tags do the
  same across sessions (`/panzoom-tag-sync`). **Opens where you
  left it**: save the viewport per user from a change script and restore it on
  startup (`/panzoom-restore`, with a `pzViewport` library script that keeps
  one memory tag per user). e2e tests cover both (#319).
- Pan & Zoom View: alarm priority on flagged POIs. `data.pois[].priority`
  takes Ignition's priority names or 0-4 and colours the pulse ring, the edge
  indicator and the minimap dot (`--pz-prio-*` theme variables, the Idle
  Guard's ramp by default); `data.pois[].color` overrides it. Off-screen
  indicators that would overlap become one, with a count, led by the most
  urgent POI, and clicking it flies there. A flagged POI without a priority
  looks as before. The docs show how to bind `flagged` and `priority` to a
  tag's `Alarm Metrics`; `/panzoom-alarms` in the verify project shows it
  (#314).
- Pan & Zoom View: declutter by zoom level. `config.zoomLevels` (zoom
  thresholds, e.g. `[0.5, 1, 2]`) passes a step number, 0 to 3 here, into the
  embedded view as the param `config.zoomLevelParam` (default `zoomLevel`), so
  the view hides labels and small symbols with ordinary bindings. The param
  changes only when a threshold is crossed, not on every wheel tick, and is
  also in `output.zoomLevel`. Empty `zoomLevels` (the default) sends nothing.
  The first step goes out once the sizes are known, a touch pinch changes it
  only 3% past a threshold, and emptying `zoomLevels` or renaming the param
  sets the old param to null once. `/panzoom-levels` in the verify project
  shows it (#315).
- Rich Text Editor: an engineering symbols menu in the toolbar inserts units
  and symbols that are hard to type, especially on touch panels (°, Ω, µF, ±,
  ¼, Greek letters), grouped by quantity. `config.features.symbols` switches
  it off; `config.symbols` extends or replaces the groups. Group names follow
  `config.locale`. It works by touch, mouse and keyboard. The symbol table is
  shared, so the On-Screen Keyboard can offer the same groups later (#285).
- Rich Text Editor: @mentions. Typing `@` lists the people bound to
  `data.mentionables` (`[{id, label}]`), filtered as you type, and a pick by
  keyboard, mouse or touch inserts a chip. `output.mentions` lists the
  distinct ids in the draft and the `onSave` payload carries the same list,
  so a save script can notify them. In display mode a chip fires the new
  `onMentionClick` event. A mention is stored in `data.content` as a span
  with `data-id` and `data-label` and keeps its label when the id leaves the
  list. `config.features.mention` (on by default) switches it off. Adds the
  TipTap Mention extension and suggestion utility (and Floating UI, which
  the latter uses) to the bundle (#283).
- Rich Text Editor: text colour and highlight from a fixed palette
  (`config.features.color`, `config.features.highlight`, on by default). Two
  toolbar buttons open swatch popups with an entry that removes the colour;
  they work by touch, mouse and keyboard. `config.palette.color` and
  `.highlight` replace the built-in palettes, which mix Perspective theme
  colours with the theme's text and background colours, so every built-in
  colour reads at 4.5:1 or more, on the page and on every highlight, in
  all six stock themes. `data.content` holds the palette value
  (theme variables as written); any other colour is dropped when content is
  bound or pasted. Adds the TipTap Highlight extension to the bundle (#287).
- Calendar: the CSV export has four new columns at the end of each row:
  `calendarId`, `location`, `url` and `busy` (`true` unless the event is marked
  free or is a background band) (#368).
- On-Screen Keyboard: a symbols layer on the `text` layout. The Ω key opens
  units and symbols (°C, kΩ, µF, ±, ½, Greek letters) by group, from the same
  table as the Rich Text Editor's symbols menu; `config.symbols` extends or
  replaces the groups with the same shape. New labels `symbols`,
  `previousGroup` and `nextGroup` (#286).
- Rich Text Editor: emoji by shortcode. Typing `:warning:` inserts the emoji,
  and `:` plus two characters opens a suggestion popup. Unlike in the
  @mention popup, Enter picks only after an arrow key selected a row. Emoji
  are plain text in `data.content` and count as one character. Times, ratios,
  URLs, paths and unknown shortcodes stay as typed, and undo gives back the
  typed shortcode. `config.emoji` extends or replaces
  the built-in set, `config.features.emoji` (on by default) switches it off.
  New label `emojiList` (#288).

### Changed
- The component reference moved out of the README into one page per component
  under `docs/components/`, linked from a components table in the README. The
  Designer descriptions of the admin managers' capability flags now point to
  `docs/components/admin-family.md` instead of the README.

### Fixed
- Data Grid: after clicking a checkbox, Space and then Enter could empty another
  cell, the one that was highlighted before. A clicked checkbox now takes the
  highlight, and Space or Enter ticks the highlighted checkbox cell instead of
  opening a text field. Checkboxes are no longer tab stops of their own: like
  every other cell they are reached with the arrow keys. The highlight also
  stays with its row when a sort, a filter or new data moves it, so a key never
  lands on the row that took its place, and a highlighted checkbox that is
  scrolled out of view is shown before a key can tick it (#395).
- Data Grid: the arrow keys could move the highlight behind the aggregate footer.
  The grid now scrolls the row clear of it.
- Data Grid: with the highlighted text cell scrolled out of view, or only a
  sliver of it left, a key opened an editor nobody could see, and Space could
  end up emptying the cell. Typing, Enter and F2 now bring the cell into view
  with its editor, and Space only brings it into view (#400).
- Data Grid: moving the highlight to a column wider than the visible part of the
  grid could scroll past the column's start. It now shows the start.
- Rich Text Editor: a bound note over `config.charLimit` was refused when the
  editor already held a note within the limit. The previous note stayed on
  screen, so an edit and a Save could write it over the new one. Discard had
  the same problem. The limit now applies to the operator's edits only (#365).
- Rich Text Editor: undo did nothing after deleting part of a bound note that
  was still over `config.charLimit`. Undo and redo now restore it; typing and
  pasting over the limit stay refused (#372).
- Rich Text Editor and Code Editor: after saving one document and showing
  another, undo could bring text of the first into the second, and Save would
  store it. The undo history now starts over when a bound document replaces
  the one in the editor, and on Discard. A next document equal to the one just
  saved can't be told apart from the save itself and keeps the history.
- Rich Text Editor: switching `config.enabled` marked an untouched note as
  changed, after which the next bound note was not shown. In display mode it
  fired `onTaskToggle` without a toggle (#366).
- Rich Text Editor: an editor that started with `config.enabled` off and was
  enabled later showed no placeholder, skipped pasted images, and opened a
  link that was clicked while editing. All three now follow the current
  `config.enabled` (#373).
- Rich Text Editor and Code Editor: after saving document A and showing B, going
  back to A could leave B in the editor, marked as changed, so a Save could
  write B over A. The editor now shows A.
- Pan & Zoom View: a view could not go back to a position it had written
  before, once something else had moved the state in between. With two views
  in a sync group, zooming in on one, then on the other, then back out on the
  first left the first view on its own: its write was dropped as a repeat, so
  the shared state and the other view stayed zoomed in. A change from a script
  or another view now counts as the current state, and the write goes out.
  It also drops the view's own write that is still waiting out the 200 ms
  debounce (a wheel or a drag pause), which used to land afterwards and undo
  the other change. The view now writes `state.zoom` and `state.center` as
  their own keys instead of replacing the whole `state` object, like the other
  components do; only when a binding left `state` itself null does it write
  the whole object (#319).
- Pan & Zoom View: a binding that writes null into `state`, `state.center` or
  a `config` group, because its source is missing or bad quality, made the
  props reader throw and log "Unexpected type while operating on path" on
  every change. Values below such a null now take their defaults, so a view
  bound to a session property that does not exist yet opens at home. A null
  `config.viewPath`, `config.locale` or `state.target` now reads as empty
  instead of the text "null" (#319).
- Data Grid: quick key presses on a column's resize handle could get lost, so
  the column ended narrower than asked, sometimes at the width of the first
  press. The first press adds the column to `state.columnLayout.widths`, and
  the gateway's confirmation of that write replaced any width written before it
  arrived. The grid now writes a width only once the previous one is confirmed,
  each press builds on the width the one before asked for, and the last width
  is the one stored. A mouse resize goes the same way (#91).
- Calendar: in a calendar under 600 px wide the toolbar buttons ran past the
  edge and Next was cut off. They now wrap onto a second row, as they already
  did with a search box (#367).

## [0.10.0] - 2026-11-18

### Security: the admin reference scripts authorize their writes
The admin managers' capability flags (`editable`, `allowCreate`, `allowDelete`,
`allowPasswordChange`, `allowRoleManagement`) only hide controls, but the
reference event scripts wrote whatever event they received. Anyone with a session
on such a page could send a crafted `onUserSave`, for example to give themselves
Administrator. Every event script now checks the session user's roles and re-reads the
flags on the gateway before it writes, through a short `adminAuth` project
library, and the reference views set `props.config` to `PROTECTED` so a client
can't rewrite those flags. A schedule rename can no longer delete another schedule, the
scripts no longer trust `isNew`, and a create no longer overwrites a schedule or roster
another operator just created under that name: it reports the conflict. A schedule delete
now reports a failure the gateway returns instead of saying it worked. Nothing changes in the module itself, so **projects
that copied the old scripts stay open until they adopt the check**; the README
and the event and prop descriptions now say that the flags aren't a security
boundary. The verify and demo projects don't ask anyone to log in, so their sample
views keep working for anonymous sessions through a clearly named demo-only setting that a
real project deletes, and **anyone who can reach those views can take over the gateway's
users, so don't expose them**. Their read bindings also still seed demo data, including users
with a known password, for any session; that code is marked `DEMO ONLY` and must not be copied.

### Security: Rich Text Editor moves to TipTap 3
TipTap 2 has an open advisory, GHSA-cp6q-959q-f8rh (`@tiptap/core` < 3.30.4:
`mergeAttributes()` turns an own `__proto__` key into inherited DOM attributes), and no
2.x release fixes it. The editor now runs on TipTap 3.34. Nothing changes for authors: same props, same
markup, same events. TipTap 3 changes three defaults that would have changed the editor,
and all three are kept as they were:
- Its StarterKit now bundles links and underline. Both still follow
  `config.features.link` and `config.features.underline`, and links still go through
  the editor's own URL policy, not TipTap's wider allowlist.
- Its character count now cuts the start of a bound document that is already over
  `config.charLimit` on load. The limit stays a typing limit: bound content is never
  shortened.
- It now appends an empty paragraph after a document that ends in a table, list or
  image. The editor no longer adds one, so the HTML it holds still matches
  `data.content`.

### Added: iCalendar (.ics) export for the calendar and timeline
`config.showExportIcs` adds a toolbar button that downloads the loaded events as
an `.ics` file, so they can be opened in Outlook, Google Calendar or Apple
Calendar. Recurring series stay series and keep their local time across DST
changes, and UIDs come from event ids so re-importing updates instead of
duplicating. Off by default.

### Fixed: 2027 beta builds no longer outrank the final release
A beta build was stamped `X.Y.Z.<beta number>`, which sorts above the final
`X.Y.Z`, so moving a gateway from the beta build to the final 2027 build would
have been a downgrade. Beta builds are now stamped plain `X.Y.Z`. The beta
already published installs as `0.9.1.1`, so every later 2027 build is `0.9.2`
or higher, and the dev version moves to `0.9.2-SNAPSHOT`. The release gate now
refuses a beta build that isn't numbered above every published one.

### Added: build and test against the Ignition 2027 beta
8.3 builds don't load on Ignition 2027, which gates modules on the year version
and moves to Java 25. `ops/ignition-2027.env` now runs a 2027 gateway beside the
8.3 one and builds the module from the 2027 SDK; CI runs the browser suite on it
as an advisory job. A `vX.Y.Z-ignition<sdk>` tag publishes a signed build as a
GitHub prerelease, labelled BETA in its file and module names (`RELEASING.md`).
8.3 builds are unchanged.

### Changed
- The Schedule Manager and Holiday Manager have a new `config.timezone`, and now
  read "now" and "today" in the gateway's zone when it's empty, instead of the
  browser's. Ignition evaluates schedules and holidays in the gateway's zone, so
  `output.isActiveNow`, the active dots, the now-line, the preview strip and the
  *past* badge were wrong for an operator in another zone. Set `config.timezone`
  to read them in a different zone.
- Schedule Manager: the docs now say that `output.isActiveNow`, the active dots
  and the preview strip read the weekly hours only. Holidays aren't evaluated,
  so a schedule that observes holidays reads active during its hours on a
  holiday, where Ignition treats it as inactive (#256).
- Calendar and Resource Timeline: an "All events" edit that changes the start
  date now moves the whole series by that many days. The series' start, its
  removed occurrences (`rrule.exdate`) and, for a weekly rule whose weekdays
  you didn't change, its weekdays all move with it, so moving Monday's
  occurrence to Tuesday turns a Mon/Wed series into Tue/Thu. The date change
  used to be dropped without a word. `until` and `count` stay as the editor
  shows them, so a move can add or drop an occurrence at the series' end. A
  monthly or yearly series moves to the new day of the month, so a series on
  the 31st moved one day runs on the 1st of every month. An edit that only
  changes times keeps the series on its own dates as before (#291).

### Fixed
- Admin reference scripts: non-ASCII names and text, such as a role `rôle` or a
  first name `Zoë`, were garbled, because the event scripts and the views' read
  bindings passed them through `str()`. A garbled read was written back on the next
  save, and a renamed-looking schedule, holiday or roster was saved as a second
  record. Both now use `unicode()`. Projects that copied the scripts or bindings
  should copy them again (#258).
- Admin reference scripts: the save scripts refuse a new user, role, schedule,
  holiday or roster name that is empty, starts or ends with a space, contains a line
  break, a control character or an invisible formatting character, or is only dots,
  such as `..`. The managers only checked names in the browser, so a crafted event
  could create one. The check is `adminAuth.nameProblem()`; existing records keep
  their names (#260).
- The timeline's sub-day zooms stay on their grid across a daylight-saving change:
  from the midnight after it, `hour` pages start at 00:00/08:00/16:00 again without
  pressing Today, instead of 07:00/15:00/23:00. On the change day itself the windows
  still count 8 real hours from midnight, so no time is skipped. Prev and next undo
  each other across the change.
- The mini month navigator's Today button and today highlight follow the calendar's
  or timeline's `config.timezone`, not the browser's zone.
- Resource Timeline: changing zoom no longer lands on an unrelated part of the
  window. If the now-line was on screen it stays on screen; otherwise the moment
  at the centre of the view stays at the centre, or against the window's edge
  when it's too near one. Zooming out and back returns to the same moment, as
  long as the view wasn't moved in between, even if the wider zoom showed the
  now-line; Today goes back to now. Leaving a custom window does the same (#214).
- A time that falls in a daylight-saving gap now resolves forward by the length
  of the gap in every `config.timezone`, as the browser-local path always has:
  02:30 on New York's spring-forward day is 03:30 EDT. Zones west of UTC used to
  go back an hour instead (01:30 EST), and in zones whose gap covers midnight,
  such as Havana, that put the start of the day on the evening before. Affects
  the picker outputs, calendar write-backs, and timeline windows and shift ticks.
- The browser's own daylight-saving gap no longer moves a picked time or a
  write-back resolved in another `config.timezone`: picking 02:30 on 2026-03-29 in
  a Brussels browser with `America/New_York` now gives 02:30 New York time, not
  03:30. Picker presets and the realtime window are fixed the same way, below
  (#247).
- The calendar no longer writes an event that a daylight-saving gap leaves ending
  at or before its start, in any zone: 02:30 to 03:00 on New York's spring-forward
  day is really 03:30 to 03:00. The event editor now blocks Save with its
  invalid-range message, and a move, resize or drag-select that would do this fires
  nothing, so the event stays where it was.
- **Calendar:** clicking an empty day in month view (`onDateClick`, or the built-in
  editor) now has a keyboard path. The grid gets one new Tab stop: arrow keys move it
  between days and Enter or Space activates it. A screen reader hears the full date,
  or, when the button opens the built-in editor, the new label
  `config.labels.newEventOn` (translated in every bundled locale) (#90).
- **Calendar:** the same keyboard path in week and day view. Each day head is a
  button in one Tab stop that Left/Right move between days; Enter or Space does what
  a plain click on that column's empty time does: the built-in editor on a
  09:00-10:00 slot, or `onDateClick` with the date. A pointer on a day head behaves
  as before (#250).
- Calendar: browser tests now cover `onSelect`, and moves, resizes and drag-selects
  that a daylight-saving gap would reverse, on a new verify view
  `/calendar-gap-drag` (#249).
- Resource Timeline: an unknown or mistyped `config.timezone` no longer throws when
  the component mounts. It reads as the browser's zone, as the calendar, the
  managers and the mini month navigator already did (#255).
- Holiday Manager: on a page left open past midnight, "today", the order of the
  list and the *past* badge now move on when the day turns in the manager's zone,
  instead of waiting for something else to re-render it (#257).
- Admin managers: a row's ⋯ menu now opens above the rest of the page. A component
  placed below the manager could paint over the menu of a low row and take its
  clicks (#254).
- Calendar and Resource Timeline: editing a recurring event with "All events"
  could save the series with its end before its start. The save keeps the
  series on its own date and takes the edited times, but the end went back onto
  the series' old end date and the check ran on the occurrence that was opened.
  An overnight edit (22:00 to 02:00 the next day) was written as 22:00 to 02:00
  the same day, and on a daylight-saving day the check could pass a reversed
  range or block a valid one. A series edit now keeps the edited length in days,
  and the editor checks the range on the date it is written to (#248).
- Date/Time Range Picker: with `config.timezone` set to another zone than the
  browser's, a preset, the realtime window or the trigger text could be an hour
  off on a day the browser's own zone changes its clocks. The picker held those
  times in the browser's zone, which moved a time that zone skips: in a Havana
  browser "Today" in a Brussels picker started at 01:00 on 2026-03-08, and a
  Brussels browser showed a New York 02:30 as 03:30 on 2026-03-29. It now keeps
  them as plain dates and times in `config.timezone` (#247).
- Resource Timeline and Calendar: changing `config.timezone` after the
  component is on screen, such as a zone binding that arrives just after
  mount, now moves a view on today to today in the new zone and keeps any
  other date. The timeline used to pair a start from the old zone with an end
  from the new one (from Brussels to UTC, a one-hour "day" with no bars), and
  the calendar stayed on the browser's date (#292).
- Calendar: a `config.timezone` the browser doesn't recognize, such as a
  Java-only gateway id like `GMT+01:00`, now reads browser-local in every view.
  Week and day view used to fail to render (#292).
- Resource Timeline: opening a recurring occurrence on a daylight-saving gap day
  pre-filled the editor with the time the gap moves it to (02:30 became 03:30 on
  New York's spring-forward day), so saving it unchanged with "All events"
  moved the whole series an hour. The editor now shows the wall time as
  written, as the calendar's does (#290).
- Calendar and Resource Timeline: a recurring series that starts in a
  daylight-saving gap (02:30 on New York's spring-forward day) couldn't be
  saved with "All events" at all, not even to rename it. A series save that
  keeps the times now goes through and writes the stored times back as they
  are. When a gap is what blocks a save, the editor now says so, with the new
  label `timeInGap` ("02:30 doesn't exist on Mar 8 in America/New_York: the
  clocks skip it") in all seven locale packs, instead of "End must be after
  start" (#297).
- Data Grid: columns can be resized from the keyboard. Each header's resize
  handle is now a focusable separator beside the sort button: Tab to it, then
  ←/→ resize by 10 px (50 with Shift) and Home goes to the minimum. Its name
  comes from the new label `resizeColumn`, in all seven locale packs (#91).
- Data Grid: after resizing a column with the mouse, the next click on a header
  no longer gets swallowed instead of sorting.
- Data Grid: pinned columns scrolled away with the rest of the grid instead of
  staying put. A later style rule that anchors the cell editor overrode their
  sticky position (#296).
- Sales demo: the Schedule board, Maintenance calendar and Quality picker now
  read the gateway's zone, the same clock that seeds the demo and dates an
  escalated work order. A browser on another date, such as a presenter near
  midnight, saw the board on the wrong day (#259).

### Fixed: On-Screen Keyboard numpad `output.isValid` was always true with `enforceRange`
`output.isValid` checked the value after clamping, so it could never fail: a
tag writing 150 to a 0-100 keyboard left it `true`, and a binding on it could
not flag the bad value. It now checks the bound `value.value` before clamping.
`output.value` and `output.text` stay clamped. While a number is being typed,
`output.isValid` keeps describing the bound value, not the draft; `onChange`
carries the typed number and `onCommit.isValid` says whether it was in range.

## [0.9.0] - 2026-11-04

### Added: Idle Guard, a screensaver for Perspective pages
Perspective has no inactivity detection a page can use (its built-in timeout
only logs out or closes the session, and ignores mouse movement), and 24/7
wall displays burn in. The Idle Guard
(`mustrysolutions.perspective.screensaver.idleguard`), dropped once into a
shared dock, covers the page with an idle mode after `config.timeoutSec`
without input: a clock by default, line-driven 3D pipes, aurora, halo or
starfield, showpieces (synthwave, lava, tunnel, flow), funny modes (bounce,
pong, ducks), or shuffle through them. Any input wakes it, the tap that
wakes it never reaches the page, and a held press (a hold-to-run button)
never goes idle under the user. An alarm at or above `config.alarm.wakePriority`
wakes it too, lower ones pin a banner, an active Critical alarm is never
covered, and a guard that stops hearing the gateway removes itself. At night
an idle screen shows a dimmed clock; reduced motion swaps animations for the
clock. The gateway's alarm poll runs only while a guard is on screen, so
projects without one pay nothing. It is a browser overlay, not an access
control. Details in `docs/idle-guard.md`; the verify project gains `/guard`
pages, used by the new e2e suite `guard.spec.ts`.

### Added: Pan & Zoom minimap shows the content, and can be placed and sized
The minimap only showed POI dots and the view rectangle, so it said little
about what was where. It now draws a live, scaled preview of the embedded
view behind them (`config.minimap.preview`, on by default). The preview is an
inert copy, refreshed at most once per second, so the embedded view is never
loaded twice and its bindings and scripts never run twice.
`config.minimap.position` puts the minimap in any corner; it steps aside for
the zoom controls and the Go-to dropdown. `config.minimap.width` and
`config.minimap.height` set its maximum size (default 160 × 110), capped at
half the component so there is always room left to pan. Dragging
the view rectangle now moves it from where it was grabbed instead of jumping
its center to the pointer. POI dots show their name on hover and fly there
on click.

**Breaking:** the minimap and zoom settings are grouped into objects. A view
that changed one of the old keys falls back to the default until it sets
the new one. Delete the old keys from the view as well: `config` accepts no
unknown keys, so the Designer flags any that are left as invalid.

| Before | After |
|---|---|
| `config.showMinimap` | `config.minimap.show` |
| `config.minZoom` | `config.zoom.min` |
| `config.maxZoom` | `config.zoom.max` |
| `config.zoomStep` | `config.zoom.step` |
| `config.wheelZoom` | `config.zoom.wheel` |
| `config.doubleClickZoom` | `config.zoom.doubleClick` |

### Fixed: double-clicking a Pan & Zoom button also zoomed in
The toolbar sits inside the viewport, so a fast double-click on the zoom-out
button zoomed out twice and then ran the viewport's double-click zoom, which
zoomed back in toward the toolbar's corner (#223). Double-click zoom now only
reacts to the content and the bare viewport, so the toolbar buttons, the
minimap, the POI list and the edge indicators act like plain clicks. A Pan &
Zoom nested in another one's embedded view no longer zooms the outer one too,
and the event still reaches the author's own double-click scripts.

### Changed: Data Grid number error shows the expected format
A number cell typed in another locale's format, such as `4,5` with
`config.locale: "en"`, was rejected with only "Must be a number" (#174).
The operator had typed a number and could not tell what the grid expected.
The message now carries an example in the grid's own format: `Must be a
number, like 1,234.5` in `en`, `Muss eine Zahl sein, z. B. 1.234,5` in `de`.
The example follows the column's `decimals` (`1,234` for `decimals: 0`).
`config.labels.errNumber` takes the new `{example}` placeholder; an
override without it keeps its text unchanged.

### Fixed: Rich Text Editor image size cap and URL policy skipped for pasted HTML and bound content
`config.maxImageKb` and the image URL policy only applied to the toolbar and
to pasted image files (#137). Pasted HTML or `data.content` could carry a
multi-MB `data:image/...` or a source outside the policy, and Save then stored
it for every session. The editor now checks every image when it parses a
document and again when it renders one. An image that fails is dropped. The
toolbar's URL field and image library get the same size cap. Bound content
that already holds such an image loads without it and is not marked dirty.
The stored document only changes when the operator next saves.

### Fixed: Rich Text Editor rejected over-limit multi-paragraph pastes
With `config.charLimit` set, pasting several paragraphs that went over the
limit usually inserted nothing (#168). For example, with a limit of 5, pasting
`abcdef` and `g` into an empty editor did nothing. The trim only shortened
the last pasted paragraph, so the paste stayed over the limit and was
rejected. The editor now trims from the end of the paste back through earlier
paragraphs, a whole character (emoji included) at a time, and removes a
trailing pasted image when needed. The paste is cut to fit the limit instead
of dropped. Text outside the paste is never trimmed.

### Fixed: Calendar and Timeline treated any event id containing `::` as a recurring occurrence
Occurrence-ness was read from the id: anything with `::` counted as
`<seriesId>::<date>` (#143). A plain event with an id such as `WO::1234` got
the occurrence badge, and dragging it fired `scope: "occurrence"` with
`seriesId: "WO"` and `occurrenceDate: "1234"`, so the reference scripts added
an override and an EXDATE to a series that does not exist. A series whose own
id contains `::` got a wrong `seriesId` for every occurrence. Expanded
occurrences are now marked when the series is expanded, so any id works for
plain events and series. Occurrence ids keep the `<seriesId>::<date>` form,
and the `onChange` and `onEventClick` payloads are unchanged.

### Fixed: recurring events that start before the visible window were missing
A recurring occurrence was only drawn when it started inside the window, so a
daily 22:00 to 06:00 night shift showed nothing on Monday 00:00 to 06:00 in a
week that starts on Monday, and a weekly Saturday 08:00 to Monday 08:00 event
did not show on Monday at all (#142). Non-recurring events of the same shape
were fine. The Calendar and the Resource Timeline now keep every occurrence
that overlaps the window, wherever it starts.

### Fixed: Date/Time Range Picker read "now" in the browser zone, not `config.timezone`
Realtime windows and presets took the browser's clock, but the outputs read
those times in `config.timezone` (#139). With a Brussels browser and
`America/Chicago`, "Last 1 hour" at 13:00 UTC selected 14:00 to 15:00, and
`endEpochMs` was 7 hours in the future. "Today", "This week" and the other
calendar presets, the `disableDates` past/future bound and the today
highlight had the same problem near midnight. All of them now read the
current time in `config.timezone` (browser-local when it is blank), so the
same example selects 07:00 to 08:00 and ends now. Rolling hour windows count
real elapsed time across a DST change.

### Fixed: Date/Time Range Picker rolling ranges overflowed month ends and drifted across DST
A rolling month from a day the target month lacks ran into the next month
(#140): "Last 1 month" from March 31 started on March 3, and "Next 1 month"
from January 31 ended on March 3. It now stops on the target month's last
day (February 28, or 29 in a leap year). Days and weeks were counted as
24-hour blocks, so "Last 7 days" at 10:00 on October 27 in Brussels started
at 11:00 on October 20, because the clocks went back in between. Days and
weeks now step calendar days and keep the wall time (10:00 on October 20).
Hours still count elapsed time.

### Fixed: Color Picker hsl and rgba values changed the picked colour
In `hsl` format the picker wrote whole numbers, which parse back to a
different colour for most picks: the default swatch `#12b886` became
`hsl(162, 82%, 40%)`, which reads as `#12ba87`, so `onChange.hex` and
`output.hex` disagreed (#154). Alpha in `rgba()`/`hsla()` was rounded to two
decimals and shifted 155 of the 256 possible values. `hsl()` now carries one
decimal (`hsl(161.9, 82.2%, 39.6%)`) and alpha three (`0.502`), which keeps
every 8-bit colour and alpha exactly. `onChange`, `output.*` and the recent
row are now built from the written value, so they always agree. Also,
releasing a drag on a grey or black no longer snaps the hue slider to red.

### Changed: faster timezone handling; smoother Calendar drags
With `config.timezone` set, every time conversion built a new date formatter,
and the Calendar re-converted all its events on every pointer move of a drag,
so drags stuttered on large calendars (#145). Formatters are now built once
per timezone, and the Calendar only rebuilds its event list when the events,
the visible window, the timezone or the hidden categories change. On 2000
events in `America/Chicago`, building the list went from about 90 ms to 8 ms,
and a drag no longer rebuilds it at all. All components that take a
`config.timezone` share the faster conversion.

### Fixed: Resource Timeline snapped to a UTC grid instead of the display zone
Drag, resize and click-to-create rounded times on a grid counted from UTC
midnight, so the result missed the clock of `config.timezone` (#138). In
`Asia/Kolkata` at week zoom, 10:10 snapped to 10:30. In Brussels with
`snapMinutes: 120`, 06:10 snapped to 07:00, and with 1440 to 01:00. Snapping
now counts whole steps from midnight in the display zone (browser-local when
empty). On DST days the result stays on that wall-clock grid: a 2 h step on
the 23 h or 25 h day still gives 10:00, and the repeated hour snaps within its
own occurrence. Moving a bar with a large snap across a DST change now keeps
its time of day (a day-snapped 06:00 shift stays 06:00, not 07:00).

### Fixed: times in the spring-forward gap emitted an hour off
A wall time that does not exist because the clocks jump forward (02:30 on
2026-03-29 in Brussels, or 2026-03-08 in New York) gave an ISO string and an
epoch value one hour apart (#144). The Date/Time Range Picker's
`startDateTime` disagreed with `startEpochMs`, and the Calendar wrote back a
time an hour away from the one it then showed. The ISO string is now built
from the resolved instant, so both name the same moment (03:30+02:00 in the
Brussels example).

### Fixed: On-Screen Keyboard placeholder was always English; numpad `onCommit.isValid` was always true
`config.placeholder` had the schema default "Tap to enter…", so every view
carried the English text and non-English sessions showed it too (#153). The
default is gone and the placeholder now comes from the keyboard label pack
for `config.locale` (all seven languages), like the other keyboard labels. A
set `config.placeholder` still wins, and views that still hold the old
English default get the locale text. Also, the numpad's `onCommit.isValid`
was checked after clamping, so it was `true` even when the operator typed a
number outside `[min, max]`. It now reports whether the typed number was in
range; `value` is still the clamped number.

### Fixed: On-Screen Keyboard numpad with `liveUpdate` kept only the last digit
With `config.liveUpdate`, each key wrote `value.value`, the keyboard saw the
bound value change and threw its draft away, so the next key started a new
entry: typing `1`, `2` gave 2 and `1.5` could not be entered (#151). The
keyboard now remembers what it wrote live and keeps the draft when that value
comes back. With `enforceRange`, a number outside `[min, max]` is no longer
written while typing: it used to be clamped, so typing `15` with min 10 wrote
10 on the first key and wiped the entry. The bound value now only ever holds a
number the operator typed, the out-of-range badge shows meanwhile, and Enter
still clamps.

### Fixed: Calendar multi-day background events only showed on their first day
A background event spanning midnight, such as a maintenance window from
20:00 one day to 06:00 two days later, drew only 20:00 to 24:00 on its first
day and nothing after (#146). The band now covers every day the event
crosses in the week and day views, clamped to `dayStartHour`..`dayEndHour`
like any other event.

### Fixed: Calendar move or resize jumped an event that ran past the visible hours
Dragging an event that extends beyond `dayStartHour`..`dayEndHour` clamped
its real times to the visible window (#147). With hours 06 to 18, moving a
17:00 to 20:00 event down 15 minutes landed it at 15:00 to 18:00, and
stretching its end by 15 minutes cut it to 18:00. The drag now shifts the
real start and end (17:15 to 20:15, and an end of 20:15), and `onChange`
carries those times. Only the ghost is clipped to the grid; its label shows
the real times. An edge still stays within its day and at least one slot of
the event stays on the grid.

### Fixed: Code Editor ignored runtime changes to `config.enabled` and `mode`
Binding `config.enabled` (to a permission, say) disabled the toolbar but left
the document editable, and edits still marked it dirty. The other way round,
an editor that mounted disabled stayed read-only until it was remounted
(#135). Changing `config.enabled` or `config.mode` now switches the editor
between editable and read-only in place, keeping the undo history and cursor.

### Fixed: Rich Text and Code Editor lost typing done right after Save
If the operator kept typing after pressing Save, the author's write-back
marked the editor clean anyway: Save/Discard disappeared, `output.isDirty`
went false, and the next change to the bound document replaced the unsaved
text (#134). When a save lands, the editor now only turns clean if it still
holds what was saved. Otherwise it stays dirty and keeps the typing.

### Fixed: Data Grid sent a stale pending edit with a new record that reused the id
A pending edit stayed while its row was missing from `data.rows`. When a
different record later arrived with the same id, the old value showed in its
cell and, in cell mode, was sent in `onCellEdit`'s `row` with that record's
next edit, so a write-back that persists the whole row stored it (#216). A
pending edit is now dropped once its row leaves `data.rows`. In batch mode
this means an unsaved edit no longer comes back if its row disappears and
returns before Save, for example a polling query that briefly filters it out.
Save already skipped edits whose row was gone.

### Fixed: Resource Timeline and Calendar showed two tooltips on event hover
Hovering an event showed the component's detail popover and then, a moment
later, the browser's native tooltip (from the bar's `title` attribute) on
top of it, covering the more useful popover (#205). Event bars and chips in
the Resource Timeline and the Calendar's week/day and month views no longer
carry a `title`; the popover already shows the title, and screen readers
keep it through the bar's accessible name. `meta.tooltip.enabled` was never
involved: that is Perspective's own component tooltip.

### Fixed: Data Grid edits landing on the wrong row or field
Four ways an edit could be written to the wrong place, all without an error:
- With a pinned column that isn't first in `config.columns` (or after
  dragging a column in front of one), editing or pasting into a cell edited
  the column next to it. (#127)
- An editor left open while the binding refreshed committed to whichever row
  had moved into its position. The editor now stays with its row, keeping
  the keyboard focus, and closes if the row or column leaves the view or
  another row takes the same id. (#128)
- In cell mode, `onCellEdit`'s `row` held only that one new value, so
  persisting it undid an earlier edit of the same row that hadn't been
  rebound yet (a two-column paste, or two quick edits). It now carries every
  pending edit of the row. (#129)
- A pending edit only cleared when the rebound value matched it, so a
  write-back that rejected or normalized the value left the old value shown
  and sent again with the row's next edit. It now also clears when the cell's
  bound value changes to anything else: the bound data wins. In batch mode
  this means someone else's change to a cell drops your unsaved edit of that
  cell, instead of Save overwriting it.
- Rows without a `config.idField` value, or sharing one, all answered to the
  same id: clicking one selected all of them and Delete removed all of them.
  Such rows are now read-only, a Shift-range selection skips them, and a grid
  that can select, edit or delete logs a warning. Row ids containing `::` no
  longer confuse the pending-edit bookkeeping. (#130)
- CSV export now lists pinned columns first, as the grid shows them.

### Fixed: Data Grid fired `onCellEdit` twice on Enter or Tab
In cell edit mode, committing an edit with Enter or Tab fired `onCellEdit`
twice with the same payload, so the write-back script ran twice per edit
(double database writes, double audit entries). The commit handed focus back
to the grid, and the editor's blur committed again before the closed editor
had rendered. Batch mode was not affected. The verify project gains a
`/grid-cell` page (cell mode, with a counter of script runs) that the e2e
suite now checks.

## [0.8.0] - 2026-10-06

### Added: toasts from any script with `system.mustry.toast()`
Projects had no built-in way to show a short notification from a script, and
add-on modules that offer one either need a component on every page or only
reach the calling page. `system.mustry.toast(message, title, type, duration,
className, sessionId, pageId)` shows a toast at the top right of the page.
The gateway loads a small separate bundle (`MustryToasts.js`) on every page,
so no component is needed. Without ids it targets the calling page (or every
page of the calling session); gateway-scope scripts pass `sessionId` and
optionally `pageId`. Toasts follow the Perspective theme variables, stack up
to five, pause on hover or keyboard focus, close on `Escape` and are announced to
screen readers. Titles and messages are rendered as text only.

## [0.7.0] - 2026-10-06

### Docs: user manual covers the issue #186 additions
The Resource Timeline chapter now describes the zoom presets down to
millisecond, the custom time window and `config.animations`; the
localisation section mentions `config.weekStart`. The manual ships as the
release PDF, so it had fallen behind the component.

### Fixed: custom-window edge cases on the resource timeline
A `state.windowStart`/`windowEnd` number outside the range a date can hold
(e.g. `1e20`) crashed the component instead of falling back to the zoom
preset; such values are now ignored. A zoom button now also clears a half-set
or invalid window, so a later write to the other edge can no longer switch the
custom window back on over the chosen preset.

### Added: `config.weekStart` accepts every day of the week
The calendar, date/time range picker and the timeline's mini month navigator
only offered `monday` and `sunday` as the first day of the week (issue #186).
All seven days are now valid, e.g. `saturday` for a Saturday-to-Friday week.
The picker's week presets (this week, last week) follow it too. Unknown values
still fall back to `monday`.

### Added: custom time window on the resource timeline
The visible window could only be one of the zoom presets, so a view could not
show, say, one 06:00-14:00 shift or the last 45 seconds of a machine cycle
(issue #186). The new two-way `state.windowStart` / `state.windowEnd` (ISO
instant or epoch ms) override the preset when both are set. Paging moves the
window by its own length, Today and Live keep its phase, and a zoom button
returns to the presets. Unset (the default) keeps the current behaviour.

### Added: `config.animations` on the resource timeline
A new bar or state band fades in the first time its event id appears. On a board
polled every few seconds (a machine-cycle view) each new cycle animated in,
which reads as flashing. `config.animations: false` turns the enter animation
off; the now-line still moves. Defaults to `true`, so existing views are
unchanged.

### Fixed: events faded in on page load and when paging (calendar, timeline)
A bound component mounts before its binding delivers, and a windowed binding
refetches after every page or view change. Both deliveries counted as newly
created events, so every event played the enter animation on page load and
again on each page. The first new ids after mount or a window change are now
treated as loaded data; events created through the component, or added by a
binding later, still animate. The calendar also never registered
`data.recurringEvents` with the animation, so recurring occurrences faded in on
every render; they now animate only when their series is new.

### Tooling: release notes fold each entry into a collapsible block
A release's notes are its whole CHANGELOG section, and with full write-ups per
entry the GitHub Release page ran long. `ops/changelog-notes.py` now wraps each
`###` entry in a `<details>` block titled with its heading, so the page opens
as a list of what changed and each write-up is one click away. Same approach
as the Designer Dark Mode module.

### Docs: contributions no longer require a DCO sign-off
`CONTRIBUTING.md` and the PR template dropped the Developer Certificate of
Origin requirement (`git commit -s`). It was never enforced by CI and was
followed inconsistently; contributions remain licensed under Apache-2.0 as
stated in `CONTRIBUTING.md`.

### Fixed: weekly recurrences with `interval` > 1 split weekends across weeks
A weekly `byweekday` rule grouped its days into Sunday-first weeks, so a
biweekly Sat+Sun on-call series from Sat 2026-09-05 expanded to Sat 5, Sun 13,
Sat 19, Sun 27 instead of Sat 5 + Sun 6, Sat 19 + Sun 20 (calendar and
timeline). Weeks now start on the rule's new optional `rrule.wkst` (0=Sun ..
6=Sat), defaulting to Monday as RFC 5545's `WKST` does, and `count` takes
occurrences in date order within that week. Only rules with `interval` > 1
can expand differently; set `wkst: 0` to keep Sunday-first weeks. The built-in
editors keep a series' `wkst` when it is re-saved (#141).

## [0.6.0] - 2026-09-28

### Added: Ignition Maker Edition support
The gateway hook now declares `isMakerEditionCompatible()`. Before this, a
Maker Edition gateway refused the module at startup with "Not eligible for use
with Ignition Maker Edition" (seen with 0.5.2 on 8.3.9). The SDK default is
`false`, and `isFreeModule()` only covers licensing, so the module has to say
so itself.

### Fixed: Data Grid number cells read `1,234` as 1.234
Number edits and pastes swapped the first comma for a decimal point, so a
thousands separator (Excel's displayed values, or the grid's own formatted
output) committed a value 1000× too small with no warning. Number text is now
read with `config.locale`'s decimal and group separators, grouping must be well
formed, and the separator the locale doesn't use is accepted as a decimal point
only when it can't be a thousands group (`1.5` in `fr` is 1.5; `1.234` is
rejected). The editor's starting draft uses the locale's decimal separator so
an unchanged draft reads back to the same value (#131).

### Fixed: Data Grid mixed number/text sort order depended on input order
The sort comparator compared two numbers numerically and anything else as text,
which is not transitive (`"10" > "9" > "1a"`, yet `"10" < "1a"`). Columns of
part/lot codes re-ordered every time rows rebound. Numbers (and numeric strings)
now sort ahead of all text, and text sorts case-insensitively with natural digit
order (`B7` before `B10`) (#133).

### Fixed: Rich Text Editor `output.charCount` was always 0 without a charLimit
`CharacterCount` was only mounted when `config.charLimit > 0`, so the default
unlimited editor wrote `0`. The count also came from the live draft, so it
disagreed with `plainText` / `wordCount` while dirty. `charCount` is now
derived from `plainText`, matching the other outputs (#136). It uses the same
measure as the typing limit: line breaks between blocks are not counted, so a
document filled to `charLimit` never reports more (#162). Both count
user-perceived characters, so an emoji, flag or ZWJ sequence is 1 instead of
2–11 (#163).

### Fixed: CSV export treated negative numbers as formulas
`csvCell` prefixed a leading apostrophe to any cell starting with `+` or `-`,
including plain numbers like `-5` and `+3.2`. Excel kept the apostrophe, so
grid / calendar / timeline exports loaded deltas and quantities as text. Plain
numbers now skip the formula guard; real formula-looking cells are unchanged.

### Fixed: On-Screen Keyboard email/url symbols missing `_ = + # % ~`
Email and url layouts shared a symbols page that had none of these characters,
so addresses like `john_doe@x.com`, `a+b@x.com`, and query strings with `#` /
`%` / `=` could not be typed. They are now on the shared symbols row (#152).

### Fixed: Branching Diagram upward cross-edges routed diagonally
Connector corridor scanning compared the origin-row column walk to the
target's *row* (`cell.y`). An edge from `(col 0, row 2)` to `(col 4, row 0)`
therefore never advanced past the first empty cell and produced split
`[3.5, 0.5]` — a diagonal through intermediate nodes. Cap the walk with
`cell.x` so the same edge gets `[3.5, 3.5]`, a clean vertical riser (#155).

### Fixed: Admin row-menu aria-labels showed literal `u.username` / `h.name` / `r.name`
User, Holiday, and Roster managers were missing `${}` around the row identifier in
the `moreActionsLabel` template, so every ⋯ button's accessible name was the
literal text. Schedule Manager already interpolated correctly; the other three
now match, and e2e asserts the accessible name includes the real row name.

### Added: Resource Timeline sub-hour zoom presets (#117)
The finest preset was `hour` (8-hour window, 15-minute ticks), which flattens a
machine cycle whose phases last seconds into a stack of slivers. Three presets
below it: **`minute`** (30-minute window, one-minute ticks, 15 s snap),
**`second`** (2-minute window, 5-second ticks labelled `HH:mm:ss`, 1 s snap) and
**`millisecond`** (10-second window, 500 ms ticks labelled `HH:mm:ss.S`, 100 ms
snap). All three are opt-in on the toolbar through the new **`config.zooms`**
list, which picks and orders the zoom buttons (`["millisecond", "second",
"minute", "hour"]` for a cycle-time board; unset keeps hour / day / shift /
week). `state.zoom` accepts every preset regardless, so a binding can drive it.

The narrow windows are the *cheapest* presets to render, not the most
expensive — they contain less data. Measured on the cycle fixture: millisecond
zoom draws 9 bars / 88 grid nodes and a full board layout costs 0.06 ms,
against 1024 bars / 2137 nodes / 0.6 ms at day zoom, with no task over 50 ms
across six seconds of live now-line ticks.

With windows that narrow, "today at 00:00" is the wrong place to land, so the
anchoring rule changed for every sub-day preset: **Today** and follow-now open
the window *containing now*, and a **zoom change keeps now in view when it was
visible** (drilling from a shift into the running cycle lands on the cycle),
else the window containing the previous window's start. At `hour` this means
Today now opens the current 8-hour stride rather than 00:00–08:00.

Also: naive event times accept fractional seconds (`…T14:36:07.250`);
`config.snapMinutes` may be fractional (`0.5` = 30 s, floored at one second);
the hover popover shows seconds when an instant has them; the title and
day-row label of a sub-hour window include its start time; at the sub-hour
presets the now-line refreshes every second regardless of
`config.refreshSeconds` and glides between ticks instead of hopping. New label
keys `zoomSecond` / `zoomMinute` in all seven packs. Live fixture:
`/timeline-cycle` in the verify project.

**Sub-second phases now render at their true width.** The 12 px floor that
keeps a week-zoom job grabbable was drawing a 40 ms phase as a full second, and
the bar's own padding plus accent border re-imposed ~15 px even below it. On a
**read-only** board at the sub-hour presets the floor drops to a 3 px hairline
that sheds both, so width means duration; editable boards keep the grabbable
floor. Emitted instants (`msToZonedIso`) now carry milliseconds when they have
them, which also stops a drag at any zoom from silently truncating the
sub-second part of an event it did not intend to change.

**The built-in editor no longer truncates sub-minute times.** Its Start/End
fields are native `datetime-local` inputs, whose precision follows the value
they are given — so opening a cycle phase to fix its title and saving used to
rewrite `08:00:07.250` to `08:00:00`, silently retiming an event the operator
never meant to move. This predates the fine zooms (any historian-sourced event
with seconds hit it) but was easy to trip once phases lasted milliseconds.
`msToWallInput` now keeps seconds and milliseconds when the instant carries
them, and the inputs get a matching `step`. Whole-minute events are unchanged:
an ordinary shift event still shows the plain hh:mm control, with no seconds
field.

## [0.5.2] - 2026-09-18

### Fixed: Pan & Zoom framed the content in an invented 1600x1200 canvas
`config.contentWidth` / `config.contentHeight` default to `0`, which asks the
component to adopt the size the embedded view reports. A view that never
reports one — a coordinate container in `fixed` mode, for instance — left the
component on a hardcoded 1600x1200 stand-in, so `fit` and `home` resolved
against a canvas that does not exist and the drawing sat in the corner of an
empty sheet. That sheet is the box people saw around the view.

Until a real size is known the viewport now stands in, so `fit` resolves to 1:1
and nothing is framed, and `.mustry-pz-content` drops its background and shadow
while the size is a stand-in (`.mustry-pz-unsized`). Setting the sizes
explicitly is unaffected, and so is auto-sizing once the view does report.

### Tooling: E2E waits on lint
`e2e` now declares `needs: [build, lint]`. Lint and build still run in
parallel, so one round of CI reports both rather than making you fix a lint nit
and wait another ~8 minutes to find a test failure; E2E additionally waits on
lint because it is the expensive job — it boots a real gateway for ~6 minutes —
and there is no sense spending that on a branch that cannot merge. The `needs`
is an economy, not the gate: `Lint` is a required check in the
`main-protection` ruleset, so a lint failure blocks the PR on Lint itself.

### Tooling: ESLint, as its own CI step, over both npm projects
Step 2 of the linting work (#78). A root lint-only workspace (`package.json` +
`eslint.config.js`) runs one rule set over the components in `web/typescript`
**and** the Playwright suite in `e2e/tests` — 183 files. It reports from its own
CI job rather than inside `./gradlew build`: lint takes seconds and needs no
JDK, so it lands independently of the ~2 min build and leaves the local inner
loop alone.

Not type-aware, deliberately: the rule that would justify the project-service
cost is `no-floating-promises`, and the entire codebase contains one
`async`/`await`/`.then`. No Prettier either — there are no formatting
complaints to solve, and adopting it would mean one commit reformatting ~27k
lines.

The rule set was chosen from measurement, not defaults. `recommended` alone
reported 83 problems, 76 of them `no-explicit-any` on prop readers where the
type is load-bearing, and 5 on a deliberate mid-test `require()` idiom — both
switched off with the reasoning recorded in the config, so a future reader can
tell a considered exemption from an inconvenient one. That left five real
findings, all fixed here: three SVG presentation attributes written in HTML
kebab-case rather than JSX camelCase (`stroke-width`, `stroke-linecap`) in the
on-screen keyboard's trigger icon, and two redundant escapes in `dateUtils`
date-offset regexes. Neither changes what renders — React 16 emits byte-identical
markup for both attribute forms (checked against `react-dom/server`), and the
regexes were verified to match identically before and after. What the first one
removes is an `Invalid DOM property` warning React logs in development builds.

### Fixed: the Rich Text Editor's link URL policy was wired to nothing
`richTextController.ts` handed `sanitizeUrl` to TipTap's Link extension via the
`validate` option. `extension-link` only forwards `validate` to
`shouldAutoLink` when that option is unset — and it defaults to a function, so
the forward never happened. The policy was inert: hrefs arriving from bound
`data.content` or a paste, and autolinked text, were all gated by TipTap's own
allowlist, which permits `ftp`, `ftps`, `callto`, `sms`, `cid` and `xmpp` on
top of the `http`/`https`/`mailto`/`tel` we document. Not a script-execution
hole — `javascript:` and `vbscript:` are refused by that default too — but the
narrower policy we advertise was never actually applied. Now passed as
`isAllowedUri`, the gate `parseHTML`, `setLink` and the autolink plugin all
consult. Covered by two e2e tests (pasted markup, and typed autolink), each
confirmed to fail against the old wiring; the pure-logic suite can't reach
this, having no DOM to mount TipTap in.

### Docs: correct three stale claims
`CLAUDE.md` is loaded into context at the start of every session, so a wrong
number there gets read as fact on every task. It said **nine** components
(there are fourteen — the Branching Diagram and the four admin managers
postdate that sentence) and put the e2e suite at **18 tests** (it is 96,
across 17 spec files; "18" looks like a stale file count that was never a test
count). The component list is now complete, and the test count is dropped
rather than corrected — it would only go stale again on the next spec.

`docs/branching-component-migration-plan.md` still opened with "Status
(2026-08-04): PLANNING — nothing migrated", which is the answer someone gets
when they open it to ask whether the work ever happened. Restated in the shape
`docs/admin-components-plan.md` uses: built and shipping, plan kept for its
rationale, deviations listed — the layout algorithm the plan called "the real
asset" is in fact the one piece that did not survive the port (#39 replaced
BFS + forward-push with a layered Sugiyama-style pass), against an edge model
(#31, #40) and a no-pan/zoom decision (#37) that the plan never anticipated.

### Tooling: the unused-code gate now guards itself
The gate added below rests on config that nothing asserted: if
`web/tsconfig.json` lost the two flags, or `tsconfig.test.json` stopped
extending it, the gate would switch off **silently** — no test fails, dead code
just starts compiling again. `web/typescript/__tests__/buildGate.test.ts` now
asserts both. Verified against the regressions it claims to catch: dropping a
flag, flattening `tsconfig.test.json` so it no longer extends, and re-disabling
a flag in the test config each turn it red. The third leg — `ts-loader` running
without `transpileOnly` — can't be read off a JSON file and stays a review
concern. Part of #78.

### Tooling: the build now fails on unused locals and parameters
`tsc --strict` does not flag dead references, and nothing else was watching, so
they accumulated — eight unused type imports had stacked up in
`DateTimeRangePicker.tsx` alone. `web/tsconfig.json` now sets `noUnusedLocals`
and `noUnusedParameters`, and the thirteen findings that surfaced are cleared.
No new dependency: `tsconfig.test.json` extends the same config, so ts-jest
enforces it under `./gradlew build` and ts-loader enforces it in the webpack
build. Every removal is inert — stale imports of `findRoot` and
`normalizeRoster` (both functions still live and tested), type imports the
picker no longer references, an unused `const` in the pan/zoom glide loop, an
unread `prevProps` on `DataGrid.componentDidUpdate`, and a positional `g` that
becomes `_g` in `ScheduleManager`. First step of the linting work tracked on
#78; ESLint itself is not in here.

### Docs: composing the Branching Diagram with Pan & Zoom
The Branching Diagram deliberately has no pan/zoom of its own — the supported
way to navigate a large tree is to wrap it in a Pan & Zoom View. README now
documents that pattern, along with the three things that decide whether it
works: the inner view must hold *only* the diagram (Pan & Zoom measures the
whole embedded view), it must be sized so the tree fits — otherwise the diagram
grows its own scrollbars inside the wrapper and you get two nested ways to move
the same picture — and parallel branches need distinct `category` values,
because category is the row and the layer is the column, so two nodes sharing a
cell are drawn on top of each other. Added a worked reference at
`/branching-panzoom` in the verify project (`BranchingPanZoom` wrapping a
20-node `BranchingCanvas`) and e2e coverage asserting the tree fits without
internal scrollbars, that no two nodes overlap, and that node clicks still
select through the wrapper. Sizing the canvas view stays manual for now;
native auto-size-to-content remains open on #37.

### Fixed: the module now actually ships as free
`build.gradle.kts` never set `freeModule`, and the Ignition module plugin
defaults it to `false` — so every release up to and including 0.5.0 packaged a
`module.xml` saying `<freeModule>false</freeModule>`, opting the module into
Ignition's trial/activation flow. Nothing in the code responded to it: the
gateway hook takes a `LicenseState` and ignores it, so there was no feature
gate and no trial-expiry handling. That contradicted what we tell users in
three places — the README ("no trial, activation, or fees"), `license.html` §1
("there is no trial period, activation, per-seat, or per-gateway fee"), and the
0.5.0 notes below, which already claimed `isFreeModule` = true. The build now
sets `freeModule.set(true)` explicitly, with a comment saying why, so the
packaged artifact matches the licence the user accepts at install time. The
EULA is unaffected — it ships via the `<license>` element and is still shown
and required at install.

### Security
Resolved all 46 open Dependabot alerts (23 high / 22 moderate / 1 low), all of
them transitive npm dependencies in `web/package-lock.json`. Added an
`overrides` block to `web/package.json` forcing patched versions (axios,
lodash, js-yaml, fast-uri, postcss, immutable, brace-expansion,
serialize-javascript, @babel/runtime, trim) and refreshed the lockfile —
`npm audit` is clean. Only one alert touched the shipped bundle (`trim`,
ReDoS, via `react-markdown` → `remark-parse`); the rest are build/test
tooling or dependencies of `@inductiveautomation/perspective-client`, which
is a webpack external and never bundled. The build's pinned Node moved
18.20.4 → 22.23.2 LTS (Node 18 is EOL; serialize-javascript 7 needs the
Web Crypto global from Node 19+).

## [0.5.0] - 2026-08-10

### Open-source: Apache-2.0 + public repository
The project is now **open-source under the Apache-2.0 License** and public on
GitHub (`Mustry-Solutions/mustry-perspective-component-module`). The module is
free (`isFreeModule` = true), so source and binary are both open. The
install-time notice (`license.html`) was rewritten to align with Apache-2.0
(dropping the old no-redistribute / no-reverse-engineer clauses) and finalized:
legal entity **Mustry Solutions BV** (BE 0790.722.422), professional/business
use, sharpened safety-critical language (not certified for safety-instrumented
/ life-safety functions), "to the maximum extent permitted by applicable law"
and non-excludable-liability carve-outs, and a no-data-collection statement.
Added **`THIRD-PARTY-NOTICES.md`** listing the ~222 bundled open-source
components and their licenses (mostly MIT/BSD/ISC). Added community-health
files (CONTRIBUTING with a DCO flow,
CODE_OF_CONDUCT, SECURITY, issue/PR templates, CODEOWNERS), README badges and
a "Licensing & support" section, Dependabot config (minor/patch + security;
majors taken deliberately), and least-privilege CI permissions.

### Documentation
Refreshed the user manual (§ Branching) and code comments to match the current
layered layout and feature set (arrows, orientation, edge styling, markdown
info card, `output.warnings`); fixed stale identity/links.

### Dependencies
Gradle 8→9 (verified: signed build + e2e pass); GitHub Actions bumped
(checkout/setup-java/cache/upload-artifact); `@inductiveautomation/perspective-client`
2.3.7→2.3.8 and other npm minor/patch updates.

### Branching Diagram: richer edge model (per-edge colour / style / width)
`data.edgeLabels` entries now carry optional **`color`**, **`style`**
(`solid`/`dashed`/`dotted`) and **`width`** alongside `label` — so an edge
can be, say, a dashed red fallback branch instead of inheriting the source
node's colour and the global `config.lineWidth`. Purely additive (existing
`{from, to, label}` entries are unchanged; no override = the old defaults),
so it passes the additive-only schema guard. Each connector SVG also gains a
`data-edge="<from>-<to>"` attribute for targeting. Demo `/branching-labels`
now colours/dashes its branches; +1 e2e.

### Branching Diagram: layered layout (replaces BFS + forward-push)
The layout is now **layered/Sugiyama-style**: a DFS cycle-break classifies
back-edges, then **longest-path layer assignment** sets each node's column.
The original BFS pushed a re-referenced node and its whole subtree right to
keep every arrow pointing forward — a single rework loop inflated the graph
(a long empty connector, nodes clustered far right). Longest-path keeps the
layers compact and draws the loop as a backward connector (which already
routes clear of intervening nodes). Same data contract and category→row
model; only the column assignment changed. This is a deliberate divergence
from the ported original (whose loop handling stays as-is). +1 jest case
(a loop no longer inflates `maxX`); the existing demos render more compactly.

## [0.4.0] - 2026-08-05

### Branching Diagram (new component — migrated from ignition-mustry-ui)
Fourteenth component: `mustrysolutions.perspective.display.branching` — a
left-to-right decision-tree / flow-path renderer, the one real component
in the ignition-mustry-ui repo, absorbed per
`docs/branching-component-migration-plan.md` (M0+M1 in one pass). Flat
`data.nodes` in (id/name/category/nextId/colour/icon/tooltip); pure BFS
layout — one column per depth, one row per category rank, re-referenced
nodes pushed forward with their subtree so arrows always point right —
with corridor-aware SVG connector routing, width-responsive column
spacing, Ignition icons, hover info cards, an inferred root
(`output.hasRoot`) and empty-state labels. Clicking a node writes
`state.selectedNode` (two-way highlight) and fires `onNodeClick
{id, name, category}`. Ported to house standards: the ~250-line layout
extracted pure into `branchingLogic.ts` (12 jest cases — the source had
zero tests), React 16 class shell, all CSS namespaced `mustry-branch-*`
with `--brn-*` theme vars (source used unprefixed globals like `.node`),
sectioned config/data/state/output schema fixing the source's drift
(phantom `rootId`, undeclared `nodeBorderWidth`), 7-language labels.
A follow-up parity sweep against the source's shipped stylesheet and
README screenshot aligned the look 1:1: nodes CENTRE on their grid
points (connectors pass through disc centres), the label-halo pill
(padding/radius/config.backgroundColor) is back, names are absolutely
centred with the 200px cap, the info card is position:fixed, stays open
while hovered, and renders MARKDOWN again (react-markdown@4 — the
React-16-compatible major, replacing the source's React-18-only v9),
z-index layering and the original defaults (nodeSize 20, offsets 50)
restored. Two deliberate fixes over the source: the label overhang left
of the first column is reserved inside the scroll area (the source let it
spill via overflow: visible; this port scrolls, which would have clipped
it), and the info card gets width: max-content (the source's card shrank
to the ~40px node wrapper — a transformed ancestor is the containing
block for position: fixed — wrapping one word per line). Demo at `/branching`
(seeded production flow with a rework loop exercising duplicate
forwarding); 3 e2e tests. The source repo should now be archived.

A follow-up enhancement pass added three things, verified by loading BOTH
components (the original module built and installed alongside) on one view:
- **Backward/loop connector fix.** The source's split-routing only handled
  forward edges; an edge whose origin sits in a LATER column than its
  target (the QA→Rework rework loop) computed a negative-width SVG that,
  under `overflow: visible`, painted a stray diagonal + stub. The
  five-segment routing is now a pure, node-tested `computeConnector`
  (min/max box so width is never negative; backward edges re-routed
  through the column midpoint). The original still shows the artifact; the
  new component no longer does.
- **`config.showArrows`** (default off) — an arrowhead at each connector's
  target, trimmed to the disc edge and auto-oriented, so flow direction
  and loops read at a glance.
- **`config.orientation`** `horizontal` (default) / `vertical` — vertical
  lays depth top-to-bottom, category across; label overhang is reserved on
  the cross axis so first-column labels don't clip. Widen `config.yOffset`
  in vertical mode so horizontal labels don't collide.
Demos at `/branching-arrows` and `/branching-vertical`; +4 jest connector
cases and +3 e2e tests.

**Validation feedback** (additive, revertible). When a dataset can't fully
draw, the reason is surfaced instead of a blank canvas: the empty state
distinguishes no-nodes / cycle (no entry point) / generic no-root, and a
new `output.warnings` (string[]) lists machine-readable issues — no edges,
a cycle, edges to unknown ids, and nodes unreachable from the root (which
the BFS layout silently drops). New `config.labels.cyclic` (7 languages);
pure `diagnose()` with 5 jest cases; demo at `/branching-cycle`; +1 e2e.

**Edge labels** (additive, revertible). Optional `data.edgeLabels`
(`[{from, to, label}]`) tags connectors — Yes/No on a decision branch —
matched to existing edges by endpoint ids; edges without an entry stay
bare, so it's inert unless you supply labels. Rendered as a small chip on
the connector mid-point. Demo at `/branching-labels` (a decision tree);
+1 e2e.

**Loop routing + arrow polish.** Backward/loop connectors now rise close to
the TARGET instead of at the midpoint — the midpoint often landed on an
intermediate node (the rework loop visibly crossed the QA node); rising near
the target keeps the run clear of it. Arrowheads gained a halo-clearance
trim (the node's pill halo, above the connector layer, was covering the tip)
so they sit at the halo edge on the approach axis. +1 jest case.


### BREAKING: full identity rename — "Mustry Perspective Components"
The module sheds the Ingots working name before any real deployments
freeze its identifiers (the sanctioned pre-1.0 window):
- Repo: `mustry-perspective-component-module` (was `mustry-ingots`).
- Module id: `com.mustrysolutions.perspective.components` (was
  `com.mustrysolutions.ingots`) — **a gateway sees this as a different
  module**: uninstall the old one, install the new; there is no in-place
  upgrade across the rename.
- Component ids: `mustrysolutions.perspective.<family>.<name>` (was
  `mustrysolutions.ingots.…`) — **views built against the old ids must be
  re-created** (or their JSON search-replaced). The verify project is
  migrated in this commit and serves as the reference.
- Display name "Mustry Perspective Components", modl
  `Mustry-Perspective-Components.modl`, Java packages/hook classes renamed
  to match. The web bundle name (`MustryComponents.js`), URL alias
  (`mustry-components`) and CSS prefixes (`mustry-*`) were already
  brand-level and are unchanged.


### Distribution: EULA in the module + branded user manual
The .modl now carries `license.html` (staged into the module content and
referenced from module.xml — the gateway shows it at install time and
requires acceptance; pattern proven in the AMQP/observability modules).
The ops toolkit seeds acceptance unattended via the CRC32 of license.html
(`licenseAgreementHash` in modules.json), so `ops/e2e.sh --fresh` and CI
keep working headlessly. NOTE: the EULA text is a first draft modeled on
the observability module's — review before any public distribution.
Releases now also attach a branded **user-manual PDF** built from
`docs/user_manual.md` by `scripts/build_manual_pdf.sh` (Mustry fonts,
generated cover, footer stamping — pipeline ported from the observability
module), with real component screenshots in `docs/images/`.


### Admin family: per-row ⋯ menu with Duplicate
Every admin rail row gains a ⋯ menu — hover-revealed for mouse users and
ALWAYS visible on the selected row so touch users reach it with one tap
(hover-only affordances don't exist on touch, which is why bare hover
delete icons were rejected). It holds **Duplicate** (enters the existing
create flow prefilled from the source — "Day Shift (copy)", or
"jdoe-copy" dash-style for usernames — so Save fires the usual
isNew: true event and NO new events were needed) and **Delete**
(two-step confirm inside the menu, works on any row without selecting
it; deleting the selected row clears the selection). Duplicating a user
copies roles/schedule/contacts/adjustments but never the password;
duplicating an alternating schedule copies week A. Gated by the existing
allowCreate (duplicate) / allowDelete (delete) flags. New shared
RowMenu + labels (7 languages, `moreActions`/`duplicate` override keys
across all four components).


## [0.3.0] - 2026-07-23

### Admin family: layout stability pass
No more layout jumps when interacting with the admin components (user
feedback: the schedule header shoved everything around when buttons
appeared). Three mechanisms, applied family-wide:
- The Save/Discard commit tail now RESERVES its space while the draft is
  clean (rendered invisible and inert via a new CommitControls
  `reserveSpace` opt-in — the rich-text/code toolbars keep their
  historical pop-in), so going dirty no longer reflows the header.
- Two-step delete buttons (and the Manage-roles toggle) render BOTH
  labels stacked with the inactive one invisible (shared ConfirmButton),
  so arming "Delete" → "Confirm delete?" can't change the button's width.
- Validation errors float as absolutely-positioned chips below their
  anchor instead of reflowing siblings (name/username/date/role/
  adjustment errors alike).
Verified by pixel measurement: the schedule header's Delete button, week
grid and preview strip hold identical coordinates across clean → dirty →
armed-confirm → restored; the users form holds position when an
adjustment error appears.
Follow-up structural pass (same release): actions moved out of the
headers entirely into a shared **footer action bar** (hairline top,
destructive Delete on the left, the reserved Save cluster on the right,
pinned to the pane's bottom) — headers are identity-only and never fight
buttons for width again. Forms got readability caps (users 640px,
holiday 420px) and hairlined section headings.

### User Manager: availability adjustments
The detail form gains an "Availability adjustments" section editing the
per-user schedule overrides Ignition already models (vacation = available
false, extra cover = available true): from/until instants
(datetime-local, wire format 'YYYY-MM-DD HH:mm'), note, add/remove rows.
Blank rows drop on save; partially filled or inverted rows BLOCK save
('adjustmentInvalid' in output.validationErrors). Rides in the existing
onUserSave payload (user.scheduleAdjustments, rebuilt wholesale via
system.user.createScheduleAdjustment — see the /users reference script,
which also documents that the ScheduleAdjustment bean's getter names
vary, hence the defensive accessors). e2e covers the full round-trip
incl. validation blocking.

### Holiday Manager (new component — admin family #4)
Thirteenth component: `mustrysolutions.ingots.admin.holidaymanager` — the
missing quarter of the schedule story: schedules can "observe holidays"
but nothing in the runtime showed or edited which dates those are. A rail
sorted by NEXT occurrence (annual repeats compute their next date, Feb-29
observes Feb 28 off-leap-years, past one-offs sink and dim) + a small
detail form (name/date/repeat) with strict calendar-checked date
validation (no silent Feb-31→March rollover). All the family patterns:
create/rename/delete with validation, draft discipline,
`onHolidaySave {holiday, isNew, oldName?}` / `onHolidayDelete {name}`
persisted via `system.user.addHoliday/editHoliday/removeHoliday`,
`output.count/isDirty/validationErrors`, 7-language labels, `--adm-*`
theming. Demo at `/holidays` (real persistence, seeded demo holidays);
the Admin Console gains a fourth tab. 13 pure-logic jest cases + 3 e2e
tests incl. a create→rename→delete lifecycle.

### Admin Console demo view (composition recipe)
The verify project gains `/admin`: the three admin components composed in a
NATIVE tab container — the intended pattern instead of a merged
mega-component (tabs and page security are the platform's job; per-tab
capability flags do the "what do you want to use" part). Each tab is the
same live component + reference scripts as its standalone demo, sharing one
refresh tick. Documented in the README ("Composing an Admin Console");
smoke-tested end-to-end. NOTE for view authors: tab-container children
require `position: {tabIndex: N}` — without it only the first child renders.

### User Manager: role-catalog management (opt-in)
`config.allowRoleManagement` (default off) adds a manage mode to the Roles
section: add, inline-rename and two-step-delete roles in the user source's
catalog, firing `onRoleSave {name, oldName?}` / `onRoleDelete {name}`
immediately (persist via `system.user.addRole/editRole/removeRole`).
Renames keep user assignments (the source stores role ids); the UI warns
that security policies reference roles BY NAME. Folded into the User
Manager rather than a separate component — Ignition roles are flat
strings, and role gaps are noticed while assigning them. The `/users`
demo persists for real (and refuses to delete 'Administrator'); e2e
covers add → assign → rename-keeps-assignment → delete.

### User Manager (new component — the admin family is complete)
Twelfth component: `mustrysolutions.ingots.admin.usermanager` — Vision's
User Management for Perspective, closing out the admin family. A filterable
user rail + a detail form editing names, schedule (dropdown), language,
notes, role chips and contact-info rows, all against the flat PyUser mirror
(`data.users`, bound via `system.user.getUsers()`; role/schedule catalogs
bound alongside). Passwords are OPT-IN and payload-only:
`config.allowPasswordChange` (default off) stages a password that travels
only in the `onUserSave {user, isNew, password?}` event — never through
props, state or output — and the docs say loudly to put the component
behind security levels + TLS first. Create/delete flows with username
validation (`onUserDelete {username}`); AD/LDAP sources degrade to a
viewer via `config.editable: false`. The `/users` demo persists for real
(roles/contacts rebuilt wholesale, delete-admin refused, complexity policy
respected). `output.count/isDirty/validationErrors`, 7-language labels,
shared `--adm-*` theming. 7 pure-logic jest suites' worth of draft ops + 5
e2e tests incl. a create-with-password→edit→delete lifecycle.

### Roster Manager (new component — second of the admin family)
Eleventh component: `mustrysolutions.ingots.admin.rostermanager` — a runtime
UI over the gateway's alarm-notification rosters (Vision's Roster
Management; Perspective has nothing). A roster is the ORDERED escalation
sequence alarm pipelines walk, so the UI treats order as the point: rows
carry "Contact N" ordinals and reorder by dragging a grip; a typeahead
picker over the bound `data.availableUsers` directory appends users; rows
resolve names/contact points and warn when a user has NO contact info (the
real failure mode). Create/delete flows with name validation; draft-only
edits with the shared Save/Discard tail. Controlled: `system.roster` is
append-only — no reorder primitive — so `onRosterSave {name, users, isNew}`
carries the full desired order and the author's script reconciles
(createRoster → removeUsers → addUsers); `onRosterDelete {name}`. The
`/roster` demo persists for real and seeds a small demo directory
(including a contact-less user to show the warning).
`output.count/isDirty/validationErrors`, 7-language labels, shared
`--adm-*` theming (now a SCSS mixin used by the whole family). 14 new
pure-logic jest cases + 4 e2e tests incl. a create→persist→delete
lifecycle and a reorder-persist round-trip.

### Schedule Manager (new component — first of the admin family)
Tenth component: `mustrysolutions.ingots.admin.schedulemanager` — a runtime
UI over the gateway's user schedules, the highest-vote component-shaped gap
on the Ideas portal ("Perspective - Admin Components", 102 votes since 2019,
no native commitment; only copy-in Exchange view templates exist). Vision has
Schedule Management; Perspective has nothing. Master-detail: schedule list
with live active-now dots + a 7-day week grid where availability is
**painted** — drag empty space to add a range (snapped), drag block edges to
resize, click a block to remove; a red now-line marks the current time and a
preview strip answers "active now? until when?" (`output.isActiveNow`, 30s
tick, midnight-continuity and weekly wrap handled). Name/description/flags
edit inline; `+ New schedule` creates from a blank draft; Delete asks twice.
Controlled: `data.schedules` is a flat mirror of Ignition's
BasicScheduleModel beans (bind via `system.user.getSchedules()`), edits stay
draft-only until Save fires `onScheduleSave {schedule, isNew, oldName?}` /
`onScheduleDelete {name}` and the author's script persists via
`system.user.*` — the `/schedule` demo ships reference scripts incl. the
rename add-then-remove reconcile. `output.count/isDirty/validationErrors`,
name validation, 7-language labels, `--adm-*` family theming. Alternating
A/B schedules deliberately render week A read-only pre-1.0 (unverified bean
layout). All range/availability/transition/paint math pure + node-tested.
Demo at `/schedule`; 7 e2e tests (incl. a full create→rename→delete
lifecycle against the live gateway) + 72 pure-logic jest cases. Family plan
in `docs/admin-components-plan.md`.

### On-Screen Keyboard (new component)
Ninth component: `mustrysolutions.ingots.input.keyboard` — a touch keyboard for
the runtime, the gap Perspective leaves to the OS keyboard (Windows
TabTip / Linux Squeekboard), which breaks in Perspective Browser/mobile
and causes the "double-keyboard" problem; the Exchange only offers view
templates that can't stop the OS keyboard. Its value display is a `<div>`,
not an `<input>`, so tapping it never raises the OS keyboard — the actual
fix, not a workaround. Two families sharing one controlled shell: a
**numeric keypad** (`layout: numpad`, editing value.value — min/max clamp
with an out-of-range badge, decimals, units, allowNegative, setpoint-style
fresh entry) and a **QWERTY keyboard** (`layout: text`/`email`/`url`,
editing value.text — one-shot shift, a ?123 symbols layer, maxLength,
@/.com// convenience keys). `mode: inline` or `popover` (a field trigger
that opens a portalled panel; Enter commits + closes, outside-click/Escape
discards). Enter fires `onCommit {value, text, isValid}` (value is a number
or string by layout); live `onChange`; read-only `output.*`
(value/text/isValid/length/draft); 7-language labels, `--kbd-*` theming.
All editing rules pure + node-tested. Demo at `/keyboard`; 8 e2e tests +
26 pure-logic jest cases.

### Color Picker (new component)
Eighth component: `mustrysolutions.ingots.input.colorpicker` — a runtime colour
input, the gap Perspective only fills at design time (the property-editor
selector) and that the Exchange covers only with copy-in views (#112,
#2388, #2691), not a compiled component. HSV area + hue/alpha bars
(continuous drag; hue survives greys/black via a working copy),
hex/rgb/hsl formats switchable at runtime, optional alpha
(`#RRGGBBAA`/`rgba()`), three presentations from `mode` + `showInput`
(full inline panel / swatch+code popover / compact icon button) whose
popover triggers carry a contrast-aware eyedropper glyph so they read as a
control, portalled panel (flips on overflow, outside-click/Escape close,
optional `config.popoverScrim` backdrop), a **bound** swatch palette
(`data.swatches`) + recent-colours row, and an eyedropper (EyeDropper API
where available). Controlled write-back: `value.color` is the bound truth,
a pick fires `onChange` `{value, hex, rgb, hsl, alpha}` and mirrors
read-only `output.*` (hex/rgb/hsl/alpha/isValid); 7-language labels,
`--cp-*` theming. All colour maths is pure + node-tested. Demo at
`/color`; 6 e2e tests + 30 pure-logic jest cases.


## [0.2.0] - 2026-07-18

### Code / JSON Editor (new component)
Seventh component: `mustrysolutions.ingots.input.codeeditor` — CodeMirror-6
editing and read-only viewing of JSON / Python / SQL / XML / plain text
for config-driven apps (an open gap: only a read-only JSON viewer
existed third-party; nothing native through 8.3.8). Live JSON parse
validation (lint gutter + toolbar badge + output.isValid/errorMessage
to gate commit buttons on), Format JSON, folding, search, bracket
matching, undo/redo (bound content history-exempt), the module's
standard controlled save/dirty model (`onSave`), display mode,
7-language labels, `--code-*` theming incl. a CSS-variable syntax
palette. Demo at `/code`; 5 e2e tests + pure-logic jest suite.
Bundle 656K→1.25M minified (~350K gz) — CodeMirror + 4 grammars;
lazy-loading language chunks is the noted follow-up trim.

### Rich Text Editor (new component)
Sixth component: `mustrysolutions.ingots.input.richtexteditor` — true WYSIWYG
editing and safe read-only display of operator instructions/SOPs/notes
(the top remaining validated Perspective gap; research July 2026). Built
on TipTap core (vanilla — Perspective pins React 16, so the editor
mounts imperatively, gesture-controller style). Controlled write-back
(`onSave`), schema-constrained sanitization with URL allowlists,
feature-flagged formatting (headings/lists/links/tables/images/
checklists), interactive display-mode checklists (`onTaskToggle`),
char limit, plainText/wordCount/charCount outputs, 7-language labels,
`--rte-*` theming, print stylesheet. Undo/redo toolbar
buttons (bound content is history-exempt — Ctrl-Z can never blank the
document), an image-library picker fed by bound `data.imageLibrary`
(gateway Image Management paths like `/system/images/...` work
directly), and a `config.fonts` allowlist font picker (display mode
always renders saved fonts). Demo at `/rte` incl. theme toggle; 10 e2e
tests + pure logic jest suites. Bundle grows 245K→656K minified (~180K gz) — first
runtime dependency, trim pass noted for later.

### Build & CI
- The web bundle is now a **production webpack build** by default: minified JS
  + CSS, no source maps (JS 508K → 240K, CSS 68K → 55K, `.modl` ~391K → ~110K).
  `./gradlew build -PwebDev` restores the unminified dev bundle with source maps.
- New **Playwright e2e smoke suite** (`e2e/`, `ops/e2e.sh`): renders every
  component route of the verify project in a real Perspective session — mount,
  key interactions (preset write-back, view switch, group collapse, quick
  filter, 50k-row virtualization, embedded-view click, fly-to), zero console
  errors. Runs in CI on every push/PR.
- **Unattended gateway bring-up** (`ops/e2e.sh --fresh`): headless
  commissioning + module-cert pre-acceptance by merging the dev cert's SHA-1
  into `data/modules.json` — no browser wizard. Used by CI; locally it's also
  the quickest fix for an expired Perspective trial.

### Internal
- **CSS classes namespaced**: every `.cal-`/`.tml-`/`.dg-`/`.pz-`/`.dtrp-`
  class is now `mustry-`-prefixed (845 renames), eliminating collision risk
  with other third-party modules' global styles on a shared Perspective page.
  The documented theming CSS *variables* (`--cal-*`, `--tml-*`, …) are
  unchanged. Class names were never a documented API; anyone who targeted
  them in a project stylesheet must add the `mustry-` prefix.
- **Build modernized**: Gradle 7.6 → 8.14.3 (zero deprecations),
  `io.ia.sdk.modl` 0.4.0 → 0.5.0, node-gradle plugin 3.5.1 → 7.1.0,
  `settings.gradle` → Kotlin DSL (dropping the meaningless root include),
  deprecated `$buildDir` → `layout.buildDirectory`, and the `:web` cross-project
  task mutation removed. The web bundle's double scope declaration resolved:
  `modlImplementation(project(":web"))` in the gateway is the load-bearing one
  (verified: `projectScopes` alone drops the jar from module.xml), so the
  redundant `projectScopes` entry is gone.
- **TypeScript full `strict`** (adds strictFunctionTypes/BindCallApply/
  PropertyInitialization/noImplicitThis over the previous partial flags), plus
  `noImplicitReturns` and target es6 → es2019. Only five errors surfaced — all
  the Perspective `PComponent`/`PlainObject` boundary variance, now explicit
  casts at `getViewComponent()` with the props reducer as the runtime guarantee.
- **One Java component registry** (`comp/Components.ALL`): both hooks iterate a
  single list for register/remove, and descriptor assembly moved into one
  factory — the per-scope hand-maintained lists (and their drift) are gone.
- **Uniform props-schema strictness**: every schema root and section now
  rejects unknown keys (`additionalProperties: false`), matching the picker's
  standard; the resourcetimeline also gained the `style` section the other
  components already declared.
- **God components decomposed** following the calendar's pattern: picker
  (1120→972 + CalendarPane/Presets/Inputs/Trigger), timeline (1019→863 +
  Toolbar/Legend/Track), grid (843→741 + Toolbar/Cells); `labelPacks.ts`
  (789) became a barrel over per-component modules in `shared/labels/`.
- **Shared drag-gesture lifecycle** (`shared/dragGestureController.ts`): the
  calendar and timeline gesture controllers now extend one base owning pointer
  capture, document listeners, the click-vs-drag threshold (incl. the larger
  touch threshold), cancel semantics and commit dispatch — previously
  copy-pasted per component and already drifting (the timeline had re-inlined
  the movement threshold). Controllers keep only their geometry. No behavior
  change; covered by new drag/click e2e tests. Pan & zoom deliberately stays
  separate — its continuous multi-pointer model shares no lifecycle with the
  preview/commit gestures.

Cross-component parity pass: each component's best ideas ported to the others
where they add real value.

### BREAKING — prop sections harmonized (sanctioned pre-1.0, no deployments)
Both display components now follow one sections convention (the picker's
`selection` already embodied it): **`config`** = set-and-forget configuration,
**`data`** = bound content, **`state`** = two-way runtime state (the component
writes user interactions back; everything pre-settable/bindable), **`output`**
= read-only derived values. Moved keys (names unchanged):
- Calendar: `config.view` → `state.view`, `config.followNow` →
  `state.followNow`, `output.hiddenCategories` → `state.hiddenCategories`.
- Timeline: `config.zoom` → `state.zoom`, `config.followNow` →
  `state.followNow`, `config.collapsedGroups` → `state.collapsedGroups`,
  `output.hiddenCategories` → `state.hiddenCategories`.
- `hiddenCategories` is now **genuinely two-way** on both: pre-set or bind it
  to open with categories pre-filtered (it was a read-only output mirror).

### Calendar / Scheduler
- CSV export now includes `data.recurringEvents` (series definitions, deduped
  by id) — previously recurring series were silently missing from exports.
- Recurring occurrences carry the same ↻ marker as the timeline (month chips,
  week/day chips and all-day bars, list view, day popover).
- Both-edge resize in week/day views (timeline parity): a top handle moves the
  start, the bottom handle the end; multi-day segments get their one legal
  handle; handles suppressed on chips too short to also grab-move.
- **Fixed:** resize had no noop guard — a snapped-back resize fired a phantom
  `onChange`. Both edges are now guarded (moves already were).
- New `config.shifts` (`[{label, start: 'HH:mm'}]`): dashed shift-boundary
  lines with gutter labels in week/day views; shared parser in
  `shared/shifts.ts` (timeline can adopt it later). Themeable via
  `--cal-shift-line`.
- `onChange` event schema now documents the recurrence context
  (`scope`/`seriesId`/`occurrenceDate`) the payload already carried.
- **Follow-now live mode** (timeline parity): two-way `config.followNow` +
  toolbar "Live" toggle with pulsing dot; re-anchors on today every
  `refreshSeconds` (else 60s); paused mid-edit/drag; paging or a mini-nav pick
  disarms, Today and view switches do not.
- `output.visibleStartMs` / `visibleEndMs`: the window as DST-correct epoch
  instants (zone-local midnights), for binding `t_stamp` queries directly.
- Hover popover status badge and "All day" text are now localized via the
  label packs (`labels.statusTentative/statusCancelled/statusDone`) — they
  were hardcoded English.
- **Fixed (both display components):** the `emptyMessage` default ("No
  events") is now treated as "unset" and follows the locale packs
  (`labels.noEvents`) — previously a French calendar showed an English badge.
  Any other value overrides; `''` still hides the badge.

### Resource Timeline
- Empty-state badge with context-aware how-to tooltip (calendar parity) +
  `config.emptyMessage`.
- **Follow-now live mode** (ported from the picker's realtime mode): two-way
  `config.followNow` + toolbar "Live" toggle with pulsing dot; re-anchors the
  window so the now-line stays in view (tick = `refreshSeconds`, else 60s);
  paused while editing/dragging; manual paging or a mini-nav pick disarms,
  Today does not. Same Designer-dirty caveat as the picker's realtime mode.
- Resource `color`/`icon` (already in the schema) are now rendered on row
  labels (icon-else-dot, matching the legend).
- `onChange` event schema documents `scope`/`seriesId`/`occurrenceDate`.
- **Fixed:** the toolbar CSV-export icon rendered at zero size (the SVG was
  never given dimensions — calendar parity); surfaced by the first fixture to
  enable `showExport` on a timeline.
- `output.visibleStartMs` / `visibleEndMs`: the window as raw epoch ms, for
  binding `t_stamp` queries directly.
- Hover popover shows a localized status badge (tentative/cancelled/done),
  calendar parity — new `labels.status*` keys in all 7 languages.
- Enter animation on newly-appearing bars/state bands (calendar parity, shared
  `EnterTracker`); never animates mid-drag; respects `prefers-reduced-motion`.
- `config.snapMinutes`: one snap override for drag-move, both resizes,
  drag-create and click-to-create at every zoom (0 = per-zoom default).
- Internal: shift parsing now uses the shared `shared/shifts.ts` module
  (calendar parity, duplicate deleted).
- **Fixed:** with Live armed, a zoom (or timezone) change didn't re-anchor
  until the next tick — at Hour zoom the window could sit up to `refreshSeconds`
  without the now-line, making Live look broken. Zoom/timezone changes now
  re-anchor immediately (calendar gets the same immediate re-anchor on a
  timezone change).
- `config.showMiniNav` (calendar parity): `false` renders a plain title with
  no mini month navigator.
- **Fixed (the real "Live looks dead" bug):** the board scrolls horizontally
  within the window, and arming Live never scrolled the now-line into view —
  a correct window could still show 00:00–14:00 at 20:00. Follow ticks now
  scroll the now-line to ~60% of the viewport whenever it drifts off screen
  (and only then, so manual scrolling isn't fought while it's visible). The
  calendar equivalently re-centres its week/day grid on the now indicator
  while armed when `scrollToNow` is on.

### Date/Time Range Picker
- Popover is now a real dialog: `role="dialog"`, `aria-modal`, localized
  `aria-label` (new `labels.dialogLabel`, all 7 languages), focus moves in on
  open, Tab is trapped, and focus returns to the trigger on close (except
  after an outside click, which keeps focus where the user clicked).

### Data Grid (new component, M0 — `mustrysolutions.ingots.input.datagrid`)
- First cut of the fourth component (custom build, no library — see
  docs/data-grid-plan.md): a read-only virtualized grid. Columns from
  `config.columns` ({field, header, width, pinned, align}); fixed
  `config.rowHeight` (the virtualization contract); frozen columns +
  sticky header via the timeline's one-scroll-container layout; zebra
  rows, hover, per-column alignment, ellipsis + title tooltips; loading
  bar + localized empty badge (7-language `labels.noRows`); `--dg-*`
  theming verified light + dark. ~24 DOM rows regardless of data size
  (2,500-row demo at `/grid`).
- M1 core interactions, all two-way via the grid's `state` section:
  header-click **sorting** (asc/desc/off; type-aware compare, empties last,
  stable), a toolbar **quick filter** (contains across all columns, match
  count, local-draft typing so gateway round-trips never eat keystrokes),
  **row selection** (`config.rowSelect` none/single/multi with Ctrl-toggle +
  Shift-range over the visible order, ids via `config.idField`, count badge),
  and **CSV export of the current view** (filtered + sorted, BOM +
  injection-guarded).
- M1 complete — column layout as two-way `state.columnLayout`: **drag a
  header to reorder**, **drag its edge handle to resize**, **hide/show via
  the toolbar column chooser** (config.columns stays the authoring truth;
  the state layers on top, pre-settable/bindable). **Typed columns**
  (number with locale grouping + fixed decimals, date/datetime localized,
  boolean check/dash) — the quick filter and CSV match the displayed text.
  **Conditional cell styling** (per-column rules: equals / gt / lt /
  contains -> color/background, first match wins).
- **M2 — the editing core** (the reason this component exists; controlled
  like the calendar/timeline — the grid never mutates its own data):
  - Typed cell editors: text, number, date, datetime, and
    **dropdown-in-cell** (`column.options`) — the native Table's most
    hacked-around gap. Boolean columns render a live checkbox.
  - Declarative validation before commit (`required`/`min`/`max`/
    `pattern`/options): invalid drafts show a red editor + localized
    message and never fire; Escape reverts; blur commits-or-reverts.
  - **`onCellEdit`** `{rowId, field, oldValue, newValue, row}` after
    validation; the value overlays optimistically (italic + dot) until
    the author's write-back rebinds `data.rows`. `config.editable`
    master switch + per-column `editable`.
  - **`onRowAdd`** / **`onRowsDelete`** with toolbar buttons
    (`config.allowAdd`/`allowDelete`; delete acts on the selection).
  - **Excel keyboard model**: arrows/PageUp/Down/Home/End move the
    focused cell (auto-scrolled into view), Enter/F2/type-to-edit open
    the editor, Enter/Tab commit + move (Shift-Tab left), all localized
    (8 new label keys x 7 languages).
- **M3 core**: `config.editMode: 'batch'` — commits accumulate (italic +
  dot, "{n} unsaved" badge, read-only `output.dirtyCount`), **Save** fires
  ONE `onBatchSave` {edits, rows}, **Discard** reverts; overlays reconcile
  away when the write-back rebinds matching values (identity checks are
  useless — the reducer rebuilds rows on every prop write). **Excel range
  paste** onto the focused cell (TSV matrix over visible columns, skipping
  non-editable/invalid cells; accumulates in batch, fires per-cell in cell
  mode). **Aggregate footers** (`column.aggregate`: sum/avg/min/max/count)
  over the current view, sticky + locale-formatted; empty cells are absent,
  not zero. Manual checklist: docs/grid-manual-test.md.
- **50k-row claim validated** (`/grid-stress`, generated fixture — 5.6 KB
  committed): sort ~140 ms, quick filter ≤ 55 ms/keystroke, selection ~2 ms,
  exact virtualization at any depth. The honest constraint is the initial
  ~6 MB props sync (25–40 s; background tabs can drop the session websocket)
  — guidance documented: prefer query-side filtering above ~10k rows.
  **Fixed** (found by the stress test): filtering while scrolled deep left a
  blank grid — the virtualization window now clamps both ends into the
  dataset and renders the tail.

### Pan & Zoom View (new component, M0/M1 — `mustrysolutions.ingots.display.panzoomview`)
Fifth component: embeds ANY Perspective view (`config.viewPath` +
`config.viewParams`) inside a clipped viewport and navigates it like a map.
Custom build on perspective-client's publicly exported `View` component (no
third-party libs); plan: docs/panzoom-view-plan.md.
- **Navigation**: drag to pan (house threshold + click-suppression pattern, so
  buttons/inputs INSIDE the embedded view keep working — verified live with a
  click-counter inside the transformed view), wheel zoom **toward the cursor**
  (native non-passive listener; React's delegated `onWheel` is passive and
  can't `preventDefault`), double-click zoom, +/−/home/fit control buttons,
  live zoom badge.
- **Two-way `state.zoom`/`state.center`** (content coordinates): bind or
  script them to fly the viewport ("center on Pump 3 on alarm") — verified
  live from a demo button script. Gestures write back debounced with the
  house draft/echo-reconciliation pattern; zoom `0` = unset (resolves to
  home).
- **`config.home`** `{x, y, zoom}` is the reset/initial target (`zoom` 0 =
  fit content, `x`/`y` -1 = content center); pan clamped so ≥25% of the
  viewport always shows content (smaller-than-viewport content stays
  centered); zoom clamped to `config.minZoom`/`maxZoom`.
- **`output.viewState`** surfaces the embedded view's ViewStateType so
  authors can react to a bad `viewPath`.
- All geometry in pure `panZoomLogic.ts` (fit/clamp/resolve/transform/
  zoom-at-point/pan) with Jest coverage; `--pz-*` theming; palette icon.
- Known quirk (documented in the plan): popups/portals inside the embedded
  view portal to the document and escape the transform (unscaled).

M2 polish (same cut):
- **Pinch zoom**: two fingers zoom by the distance ratio anchored at the
  moving midpoint (pure `pinchViewport`, unit-tested; synthetic two-pointer
  events verified exact — real-hardware pass joins the standing tablet
  item); lifting one finger hands over to a pan; a pinch never fires a
  click into the embedded view.
- **Fly-to smoothing**: an external `state.zoom`/`center` write animates the
  viewport over new `config.flyToMs` (default 350 ms, 0 = snap; zoom eases
  in log space via pure `flyStep`). Visual-only (no state writes), snaps in
  hidden tabs (rAF doesn't run there) with a safety-net timer, cancels the
  moment a gesture takes over, and the component's own write-echo never
  re-animates.
- **Localized control tooltips** via new `config.locale` (en/fr/de/es/nl/it/pt).
- Gesture internals reworked for multi-pointer: up/cancel listen on window so
  a release outside the viewport can't leak a tracked pointer.
- Manual checklist: docs/panzoom-manual-test.md; dark-mode pass done
  (`--pz-*` chrome verified against the dark session theme).

M3 navigation aids (same cut):
- **POIs** (`data.pois`, `[{name, x, y, zoom, flagged}]`): named fly-to
  targets. Write a name to new two-way **`state.target`** to fly there from
  any script/binding — no coordinates needed; the component clears the
  target back to `''` so the same name re-triggers. `zoom` 0 keeps the
  current zoom. A localized **"Go to…" list** over the viewport
  (`config.showPoiList`) offers them to the operator.
- **Minimap** (`config.showMinimap`): corner overview with the content box,
  POI dots and the current view rectangle — click to jump, drag to pan
  (zoom unchanged). Auto-hides while the whole content is visible.
- **Flagged POIs** (`flagged: true` — bind it to alarm state): a pulse ring
  marks the POI while visible (click-transparent), and when it's off-screen
  a clickable **edge indicator** chip (name + arrow toward the real
  location) flies to it — the viewport tells the operator where to look.
- `pinchViewport`/`edgeIndicator`/minimap geometry all pure + unit-tested
  (387 tests); demo gained POIs, a `state.target` fly button and an alarm
  toggle.

M4 feel + robustness polish (same cut):
- **Proportional wheel zoom**: the zoom factor now scales with the wheel
  delta (`wheelZoomFactor`) — a mouse tick is still exactly one
  `config.zoomStep`, but trackpad pinches (many small deltas) zoom smoothly
  instead of notching.
- **Inertia panning**: releasing a flick glides the view out with
  exponential friction (`dragVelocity`/`glideFrame`, τ = 325 ms); hitting a
  pan bound stops that axis; the rest position is written once at the end;
  grabbing mid-glide (or mid-fly) freezes the view where it is.
- **Rubber-band overpan**: live drags stretch past the pan bounds with
  iOS-style hyperbolic resistance (`rubberBandCenter`) and spring back to
  the hard clamp on release; the written state is always the clamped
  position.
- **`prefers-reduced-motion`**: fly/glide/spring animations snap and the
  POI pulse ring holds still (the marker itself stays visible).
- **Auto content size**: `config.contentWidth/Height` default to **0 =
  auto** — the component adopts the size the embedded view reports, so the
  most error-prone config is now optional. Explicit sizes still win.
- **Fixed:** fly-to painted the DESTINATION for one frame before the
  flight began (the props write lands synchronously before the first
  animation frame) — the draft now pins the starting position through the
  write, so flights start from where the view actually is.

### Verify harness
- The three demo views are now **evergreen**: `now(0)` expression bindings with
  script transforms seed the data relative to today on every view load
  (in-session edits still stick), so the demos never go stale.
- `Main` (`/`) is a picker showcase: a twoMonths instance with rolling +
  calendar presets and realtime enabled, live output readouts
  (`startDateTime`/`endDateTime`/`durationLabel`/`isRealtime`), plus the
  labelled oneMonth / compact / popover gallery.
- `/calendar` (calendar demo, was `/demo`) gained shifts, a Quality category, recurring series in
  `data.recurringEvents`, and the dual-list write-back script (events +
  recurringEvents, matching the timeline's).
- `/timeline` gained `showExport`, resource icons/colors, and the same
  evergreen treatment; new `/timeline-empty` fixture (empty-state badge).
- Removed the 1.4 MB `CalendarStress`/`TimelineStress` fixtures (P2 perf pass
  is signed off; restore from git history if ever needed).
- Routes renamed component-first: `/picker` (alias of `/`), `/calendar`,
  `/calendar-db`, `/calendar-empty`, `/timeline`, `/timeline-db`,
  `/timeline-empty` (docs + skill updated).
- New `/panzoom` route (PanZoomDemo): hosts the Pan & Zoom View embedding
  `SynopticDemo` — a 2400×1500 plant-floor coordinate view with an interactive
  click-counter proving embedded interactivity survives the transform — plus
  "Fly to Pump 3" / "Fly home (fit)" buttons scripting the two-way state.
- Each demo has a **session-theme dropdown** (light/dark + warm/cool variants)
  that writes `session.props.theme` — all three components verified rendering
  correctly in dark. Note: a full page reload starts a fresh Perspective
  session, which resets the theme to the project default.

## [0.1.0] — 2026-07-05

First versioned cut: three components, feature-complete for their v1 scope.

### Date/Time Range Picker (`mustrysolutions.ingots.input.datetimerangepicker`)
- Range selection with hover preview; `compact` / `oneMonth` / `twoMonths` /
  size-driven `auto` layouts; inline or popover display.
- Granularity day/hour/minute/second; selectable-range constraints
  (past/future, date bounds, min/max span) with explanatory tooltips.
- Rolling + calendar presets; opt-in **realtime mode** (a rolling preset arms
  a live window re-derived from "now" every `refreshSeconds`).
- Timezone/locale aware; built-in UI text in en/fr/de/es/nl/it/pt with per-key
  `config.labels` overrides; CSS-variable theming (`--dtrp-*`).

### Calendar / Scheduler (`mustrysolutions.ingots.display.calendar`)
- Month / Week / Day / List views; overlap packing; auto-fit month cells with
  "+N more" day popover; multi-day spanning bars; background bands; statuses.
- Editing: drag-move / edge-resize / drag-to-create (week/day), month-view
  day-to-day drag; built-in editor with validation (end-after-start blocks
  Save) and complete payloads (untouched fields carried through).
- Recurrence (`rrule` daily/weekly/monthly/yearly + interval/count/until/
  byweekday/exdate), expanded per visible window; editor creates/edits rules;
  occurrence edits detach (override + exdate) or target the whole series;
  one `onChange` contract with `scope`/`seriesId`/`occurrenceDate`.
- Windowed data binding (`output.visibleStart/End` + always-loaded
  `recurringEvents`), loading bar, categories/icons/legend filter, CSV export,
  timezone/DST-correct rendering, 7-language UI text, theming (`--cal-*`).

### Resource Timeline (`mustrysolutions.ingots.display.resourcetimeline`)
- Scheduling board: resources as rows (collapsible groups), epoch-linear time
  scale with hour/day/**shift**/week zoom presets, DST-true axis (23/25h days),
  bar/state/background display kinds, lane packing, now-line, mini month
  navigator, hover detail, categories/legend, CSV export.
- Editing: drag-retime, cross-row reassign (`fromResourceId`), both-edge
  resize, drag-to-create, built-in editor (grouped resource dropdown,
  validation, recurrence rule editing); recurring occurrences carry a ↻
  marker and drag/edit with calendar parity (detach + series scope).
- Windowed binding contract identical to the calendar; 7-language UI text;
  theming (`--tml-*`).

### Hardening in this cut
- DST-safe windows/paging/ticks; instant-true ISO emission in the fall-back
  hour; delta-snapped drags (off-grid events keep their offset); noop-move
  guards (a sloppy click never silently retimes); primary-button-only
  gestures with pointer capture.
- Memoized timeline layout (drags no longer relayout every row per pointer
  move); hover popovers suppressed during gestures; minimum grabbable bar
  geometry; CSV exports get a UTF-8 BOM and a formula-injection guard.
- Designer palette + project-browser icons for all three components.
- CI: gradle build + 280-odd Jest tests + the prop-schema guard.

### Known gaps (tracked)
- Touch is implemented (Pointer Events + `touch-action`) but **not yet
  verified on real touch hardware** — see the manual-test checklists.
- Prop-schema versioning/migration is deliberately deferred until first real
  deployment (see README "Roadmap / deferred work").
- Bundled translations are pragmatic, not native-reviewed (per-key overrides
  exist for corrections).
