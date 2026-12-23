# Pan & Zoom View

Embeds any Perspective view and navigates it like a map. Component id `mustrysolutions.perspective.display.panzoomview`.

## Features

- **Embed any view**: `config.viewPath` + `config.viewParams` (`[{name, value}]`); the embedded view stays **fully interactive** (clicks inside it survive pan/zoom gestures). `output.viewState` reports `loading` / `valid` / `notFound` / `error` / `access-denied`.
- **Map-feel navigation**: drag to pan with inertia glide on release, iOS-style rubber-band overpan with spring-back at the bounds, wheel zoom toward the cursor (`config.zoom.wheel`, proportional for trackpad pinches), double-click zoom (`config.zoom.doubleClick`), **pinch zoom on touch** (one finger hands over to two and back), and +/−/home/fit controls with `config.locale` tooltips (`config.showControls`).
- **Box zoom** (`config.zoom.box`, default on): shift + mouse drag draws a rectangle, and on release the viewport flies to fit it. The whole rectangle stays in view, so a thin one is fit along its long side. Escape during the drag, or a rectangle under 10 px, cancels; the zoom stops at `config.zoom.max`. A shift-click without a drag still reaches the embedded view. Mouse only: a touch or pen drag pans, even with shift held.
- **Back/forward history**: two buttons in the controls step back and forward through the views you visited, like a browser. Each discrete move records the view it leaves: a POI (edge indicator, minimap dot, "Go to…" list), a `state.target` write, home, fit, a minimap jump, double-click and box zoom. Plain pans, wheel and pinch zoom, the +/− buttons and `state.zoom` / `state.center` writes are not recorded, so a binding that follows a tag doesn't fill the history and Back always undoes a jump rather than the last nudge. A new move after going back drops the forward views. A move that doesn't change the view records nothing, and a step skips views that would land where you already are (also after a resize moved the pan bounds). The buttons are disabled when there is nothing to go to. The history keeps the last 50 views. It lives in the component, not in the props, and starts over when the view is reopened or `config.viewPath` changes. While `config.locked` is on nothing is recorded: the history is for an operator, and a script touring a wall display would otherwise fill it. It is not scriptable in this version.
- **Scriptable viewport, two-way**: `state.zoom` / `state.center` (content coordinates): write either from a script or binding and the viewport **animates there** over `config.flyToMs` (log-space easing). `config.home` is the reset target and initial position; zoom is clamped to `config.zoom.min`/`max`, and `config.zoom.step` is the multiplier per wheel tick or button press.
- **POIs** (`data.pois`): named fly-to targets: write a name to `state.target` to fly there (the component clears it back to `''`), or pick from the **"Go to…" dropdown** (`config.showPoiList`). Flagged POIs pulse on screen and show **edge indicators** off screen, coloured by alarm priority; clicking one flies to it. See [Alarm indicators](#alarm-indicators).
- **Minimap** (`config.minimap`): corner overview with a **live preview of the embedded view** (`preview`; an inert copy refreshed at most once per second), a view rectangle you drag from where you grab it, and POI dots that show their name on hover and fly there on click. `show` toggles it, `position` picks the corner (it steps aside for the zoom controls and the Go-to dropdown), `width`/`height` set its maximum size (at most half the component). Hides itself while the whole content fits.
- **Locked view-only mode** (`config.locked`) for wall displays: no user gesture moves the viewport (drag pan and its glide, pinch, wheel, double-click, box zoom, minimap dragging, back/forward), and the controls are hidden. Moves made while locked are not added to the back/forward history. Scripts and bindings still fly it through `state.zoom` / `state.center` / `state.target`, so a tag or a timer can drive the display. Clicks inside the embedded view still reach it, and POI navigation stays: edge indicators, minimap POI dots and the "Go to…" list. Hide the list with `config.showPoiList: false`, and the minimap with its dots with `config.minimap.show: false`. A gesture already under way when the lock turns on finishes normally. Like `config.zoom.wheel: false`, the lock leaves the browser's own page zoom (ctrl+wheel, trackpad pinch) alone.
- **Declutter by zoom level** (`config.zoomLevels`): the embedded view gets a zoom step as a param, so it can show labels and small symbols only when zoomed in. See [Declutter by zoom level](#declutter-by-zoom-level).
- **Auto content size**: `config.contentWidth`/`contentHeight` set the coordinate space; `0` (default) measures the embedded view automatically.

## Alarm indicators

On a large drawing the operator should not miss an alarm because it is outside the viewport. Three fields on each `data.pois[]` item control this:

- `flagged`: shows the POI's marks. Nothing shows without it, whatever the priority.
- `priority`: `Diagnostic`, `Low`, `Medium`, `High` or `Critical` (any case), or `0` to `4`. Colours the marks and decides which POI leads a group.
- `color`: any CSS colour. Overrides the priority colour. The marks show it as written, so a `var()` in it follows a theme change at once. First the component checks how it resolves inside the component; a value that would not show is ignored and the priority colour shows instead. That covers anything the browser rejects (a typo, a `url()`), a `var()` that resolves to nothing or to a non-colour, `transparent` or less than 50% opaque, and anything that takes its colour from where it is drawn: `currentColor` (alone, inside `color-mix()`, or through a variable) would be the chip's own text colour, and `inherit` the colour behind it. The check runs when the component redraws, at most once a second per value, so a variable that only later turns invisible is caught on the first redraw at least a second after the last check.

A flagged POI gets a pulse ring while it is on screen, a clickable chip at the viewport edge (arrow toward it) while it is off screen, and a coloured dot on the minimap. All three take the same colour: `color` if set, else the priority's colour, else `--pz-alert` (the look before priorities existed). Clicking a chip is a POI jump like the minimap dot and the "Go to…" list: Back returns from it, and it still works while `config.locked` is on (without adding to the history).

**Grouping.** An edge chip sits where the POI would be, pulled in to the viewport edge. Chips whose centres would be less than 120 px apart horizontally and 22 px vertically would overlap, so they become one chip with a count. It sits where the most urgent POI's chip would be, points at it, takes its colour and flies to it when clicked. Most urgent means the highest priority; on a tie, the POI listed first in `data.pois`, so the lead and its chip stay put while you pan. POIs without a priority come last. List the more important POIs first if their order should decide. The chip's accessible name and tooltip read like "3 flagged, most urgent Pump 4, priority Critical"; `config.locale` translates it.

**Binding to a tag's alarms.** Every tag with at least one alarm configured gets an `Alarm Metrics` folder of read-only properties you can bind to (Ignition 8.3 docs, [Tag Alarm Properties](https://www.docs.inductiveautomation.com/docs/8.3/platform/tags/tag-properties/tag-alarm-properties): "entered directly using the syntax: `<TagPath>/Alarm Metrics.<Alarm Metric property>`"). For each POI, add two tag bindings (Direct, not bidirectional):

| Property | Tag path |
|---|---|
| `props.data.pois[2].flagged` | `[default]Plant/Pump 4/Alarm Metrics.HasActive` |
| `props.data.pois[2].priority` | `[default]Plant/Pump 4/Alarm Metrics.HighestActivePriority` |

`HasActive` flags the POI while any of the tag's alarms is active. `HighestActivePriority` gives the priority name (`High`), and null while nothing is active. `HasUnacknowledged` stays true after the alarm clears, until someone acknowledges it, but turns false for an acknowledged alarm that is still active; to keep cleared alarms flagged until acknowledged, combine the two with `||` in an expression binding. A folder has its own `Alarm Metrics` that cover every alarm below it, so one POI can stand for a whole area. These properties can be bound but not read: `system.tag.readBlocking` returns `Bad_Unsupported`. Checked on Ignition 8.3 with a memory tag and an Equality alarm.

Reference: the `/panzoom-alarms` route of the verify project (`PanZoomAlarms`). Its POIs bind to view custom properties instead of tags, so the e2e tests can change the alarm state without raising real alarms (alarms are gateway-wide).

## Declutter by zoom level

Zoomed out, a P&ID is too busy to read. With `config.zoomLevels` the embedded view knows how far the operator zoomed in, and shows the detail only then.

1. Set `config.zoomLevels` to the zoom factors where detail appears, for example `[0.5, 1, 2]`.
2. In the embedded view, add an input param `zoomLevel` with default `0`. The view keeps that default until the component has measured itself and the content, also when `config.viewPath` swaps in another view; the first step it sends is already the right one.
3. Bind what should appear later to it, for example `meta.visible` of a value label to the expression `coalesce({view.params.zoomLevel}, 0) >= 2`. The `coalesce` is for the one case where the param is null: if `config.zoomLevels` is emptied or the param renamed while the view is open, the component sets the old param to null once, and the layer then counts as step 0 (hidden) instead of keeping the last step.

The param is a step, not the zoom: 0 below the first threshold, then one more from each threshold on. With `[0.5, 1, 2]`:

| Zoom | `zoomLevel` |
|---|---|
| below 50% | 0 |
| 50% up to 100% | 1 |
| 100% up to 200% | 2 |
| 200% and more | 3 |

A zoom exactly on a threshold gets the higher step: at 100% the view above shows step 2. The thresholds are sorted and duplicates dropped, and entries that are not positive numbers are ignored. The component sends the param only when the step changes, so wheel ticks and drags inside one step do not touch the embedded view. A flight across thresholds (a POI or alarm indicator, Back or Forward, a box zoom, a script or sync partner moving the state) changes it on the way, once per threshold it passes, never to the destination's step first. In locked mode only scripts, bindings and POI picks move the view, so only they change the step.

During a two-finger pinch on a touch screen, the step changes only once the zoom is 3% past a threshold: a pinch resting right on a threshold would otherwise flip the detail on and off. When the fingers lift, the step is exact again. The wheel (a trackpad pinch too, which arrives as wheel events), the buttons and flights change it exactly at the threshold.

- `config.zoomLevelParam` renames the param (default `zoomLevel`). The embedded view must define it as an input param. A param of the same name in `config.viewParams` wins over the step. Renamed at runtime, the old param is set to null once.
- `output.zoomLevel` holds the step, for other components to bind to. It is 0 while `config.zoomLevels` is empty. It reports the computed step even when a param of the same name in `config.viewParams` wins.
- Empty `config.zoomLevels` (the default) sends no param at all: the embedded view keeps its own default. Emptied at runtime, the param is set to null once instead of keeping the last step.
- POI marks (pulse rings, edge indicators, minimap dots) are drawn by the component, not by the embedded view, so a flagged POI shows at every step. Only what the embedded view itself hides goes away.

Reference: the `/panzoom-levels` route of the verify project (`PanZoomLevels`). Its embedded view counts every value of the param it receives.

## Sync groups

Two or more Pan & Zoom Views can show the same position: a view on two pages, or two panels side by side. Share one property between them:

1. Define the shared property in **Session Properties** (Designer), for example `session.custom.pzSync = {"zoom": 0, "center": {"x": 0, "y": 0}}`. Defining it there means it exists before the bindings start; while it is missing, the views show home.
2. On every view in the group, bind `props.state.zoom` to `session.custom.pzSync.zoom` and `props.state.center` to `session.custom.pzSync.center`: a property binding with **Bidirectional** on.

Bind `zoom` and `center` only, not `state.target` or the whole `state`. A POI picked in one view flies that view and writes the destination; the others follow.

Only the view the user navigates writes the state. The others animate to the new position over `config.flyToMs` and write nothing back, so the views never feed each other. A script that writes the shared property flies every view in the group. During a drag the write is debounced, so followers catch up when the pointer pauses or lets go. A session property shares the position between the views of one session, including other tabs.

One case does not settle: when two views of a group on one page both write within the same round trip to the gateway (navigated in practically the same instant), each can keep its own position, because Perspective sends neither the other's value. The next navigation in either view brings them together again.

Reference: the `/panzoom-sync` route of the verify project (`PanZoomSync`), with counters that show which view wrote.

**Across sessions** (two displays on two clients): bind to memory tags instead of a session property. Bind `props.state.zoom`, `props.state.center.x` and `props.state.center.y` to three Float8 memory tags, each a tag binding with **Bidirectional** on, and create the tags before the views open. Every session showing those bindings joins the group, so use a tag folder per group. When the tags go bad quality (disabled, for example), every view in the group shows home and navigation does not stick; once they are good again, the views fly back to the position the tags hold. Reference: `/panzoom-tag-sync` (`PanZoomTagSync`), which creates whichever of its tags are missing under `[default]PanZoom/Sync`, so a session that opens later leaves the group where it is. Tested with memory tags on one gateway.

## Opens where you left it

The component stores nothing between sessions. To restore each user's viewport, save it to a user-scoped store and read it back on startup. A memory tag per user or a database row keyed by user name both work.

- **Save**: a change script on the component's `props.state`. Check `origin == 'Browser'`, so only the user's own navigation is saved, not the restore below or other scripts. The component already debounces its writes.
- **Restore**: the component's `onStartup` script. Write the whole state in one go; writing `zoom` and then `center` separately animates twice.

```python
# props.state change script
if str(origin) == 'Browser' and currentValue is not None:
    s = self.props.state
    pzViewport.save(self.session.props.auth.user.userName, 'plant-overview', s.zoom, s.center.x, s.center.y)

# onStartup
saved = pzViewport.load(self.session.props.auth.user.userName, 'plant-overview')
if saved:
    self.props.state = {'zoom': saved['zoom'], 'center': saved['center'], 'target': ''}
```

`pzViewport` is the reference [project library in the verify project](../../ops/verify/project/ignition/script-python/pzViewport/code.py). It keeps one String memory tag per user and screen at `[default]PanZoom/Viewports/<user>/<screen>`, escaping every character but lower-case ASCII letters and digits so that no two users share a tag (tag paths ignore case, so capitals are escaped too). A name too long for a tag name (255 characters) gets a hash instead. See it working on the `/panzoom-restore` route. Without a login, every anonymous user shares one saved view. In a sync group, restore into the shared property instead of `props.state`.

## Theming

Override the `--pz-*` variables via a style class / project stylesheet: `--pz-accent`, `--pz-alert`, `--pz-text`, `--pz-muted`, `--pz-border`, `--pz-bg`, `--pz-canvas`.

Alarm priority colours: `--pz-prio-critical` (`#ff4d4f`), `--pz-prio-high` (`#ff8a3d`), `--pz-prio-medium` (`#f2c94c`), `--pz-prio-low` (`#5ab0f0`) and `--pz-prio-diagnostic` (`#a0a8b5`), the same ramp as the Idle Guard's alarm banner. The text on a priority chip uses `--pz-prio-ink` (`#111827`), so keep the ramp light. A POI's own `color` gets dark or white text depending on how light it is; colours the browser keeps in a space like `oklch()` get white.

> Manual test checklist: [`docs/panzoom-manual-test.md`](../panzoom-manual-test.md).
>
> Wrapping a [Branching Diagram](branching-diagram.md) is a common case and has its own notes: [Panning and zooming a large tree](branching-diagram.md#panning-and-zooming-a-large-tree).
