# Pan & Zoom View

Embeds any Perspective view and navigates it like a map. Component id `mustrysolutions.perspective.display.panzoomview`.

## Features

- **Embed any view**: `config.viewPath` + `config.viewParams` (`[{name, value}]`); the embedded view stays **fully interactive** (clicks inside it survive pan/zoom gestures). `output.viewState` reports `loading` / `valid` / `notFound` / `error` / `access-denied`.
- **Map-feel navigation**: drag to pan with inertia glide on release, iOS-style rubber-band overpan with spring-back at the bounds, wheel zoom toward the cursor (`config.zoom.wheel`, proportional for trackpad pinches), double-click zoom (`config.zoom.doubleClick`), **pinch zoom on touch** (one finger hands over to two and back), and +/−/home/fit controls with `config.locale` tooltips (`config.showControls`).
- **Box zoom** (`config.zoom.box`, default on): shift + mouse drag draws a rectangle, and on release the viewport flies to fit it. The whole rectangle stays in view, so a thin one is fit along its long side. Escape during the drag, or a rectangle under 10 px, cancels; the zoom stops at `config.zoom.max`. A shift-click without a drag still reaches the embedded view. Mouse only: a touch or pen drag pans, even with shift held.
- **Scriptable viewport, two-way**: `state.zoom` / `state.center` (content coordinates): write either from a script or binding and the viewport **animates there** over `config.flyToMs` (log-space easing). `config.home` is the reset target and initial position; zoom is clamped to `config.zoom.min`/`max`, and `config.zoom.step` is the multiplier per wheel tick or button press.
- **POIs** (`data.pois`): named fly-to targets: write a name to `state.target` to fly there (the component clears it back to `''`), or pick from the **"Go to…" dropdown** (`config.showPoiList`). Off-screen POIs show **edge indicators**; clicking one flies to it.
- **Minimap** (`config.minimap`): corner overview with a **live preview of the embedded view** (`preview`; an inert copy refreshed at most once per second), a view rectangle you drag from where you grab it, and POI dots that show their name on hover and fly there on click. `show` toggles it, `position` picks the corner (it steps aside for the zoom controls and the Go-to dropdown), `width`/`height` set its maximum size (at most half the component). Hides itself while the whole content fits.
- **Locked view-only mode** (`config.locked`) for wall displays: no user gesture moves the viewport (drag pan and its glide, pinch, wheel, double-click, box zoom, minimap dragging), and the +/−/home/fit controls are hidden. Scripts and bindings still fly it through `state.zoom` / `state.center` / `state.target`, so a tag or a timer can drive the display. Clicks inside the embedded view still reach it, and POI navigation stays: edge indicators, minimap POI dots and the "Go to…" list. Hide the list with `config.showPoiList: false`, and the minimap with its dots with `config.minimap.show: false`. A gesture already under way when the lock turns on finishes normally. Like `config.zoom.wheel: false`, the lock leaves the browser's own page zoom (ctrl+wheel, trackpad pinch) alone.
- **Auto content size**: `config.contentWidth`/`contentHeight` set the coordinate space; `0` (default) measures the embedded view automatically.

## Theming

Override the `--pz-*` variables via a style class / project stylesheet: `--pz-accent`, `--pz-alert`, `--pz-text`, `--pz-muted`, `--pz-border`, `--pz-bg`, `--pz-canvas`.

> Manual test checklist: [`docs/panzoom-manual-test.md`](../panzoom-manual-test.md).
>
> Wrapping a [Branching Diagram](branching-diagram.md) is a common case and has its own notes: [Panning and zooming a large tree](branching-diagram.md#panning-and-zooming-a-large-tree).
