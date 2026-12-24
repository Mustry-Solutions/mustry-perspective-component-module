# Calendar / Scheduler

A month / week / day / list calendar bound to a list of events. Component id `mustrysolutions.perspective.display.calendar`. Built from scratch (no FullCalendar / no third-party licence).

## Features

- **Views**: Month, time-based Week & Day (with overlap-packed events), and a List/agenda view; switchable from the toolbar. A **Work week** view (`state.view = "workweek"`, toolbar button with `config.showWorkWeek`) is the week view showing only the days in `config.workDays` (Monday to Friday by default), in week order. Unlike `showWeekends`, which hides Saturday and Sunday in every view, it leaves the other views alone, so a user can switch between the full week and the work week, and it follows any work week: Sunday to Thursday, six days, or a gapped one. Its columns run in `weekStart` order, so a Sunday to Thursday week needs `weekStart: "sunday"` to show as one run of days; with the default Monday start, its Sunday comes last. `showWeekends` doesn't apply to it. It pages by week like the week view, and `output.visibleEnd` is the day after its last column.
- **Busy days**: month cells **auto-fit** as many events as the cell height allows, then collapse to "+N more"; clicking it (or the date number) opens a popover listing **all** that day's events (each clickable to open/edit).
- **Data-bound**: renders `config.data.events` (a JSON array) in a single pass; emits the visible window so bindings fetch only what's shown.
- **Multi-day events**: multi-day **all-day** events render as continuous **spanning bars** (month grid + week/day all-day strip), lane-packed so they stack; multi-day **timed** events show a clamped segment on each day they cross (week/day grid).
- **Editable** (`config.editable`): drag an event to move it, drag its bottom edge to resize (week/day); in **month view, drag a chip or spanning bar onto another day** to move it by whole days (time of day kept, drop target highlighted); **selectable** (`config.selectable`): drag empty time to create.
- **Built-in editor** (`config.builtInEditor`): create via a popup form (with `selectable`), and **click an event to edit or delete it** (with `editable`).
- **One change event**: `onChange` fires for *every* data mutation (create / edit / delete / move / resize) with `{ action, event, previous }`, so a single script persists the change and triggers any downstream logic. `previous` is the event before the change (absent on create), for audit trails and conflict checks.
- **Categories, icons & legend**: define `config.categories` (`{id, label, color, icon}`); an event's `category` supplies its colour and an optional **icon** (any Ignition icon path, e.g. `material/build`), shown on every event and in the bottom **legend**. **Note:** the icon id must exist in the gateway's icon library (browse them in the Designer's icon picker). The gateway bundles a *subset* of Material Icons (`water_drop`, `checklist`, `inventory`, `restart_alt` are among the missing), and a missing id renders no icon **and** logs a `React.cloneElement(...): null` console error from Perspective's icon pipeline. The legend is interactive: click an item to **filter** that category in/out (`state.hiddenCategories`, two-way: pre-set or bind it to open pre-filtered); hide the whole legend with `config.showLegend = false`.
- **Calendars** (`data.calendars`, `event.calendarId`, `state.hiddenCalendars`): separate calendars (production, maintenance, shifts, holidays) that the user shows and hides from the legend, each with its own colour, and any of them read-only. See [Calendars and read-only](#calendars-and-read-only) below.
- **Event status**: an optional `event.status` (`tentative` / `cancelled` / `done`) restyles the event (striped/faded, struck-through); unset renders as a normal solid event.
- **Location, link and free time**: `event.location` shows in the hover popover and the built-in editor. `event.url` (for example a Teams join link) adds a **Join** action there that opens the link in a new tab (`rel="noopener noreferrer"`); only `http` and `https` links are rendered, any other scheme (`javascript:`, `data:`, `file:`, a relative path) shows no link at all. The popover of an event with a link stays open while the pointer moves onto it. `event.busy = false` marks free time: the event is drawn faded and the popover says "Free"; unset means busy. The editor edits location and link and keeps `busy` as it was.
- **Search** (`state.filter`, two-way; `config.showSearch` adds a toolbar search box): shows only the events whose title, description or location contains the text, ignoring case and spaces around it. The text is matched as typed, not word by word. Typing filters at once and writes `state.filter` after a 250 ms pause; pre-set or bind it to open the calendar filtered. A script that sets `state.filter` inside that pause is overwritten by the typed text, as with the data grid's quick filter. The search and the legend filter (`state.hiddenCategories`) both apply, so an event shows only when its category is visible **and** it matches. It filters every view before layout: the month "+N more" counts only matching events, and the day popover and the list view show only matches. Both say "No events match the search" (`labels.noMatches`) when the search hid every event on their days; when those days had no events to begin with (events in other weeks, or on a weekend hidden by `showWeekends: false`, don't count), the list keeps its usual empty message (`emptyMessage`) and the popover says "No events" (`labels.noEvents`). Background bands (`display: "background"`) stay in week and day view whatever the search: they show no text there and are context for the matches. In the list and the day popover a band is a row with its title, so there it is matched like any event. The CSV and `.ics` exports ignore the search and export all loaded events.
- **Week numbers** (`config.showWeekNumbers`): ISO 8601 week numbers after the toolbar title in week and day view ("Week 25") and down the left of the month view, one per row. The numbering is always ISO (weeks run Monday to Sunday, week 1 holds the year's first Thursday, so some years have a week 53), whatever `weekStart` is. A displayed week that starts on another day spans two ISO weeks; it shows the one that holds most of its days, which is the ISO week of its fourth day. For a Sunday start that is the week of its Monday to Saturday: Sun 14 to Sat 20 June 2026 shows 25, although Sunday 14 itself is in ISO week 24. The day view shows the day's own ISO week.
- **Mini-month navigator**: the toolbar title opens a compact month picker to jump anywhere (`config.showMiniNav`).
- **CSV export**: `config.showExport` adds a toolbar button that downloads the loaded events as a CSV (`calendar-events.csv`) with the columns `id`, `title`, `start`, `end`, `allDay`, `category`, `status`, `color`, `description`, `rrule`, `calendarId`, `location`, `url` and `busy`. A missing value is an empty cell, except `allDay` (`false`) and `busy` (`true`). A background band exports as free (`busy` is `false`), as in the `.ics`. `url` is written as bound, also when it is not an `http(s)` link.
- **iCalendar export**: `config.showExportIcs` adds a toolbar button that downloads the loaded events as `calendar-events.ics`, which opens in Outlook, Google Calendar and Apple Calendar. Recurring series stay series; an event's UID comes from its `id`, so importing an edited export updates events instead of duplicating them. `location` exports as `LOCATION`, an `http(s)` `url` as `URL`, and a free event (`busy: false`) or background band as `TRANSP:TRANSPARENT`; busy events carry no `TRANSP` line, which RFC 5545 reads as `OPAQUE`.
- **Recurrence**: events can carry an `rrule` (daily / weekly-by-weekday / monthly / yearly), expanded per visible window. The built-in editor **creates and edits** recurring events: a Repeat control (frequency · every-N · weekly weekday picker · ends never/on-date/after-N), and when editing an occurrence an **apply-to** choice: *This event* (a per-occurrence exception via `rrule.exdate` + a standalone override) or *All events* (the whole series: new times apply to every occurrence, and a changed start date moves the series, with its exdates, by that many days). Dragging a single occurrence detaches it the same way. `onChange` carries `scope` (`series`/`occurrence`) + `seriesId`/`occurrenceDate` so your write-back can persist the right thing.
- **Working hours** (`config.workdayStart`, `workdayEnd`, `workDays`): in week and day view, the time outside working hours is dimmed with a light hatched tint, and a day not in `workDays` is dimmed whole. Set both times (`HH:mm` in the calendar's zone, `24:00` allowed as the end, the end after the start) to turn it on; either one empty or malformed turns it off. `workDays` names the days like `weekStart`, for example `["monday", "tuesday", "wednesday", "thursday"]`. It is empty by default, and an empty or all-unknown list means Monday to Friday. (The schema default stays empty because Perspective merges an array default into the array you write, index by index: a five-day default would add Friday to a four-day list.) The shading is only a look: events can still be created, moved and dropped anywhere. The month view keeps its weekend tint and isn't shaded. How it relates to the other two time-grid overlays:
  - `shifts` draws a dashed, labelled line at each shift start, the same every day. Use it to mark the handovers inside the working day.
  - A `display: "background"` event draws a flat band for one stretch of time from your data, in its category colour. Use it for things that change from week to week (a downtime, a line booked out).
  - They stack in that order: off-hours shading at the bottom, background bands over it, shift lines over those, events on top. Shading working hours with background events instead would need a recurring row per closed stretch, and those rows would show up in the CSV and `.ics` exports (an Outlook import would get "closed" events every night); the config keeps it out of the data.
- **Background overlays**: events with `display: "background"` render as translucent bands (e.g. downtime / availability) behind the time grid.
- **Localisation & theming**: `weekStart`, `locale` (drives all date/weekday/month names **and** picks the built-in UI-text language: en, fr, de, es, nl, it, pt), and **`config.labels`** to override any individual UI string (toolbar views, Today, the editor, "+N more", "all-day"…) for translation or branding; CSS-variable theming that follows the Perspective theme. The bundled translations are pragmatic, not native-reviewed; override per key where wording matters.

## How events work (important)

The calendar is a **controlled, read-from-data component. It never changes `config.data.events` itself.** To show events, you populate that array (statically, or by binding it to a Named Query / dataset). Editing gestures **only fire component events**. To actually add/move/resize an event you handle the event and write back to your own source:

There are two kinds of events. **Intent** events (`onEventClick`, `onDateClick`, `onSelect`) say *"the user did something"*: wire them when you build your own editing UI. The **change** event (`onChange`) says *"the data should change"*: it's the single hook for persistence.

| To… | Do this |
|---|---|
| **Show** events | Set / bind `config.data.events`. For DB-backed calendars, fetch **only the visible window**: bind it to a query scoped by `output.visibleStart`/`visibleEnd` (use an *overlap* predicate: `start < :end AND end >= :start`), and bind `config.data.recurringEvents` to a small **always-loaded** query (`WHERE rrule IS NOT NULL`) so a windowed query never silently drops a series. Bind `config.loading` to the query state for a stale-while-revalidate bar. See the recipe + `/calendar-db` fixture. |
| **Persist any change** | Handle **`onChange`**: it fires for create / edit / delete / move / resize with `{ action, event }`, where `event` always carries the final start/end. Upsert on every action except `delete`, where you remove by id. This is the one handler you need. |
| **Edit / delete in-place** | Set `config.editable = true` **and** `config.builtInEditor = true`; clicking an event opens the editor pre-filled (Save / Delete → `onChange`). |
| **Use your own editor** | Leave `builtInEditor` off; handle `onSelect` (create) and `onEventClick` (open your form). Moves/resizes still fire `onChange`. |

So if you drag on the calendar and "nothing happens", that's expected: the gesture fired `onChange` (or `onSelect`); the event appears only once your handler writes it back into `config.data.events`. The exception: a drag that a daylight-saving gap would leave ending at or before its start fires nothing, and the event stays where it was.

**The one-handler recipe** (`onChange`): upsert-or-delete by id, covering every mutation. (This is the minimal version for non-recurring data; if you use `rrule`, use the scope-aware version in [`docs/calendar-manual-test.md`](../calendar-manual-test.md#write-back-recipes-paste-into-the-components-event-config-in-the-designer), which also honours `scope`/`seriesId`/`occurrenceDate`.)

```python
ev = event.event
row = {"id": ev.id, "title": ev.title, "start": ev.start, "end": ev.end,
       "allDay": ev.allDay, "category": ev.category, "color": ev.color,
       "status": getattr(ev, "status", ""), "display": getattr(ev, "display", ""),
       "location": getattr(ev, "location", ""), "url": getattr(ev, "url", ""),
       "description": ev.description}
if getattr(ev, "busy", None) is not None:
    row["busy"] = ev.busy
# Without data.calendars the payload has no calendarId: keep the stored one then.
if getattr(ev, "calendarId", None) is not None:
    row["calendarId"] = ev.calendarId
events, found = [], False
for e in self.props.data.events:
    cur = dict(e)
    if cur.get("id") == ev.id:
        found = True
        if event.action == "delete":
            continue
        cur = dict(row, calendarId=row.get("calendarId", cur.get("calendarId", "")))
    events.append(cur)
if event.action != "delete" and not found:
    events.append(row)
self.props.data.events = events
```

## Calendars and read-only

`data.calendars` is a list of `{id, name, color, visible, editable}`; an event joins one with `calendarId`. Without `data.calendars` (empty, the default) nothing changes.

- **Legend**: the calendars come first in the legend, as round dots, then the categories. A read-only calendar shows a padlock. Clicking a calendar shows or hides its events and writes `state.hiddenCalendars` (two-way, like `state.hiddenCategories`: pre-set or bind it to open with calendars hidden). `config.showLegend = false` hides both.
- **Colour**: the event's own `color`, then its calendar's `color`, then its category's colour. The calendar colour is only drawn: `onChange` never writes it into `event.color`.
- **`visible: false`** leaves a calendar out of this view: no legend item, its events aren't drawn, and the editor doesn't offer it. Use it to hide a calendar per screen or per role from a binding. It isn't access control: the events still reach the browser.
- **`editable: false`** makes a calendar read-only: its events can't be dragged, resized, edited or deleted, by mouse, touch or keyboard, and the editor doesn't offer it for new events. Clicking such an event fires `onEventClick` (with its `calendarId`), even with the built-in editor on. `visible` and `editable` are true unless set to `false` (a database `0` or `'false'` also counts).
- **Fail closed**: once `data.calendars` has entries, only events on a listed, editable calendar can be changed. An event whose `calendarId` isn't listed, or that has no `calendarId`, is view-only. It is still drawn (in its own or its category's colour) and the legend can't hide it, since it has no calendar there. So when you add calendars to an existing view, give every event a `calendarId`.
- **Creating**: the built-in editor has a Calendar field listing the visible, editable calendars, with no "none". A new event starts on the first of them that the user hasn't hidden. When the user has hidden every writable calendar, it goes to the first writable calendar, which is hidden, so the event disappears from view after saving. Editing an event can move it to another editable calendar; `onChange` then carries the new `event.calendarId` and the old one in `previous.calendarId`. If no calendar is editable, creating is off: no editor on empty time and no drag-select (`onSelect`). `onDateClick` still fires.
- **Other features**: the legend's category filter, the search (`state.filter`) and the calendar filter all apply, so an event shows only when all three let it through. A hidden calendar's events are dropped before layout, so they don't count in the month "+N more", don't appear in the day popover or the list, and can't be clicked or dragged. A recurring series belongs to its row's calendar, and so do its occurrences and the overrides a detach creates. The hover popover names the event's calendar and says when it's read-only. The CSV and `.ics` exports ignore the calendar filter, as they ignore the category filter and the search, and export all loaded events. The CSV's `calendarId` column says which calendar each event is from; it is empty while `data.calendars` is empty.

### `editable` is not access control

Every prop reaches the browser, and a client with a session on the page can send `onChange` with any payload without touching the calendar: any event id, any `calendarId`, any `scope`, `seriesId` or `previous`. `editable: false` only hides the controls. **Your `onChange` script has to authorize every change on the gateway, against your own data, before it writes.** The rule: **authorize the calendar of every stored row you change, and the calendar it moves to.** The reference recipe (the approach of the Admin family's `adminAuth`):

1. Work out which stored rows the change writes or deletes, and refuse a payload that doesn't have a shape the calendar sends. Without `scope`, it is the row `event.id`. With `scope` `series`, it is the series row, and `event.id` must equal `seriesId`. With `scope` `occurrence`, it is the series row (it gets an EXDATE) and the override row, and `event.id` must equal `seriesId + '-x-' + occurrenceDate`. A create has no `scope`, its id must not exist yet, and it must not be the override id (`seriesId-x-YYYY-MM-DD`) of a stored series, which only that series' writers may create, with `scope` `occurrence`. Refuse any other `scope`. Refuse when `event.id`, `seriesId` (with a `scope`) or `occurrenceDate` (with `scope` `occurrence`) isn't a non-empty string, or `occurrenceDate` isn't a real date written `YYYY-MM-DD`, and compare them as sent, without converting them, so you write exactly what you checked. Without these checks, a payload can name a writable series for the check and a read-only row as `event.id` for the write.
2. Read the calendar of each of those rows from **your stored data** (your table), not from `event` or `previous`: both come from the client. Except for a delete, add `event.calendarId`, where the event lands; refuse when it isn't a non-empty string.
3. Check those calendars against permissions kept on the gateway (a dict in a project library, or your own table), for the session user's roles. A calendar without a rule is read-only for everyone, and so is an empty `calendarId`. Never read the permissions from the view's props.
4. Refuse and return before the first write, and write only the rows you checked.

The stored rows must not be client-writable, so never use view props or `view.custom` as the store: a client that can write a row can put it on a writable calendar before the check reads it. (The `/calendar-calendars` sample keeps its rows in `data.events` and makes that prop PROTECTED.)

```python
# onChange, with the calendarAuth project library (ops/verify/project/ignition/script-python/calendarAuth)
def find(eid):
    return myCalendarDb.findEvent(eid)   # your lookup: a dict with "calendarId", or None
if calendarAuth.changeRefusal(self, event, find):
    return
# ... now write event.event.id (for an occurrence, also the EXDATE on event.seriesId),
# as in the scope-aware recipe
```

`calendarAuth.changeRefusal(component, event, findRow)` does steps 1 to 3 for the rows the reference script writes. It checks the calendars with `calendarAuth.refusal(component, calendarIds)`, which compares each id with its `CALENDAR_WRITERS` map (`{'production': ['Planner', 'Administrator'], ...}`) and the session user's roles, and logs and returns the reason when it refuses. If your script writes other rows, pass their calendars to `refusal` too. The `/calendar-calendars` verify view runs the full version (`CalendarCalendars`), and the e2e suite sends it crafted events that the calendar would never send. Like `adminAuth`, the library lets anonymous sessions write from that one sample view only (`DEMO_ANONYMOUS_VIEWS`); delete that in a real project.

## Property reference

**`config`** | `showToolbar` · `showMiniNav` (title opens a mini-month picker) · `showExport` (toolbar CSV-download button) · `showExportIcs` (toolbar `.ics`-download button) · `showSearch` (toolbar search box, writes `state.filter`) · `showWorkWeek` (Work week button in the view switcher) · `editable` · `selectable` · `builtInEditor` (built-in editor popover: for **create** with `selectable`, and **edit/delete** with `editable`) · `weekStart` (any weekday, default `monday`) · `locale` · `timezone` (IANA zone, e.g. `America/Chicago`; converts event instants and today/now to that zone, empty = browser-local) · `showWeekends` · `showWeekNumbers` (ISO week numbers in the week/day title and down the left of the month view) · `dayStartHour` / `dayEndHour` / `scrollToHour` (week/day time axis) · `workdayStart` / `workdayEnd` (`HH:mm`, dim the time outside them in week/day; both empty = off) · `workDays` (weekday names; empty, the default, means Monday to Friday; the work week view's days and the days the shading leaves undimmed) · `slotMinutes` (week/day grid resolution + snapping, a divisor of 60: 60/30/15/10/5; finer = sub-hour gridlines, taller scrollable grid) · `scrollToNow` (centre week/day on the current time when today is in view) · `refreshSeconds` (re-render every N seconds so the now-indicator ticks live; 0 = off) · `loading` (bind to your query state → thin loading bar + stale-while-revalidate) · `refetchDebounceMs` (coalesce rapid navigation into one visibleStart/End write; default 150, 0 = immediate) · `showLegend` · `emptyMessage` (subtle header badge + list message when no events are configured; empty string = off) · `categories` (`[{id, label, color, icon}]`; `icon` = Ignition icon path) · `labels` (override any built-in UI string; defaults follow `locale` for bundled languages, else English; `{n}`/`{tz}` are substituted).

**`config.data.events`**: array of event objects:

| Field | Notes |
|---|---|
| `id` | echoed back in events (use for write-back) |
| `title` | label |
| `start` | ISO `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ss` |
| `end` | optional; exclusive for all-day multi-day |
| `allDay` | boolean |
| `color` | any CSS colour (overrides the category colour) |
| `category` | category id (see `config.categories`); supplies the colour, icon + legend grouping unless `color` is set |
| `calendarId` | calendar id (see `data.calendars`): supplies the colour when `color` is unset (before the category's), the show/hide toggle and whether the event can be changed |
| `status` | optional `tentative` / `cancelled` / `done`; restyles the chip (striped/faded, struck-through) |
| `description` | optional text shown in the hover popover |
| `display` | `"background"` for a downtime/availability band |
| `location` | optional place (a room, a line, an address), shown in the hover popover and the editor |
| `url` | optional link, e.g. a Teams join link; shown as a **Join** action only for `http`/`https` |
| `busy` | `false` = free time, drawn faded; unset or `true` = busy. A DB `0` or `'false'` also reads as free |
| `rrule` | `{ freq: daily\|weekly\|monthly\|yearly, interval?, count?, until?, byweekday?[], wkst?, exdate?[] }` (byweekday: 0=Sun..6=Sat; wkst: the week's first day for `interval` > 1, 0=Sun..6=Sat, default 1 = Monday as in RFC 5545; exdate: `YYYY-MM-DD` occurrences to skip) |

**`data.calendars`**: `[{id, name, color, visible, editable}]`. `name` defaults to the id; `visible` and `editable` are true unless `false`. Entries without an id are ignored, and a repeated id keeps its first entry. See [Calendars and read-only](#calendars-and-read-only).

**`state`** (two-way) | `view` (`month`/`week`/`workweek`/`day`/`list`; the toolbar writes the user's choice back; setting it switches the view) · `followNow` (the Live toggle) · `hiddenCategories` (legend filter, pre-settable/bindable) · `hiddenCalendars` (calendar ids hidden from the legend's calendar list, pre-settable/bindable) · `filter` (search text: title, description and location; the toolbar search box writes it).

**`output`** (read-only) | `visibleStart`, `visibleEnd` (half-open `[start, end)`; bind your query: `date >= visibleStart AND date < visibleEnd`) plus the epoch-ms twins `visibleStartMs`/`visibleEndMs`.

## Events

**Intent** (the user did something): `onEventClick` (`{id, title, start, end, allDay}`, plus `calendarId` when the event has one) · `onDateClick` (`{date}`) · `onSelect` (`{start, end, allDay}`, the dragged-out empty range).

In month view `onDateClick` is also reachable from the keyboard: the grid has one extra Tab stop, a day button that arrow keys move between days and Enter/Space activates. With the built-in editor (`builtInEditor` + `selectable`) the button opens it, shows a "+" when focused, and is named by `config.labels.newEventOn`. Without it the button fires `onDateClick`, shows only its focus ring, and is named by the full date alone, because only your script knows what the click does. In week and day view the day heads are that button: one Tab stop, Left/Right move it between days, and Enter/Space do what a plain click on that column's empty time does, opening the editor on a 09:00 to 10:00 slot or firing `onDateClick` with the date. Choosing a time range by drag stays pointer-only; the editor's time fields cover it.

**Change** (the data should change): **`onChange`** (`{ action: create|edit|delete|move|resize, event, previous }`): fires for every mutation; the single hook for persistence and triggering downstream logic. `event` always carries the final start/end, so write-back needs no second lookup.

`previous` is the event before the change as the component read it from your data: the same fields as `event`, with times written the same way as in `event` (an ISO string with the zone's offset, or a date for all-day events), not as your row stores them. A stored `2026-06-17T09:00:00` comes back as `2026-06-17T09:00:00+00:00` in a UTC calendar, and `Z` or epoch-ms times come back with an offset too. Use it to log what changed, or to check that your stored row still matches before you write, but compare times as instants (parse both), not as strings. A stored time that a daylight-saving gap skips is passed back as written, as `event` does. Which event `previous` describes follows `event`:

| Change | `previous` |
|---|---|
| create | absent |
| edit, move, resize or delete of a one-off event | that event as it was |
| *This event* on a recurring occurrence (edit, delete, or dragging one occurrence) | the occurrence as it was shown, under the same override id `<seriesId>-x-<occurrenceDate>` as `event`, without a rule |
| *All events* (edit or delete the series) | the series as the component read it from your data, with its `rrule` (times as above) |

`event` and `previous` carry `calendarId` when the event has one, and leave the key out when it has none. `color` is the event's own colour only, never the colour drawn from its calendar or category.

The component only passes on the fields it knows (the event fields in the `config.data.events` table under Property reference), so an extra column on your rows (a version number, say) is not in `previous`.

> When the built-in editor is on (`builtInEditor` + `editable`), clicking an event opens the editor instead of firing `onEventClick`, and create/edit/delete all surface through `onChange`.

## Theming

Override the `--cal-*` CSS variables via a style class / project stylesheet: `--cal-accent`, `--cal-accent-text`, `--cal-text`, `--cal-muted`, `--cal-border`, `--cal-bg`, `--cal-weekend-bg`, `--cal-offhours-bg` and `--cal-offhours-line` (the working-hours shading tint and hatching). They default to the active Perspective theme.

> Manual test checklist: [`docs/calendar-manual-test.md`](../calendar-manual-test.md).
