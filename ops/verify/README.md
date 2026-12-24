# ops/verify — live component verification harness

A committed Perspective project for **seeing the components actually render and
behave** in a browser, instead of only checking that the gateway served the bundle.

> **Warning: keep the gateway off any network you don't fully trust.** This project and the
> demo project don't ask anyone to log in, and `DEMO_ANONYMOUS_VIEWS` in their `adminAuth` library
> lets anonymous sessions write from the sample views. Anyone who can reach those views can take
> over the gateway's user source, including setting `admin`'s password, and
> `docker-compose.yml` publishes the ports on all interfaces, not only localhost. See
> ["Capability flags are not security"](../../docs/components/admin-family.md#capability-flags-are-not-security).
> Exempt here: `/users`, `/schedule`, `/roster`, `/holidays`, `/admin`, `/authz-open`,
> `/authz-read-only` and `/authz-flags-off`.

## What's here

- `project/` — a Perspective project named **`verify`**, bind-mounted into the dev
  gateway (see the volume in `../../docker-compose.yml`). Views live under
  `com.inductiveautomation.perspective/views/`, routed by `page-config/`:

| Route | View | What it exercises |
|---|---|---|
| `/` or `/picker` | Main | DateTimeRangePicker showcase: a presets+realtime demo instance with live output readouts, plus the labelled oneMonth / compact / popover layout gallery. |
| `/calendar` | CalendarDemo | Evergreen editable calendar (data seeded relative to today via a `now(0)` binding): shifts, categories, statuses, backgrounds, recurring series, export, Live toggle, and the full scope-aware `onChange` write-back script across `events` **and** `recurringEvents`. |
| `/calendar-db` | CalendarDbDemo | Windowed-fetch recipe: `data.events` driven by `output.visibleStart/End` over a 114-event source + always-loaded `recurringEvents`. |
| `/calendar-empty` | CalendarEmpty | Empty-state badge/tooltip behaviour. |
| `/calendar-day-keys` | CalendarDayKeys | Month-view keyboard path: a read-only calendar that echoes every `onDateClick` date. |
| `/calendar-gap-drag` | CalendarGapDrag | Drags on a DST gap day: New York, day view, 15-minute slots, selectable and editable without the editor; logs every `onSelect` and `onChange`. |
| `/calendar-gap-series` | CalendarGapSeries | Series edits on a DST gap week: New York, week view from Sunday, built-in editor; logs every `onChange` with the rule's exdates. A series starting at 02:30 on the gap day, and a daily series to move by days. |
| `/calendar-calendars` | CalendarCalendars | Multiple calendars (#272): an editable, a read-only and a `visible: false` calendar, plus an unlisted calendar and an event with none. The `onChange` script authorizes through the `calendarAuth` library before it writes (anonymous writes allowed here, demo only) and logs each verdict. Used by the e2e suite. |
| `/timeline` | TimelineDemo | Evergreen editable Resource Timeline (seeded relative to today): groups, icons, state/background bands, shifts, export, Live toggle, and the full write-back script (drag/reassign/resize/create/editor, recurring detach + series scope). |
| `/timeline-db` | TimelineDbDemo | Timeline windowed-fetch recipe (window-scoped transform on `output.visibleEnd`). |
| `/timeline-empty` | TimelineEmpty | Empty-state badge/tooltip behaviour. |
| `/timeline-cycle` | TimelineCycle | Cycle-time fixture (issue #117): machine cycles with second-long (and sub-second) phases seeded around now; `config.zooms` offers the `millisecond`/`second`/`minute` presets, opens at `second` on the current cycle. Read-only, so sub-second phases (40 ms `Vent`, 60 ms `Arc on/off`) render at their true width. |
| `/timeline-window` | TimelineWindow | Custom-window fixture (issue #186): `state.windowStart`/`windowEnd` pin the board to 06:00-14:00 UTC on 2026-06-01; Next pages by 8 h and writes the window back; a zoom button clears it. Used by the e2e suite. |
| `/i186` | I186Index | Manual-test hub for issue #186, linking the pages below plus `/timeline-db` and `/calendar-db` (paging must not fade the new window in). |
| `/i186-live` | I186Live | Live machine-cycle board (a new phase every second or two): toggle `config.animations`, and switch between stable ids and an id regenerated per refresh to see the flashing the issue reported. |
| `/i186-window` | I186Window | Custom time window in Europe/Brussels: buttons for a shift, the 2026-10-25 DST weekend, a live 45-second window, mixed epoch/ISO edges, a half-set window and out-of-range values; readouts show state, value types and the visible range. |
| `/i186-weekstart` | I186WeekStart | One dropdown drives `config.weekStart` on a calendar, a date/time picker (This week / Last week presets) and a timeline (mini month on the title). |
| `/toast` | ToastDemo | `system.mustry.toast()`: the four types, markup shown as text, a 1 s and a sticky toast, an unknown type, a gateway background thread with and without explicit session/page ids, and light/dark theme buttons. Holds only standard components, proving the toast bundle loads on any page. Used by the e2e suite. |
| `/rte-symbols` | RteSymbols | Rich Text Editor symbols menu (#285): a French panel-sized editor whose `config.symbols` replaces the groups, with a banner below it that the open menu must paint over, and an editor with `config.features.symbols` and `config.features.emoji` off. Used by the e2e suite (`richtext-symbols.spec.ts`, `richtext-emoji.spec.ts`). |
| `/rte-mentions` | RteMentions | Rich Text Editor @mentions (#283): an editor whose `data.mentionables` lists five people, with the reference `onSave` script that logs who it would notify (and ignores unknown ids); the note in display mode, where a chip click fires `onMentionClick`; a button toggling `config.features.mention`; test-harness buttons that rename Mia, change what the next Save writes back, bind another note or add a person; `output.plainText`; an editor with no `mentionables`. The seed holds a mention of an id no longer listed and a crafted fake span. Used by the e2e suite (`richtext-mentions.spec.ts`). |
| `/grid-stress` | GridStress | 50,000 generated rows (5.6 KB committed): validates the client-side ceiling — virtualization, sort/filter latency, the ~6 MB payload constraint. |
| `/grid-cell` | GridCellEdit | Five work orders in CELL edit mode with the reference `onCellEdit` write-back script and a counter of its runs: each committed edit (Enter, Tab, click away) must run it exactly once. Used by the e2e suite. |
| `/grid` | GridDemo | Data Grid M0-M3: 2,500 evergreen work orders — virtualization, frozen columns, sort/filter/select, column layout gestures, typed formatting + validation, dropdown-in-cell + BATCH editing (Save/Discard), Excel paste, Qty sum footer, add/delete rows, CSV export. |
| `/guard` or `/guard/<mode>/<timeoutSec>[/<wakePriority>[/<quality>]]` | GuardDemo | Idle Guard: a pretend plant overview with the guard in an embedded `GuardDock` header, configured from the URL. A press counter and a release-acting "Jog" control (a waking tap must reach neither), buttons that raise Medium/High/Critical alarms after 8 s (tags `[default]Screensaver/*`, created by the project library script `screensaver` on startup; gateway-wide, so clear them), and line rate/state buttons that drive the line modes. GENERATED by `ops/verify/tools/build_guard_views.py`. Used by the e2e suite (`guard.spec.ts`). |
| `/panzoom` | PanZoomDemo | Pan & Zoom View M0 to M3: embeds `SynopticDemo` (a 2400×1500 plant-floor coordinate view with a click-counter button proving embedded interactivity survives the transform): drag-pan, wheel/pinch/double-click zoom toward the cursor, +/−/home/fit/back/forward controls, zoom badge, minimap, `data.pois` with the "Go to…" list, and buttons scripting the two-way state: "Fly to Pump 3" (`state.target`), "Fly home" (`state.zoom = 0`), "Toggle Pump 3 alarm" (`pois[].flagged` → pulse ring / edge indicator), "Toggle box zoom" (`config.zoom.box`; shift + drag draws the box). |
| `/panzoom-locked` | PanZoomLocked | Pan & Zoom `config.locked` (wall display): the same synoptic with every user gesture off and the controls hidden. Script buttons fly to Pump 3 / Tank 101 / home and toggle the lock; the click counter inside the synoptic and the Pump 3 edge indicator keep working. |
| `/panzoom-sync` | PanZoomSync | Pan & Zoom sync group: two views bind `state.zoom`/`state.center` bidirectionally to `session.custom.pzSync`, defined in the project's session props. Counters split each view's state changes into its own writes and binding updates, so a write loop or a follower writing back shows. Buttons write the shared property from a script, set `state.target` on one view, and reset the counters. Used by `panzoom.spec.ts`. |
| `/panzoom-tag-sync` | PanZoomTagSync | Pan & Zoom sync group across sessions: one view whose `state.zoom`, `state.center.x` and `state.center.y` bind bidirectionally to memory tags under `[default]PanZoom/Sync` (created by the view's `onStartup`). Open it in two sessions. Counters show the view's own writes and binding updates; buttons write the tags from a script. Used by `panzoom.spec.ts`. |
| `/panzoom-restore` | PanZoomRestore | Pan & Zoom per-user restore: the project library `pzViewport` saves each browser change of `state` to a memory tag per user and screen at `[default]PanZoom/Viewports/<user>/<screen>` (names escaped so no two users share a tag), and the component's `onStartup` restores it. "Forget my view" clears the store. Used by `panzoom.spec.ts`. |
| `/panzoom-alarms` | PanZoomAlarms | Pan & Zoom alarm marks: each POI binds `flagged` and `priority` to `view.custom.alarms` (in a project, the tag's `Alarm Metrics`). Tank 101 pulses on screen in its priority colour; Pump 3/4/5 sit off screen east and share one indicator with a count, led by Critical Pump 4; Silo 2 is alone; Warehouse has a priority but is not flagged, so nothing shows. Buttons switch Silo 2 between Low and Critical and clear Pump 4. Used by `panzoom.spec.ts`. |
| `/panzoom-levels` | PanZoomLevels | Pan & Zoom declutter by zoom level: `config.zoomLevels` `[0.5, 1, 2]` passes `zoomLevel` 0-3 into `PanZoomLevelsContent`, whose area names, values and small symbol tags bind `meta.visible` to it. A change script on the param counts and logs every value the embedded view receives, and one on `output.zoomLevel` logs every value the gateway sees. A second, small view has no `zoomLevels`, so its embedded view keeps the param default -1. Labels show both `output.zoomLevel` values; buttons fly to 30%, 150% and 300%. Valve V-12 is a flagged POI that shows at every level. Used by `panzoom.spec.ts`. |
| `/panzoom-levels-fit` | PanZoomLevelsFit | Pan & Zoom zoom levels at startup: `home.zoom` 0 (fit), auto-sized content embedding `PanZoomLevelsContent`, `zoomLevels` `[0.35, 1]`. The fit is about 32%, so the embedded view must only ever get `zoomLevel` 0, and `output.zoomLevel` is never written; both are logged. "Swap to the wide view" sets `config.viewPath` to `PanZoomLevelsContentWide` (960×360, fits at about 40%): it must be created without a step (its `onStartup` records the value) and then get only 1. Used by `panzoom.spec.ts`. |
| `/schedule` | ScheduleDemo | Schedule Manager with the reference scripts, which write to the real gateway. Anonymous writes allowed. |
| `/roster` | RosterDemo | Roster Manager with the reference scripts, which write to the real gateway. Anonymous writes allowed. |
| `/users` | UserDemo | User Manager with the reference scripts, which write to the real gateway. Anonymous writes allowed. |
| `/holidays` | HolidayDemo | Holiday Manager with the reference scripts, which write to the real gateway. Anonymous writes allowed. |
| `/admin` | AdminConsole | All four admin managers in tabs, sharing a refresh tick. Anonymous writes allowed. |
| `/authz-open` | AuthzOpen | All admin flags on, **anonymous writes allowed**: the control for `authz.spec.ts`. GENERATED by `ops/verify/tools/build_authz_views.py`, as are the three below. |
| `/authz-read-only` | AuthzReadOnly | `editable` off, the other flags on. Anonymous writes allowed, so only the flags refuse. |
| `/authz-flags-off` | AuthzFlagsOff | `editable` on, the other flags off. Anonymous writes allowed, so only the flags refuse. |
| `/authz-no-role` | AuthzNoRole | All flags on and not on the anonymous list, so an anonymous session is refused. |

(The former `CalendarStress`/`TimelineStress` volume fixtures were removed after
the P2 perf pass — restore from git history if ever needed.)

The demo views carry a **theme dropdown** (top-right) that writes
`session.props.theme` (light / dark / warm / cool variants) so the components
can be eyeballed against any Perspective theme. The theme is session-scoped: a
full page reload starts a fresh session and resets it to the project default.

Because it's bind-mounted, the project is always present in the gateway (survives
`teardown.sh --purge`), and anything you save against it in the Designer writes
**straight back into this folder** in the repo.

> Demo mutations persist only in the Perspective session (the component write-backs
> update session props, not the committed view JSON) — a fresh browser session
> starts from the committed data again.

## Use it

1. Build + deploy the module: `../deploy.sh` (or `../setup.sh` the first time).
2. Open the session in a browser:

   **http://localhost:9088/data/perspective/client/verify**

   (host port follows `GATEWAY_HTTP_PORT`, from the shell or a local `../../.env`).
3. Open the route for the component you changed (table above) and confirm the
   behaviour live. Manual checklists: `docs/calendar-manual-test.md`,
   `docs/timeline-manual-test.md`.

> **Trial expired?** The dev gateway runs Perspective in a **2-hour trial**, and this
> image persists it across container restarts. If the session shows "Trial Expired",
> open the gateway at **http://localhost:9088** and **log in** (`admin` / `password`) —
> logging into the gateway starts a fresh 2-hour trial. Then reload the session.

After a redeploy, navigate to the URL fresh (full reload) so Perspective picks up
the new component bundle; if it looks stale, `docker compose restart gateway` and
reload.

## Automated verification

The `/verify-component` skill (`.claude/skills/verify-component`) drives this loop
with the Chrome automation tools: deploy → open the session → screenshot the
layouts → report what's on screen. Run it after component changes.

## Notes

- The view/page JSON is hand-authored (it renders correctly on Ignition 8.3.6). If a
  future Ignition version changes the resource format, recreate the views + pages
  in the Designer and save — they write back here through the bind mount.
- To test a specific config, temporarily tweak an instance's props in the relevant
  `view.json` and restart the gateway, then revert.
