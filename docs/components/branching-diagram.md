# Branching Diagram

A left-to-right decision-tree / flow-path renderer, migrated from `ignition-mustry-ui` (see [`docs/branching-component-migration-plan.md`](../branching-component-migration-plan.md)). Component id `mustrysolutions.perspective.display.branching`.

## Features

- **Flat data in, tree out**: `data.nodes` is a flat array (`id`, `name`, `category`, `nextId[]`, colour, icon, tooltip); the root is inferred (the node with outgoing edges nobody references, reported via `output.hasRoot`). Layered ("Sugiyama-style") layout: a cycle-break pass classifies back-edges, then **longest-path layer assignment** gives each node its column (one row per category rank). A loop no longer shoves its whole downstream subtree right to keep arrows forward: the layers stay compact and the loop is drawn as a clean backward connector.
- **SVG connectors** with curved row hand-offs; the split point prefers the midpoint of a clear corridor and detours around occupied cells. Backward / loop edges (e.g. a rework edge that points to an earlier column) route cleanly through the column midpoint (the original mis-routed these as a stray diagonal).
- **Orientation**: `config.orientation` lays the tree `horizontal` (left-to-right, depth along x; default) or `vertical` (top-to-bottom, depth along y). Category spacing follows `config.yOffset` (widen it in vertical mode so horizontal labels don't collide).
- **Direction arrows**: `config.showArrows` (default off) draws an arrowhead at each connector's target, trimmed to the disc edge and auto-oriented, so flow direction (and loops) read at a glance.
- **Edge labels + styling**: optional `data.edgeLabels` (`[{from, to, label?, color?, style?, width?}]`) overrides a connector by its endpoint ids: a mid-point `label` (Yes/No on a decision branch), a `color` (default: the source node's colour), a `style` of `solid`/`dashed`/`dotted`, and a `width` (default `config.lineWidth`), e.g. a dashed red fallback branch. Edges without an entry use the defaults.
- **Width-responsive**: columns stretch to fill the component and never compress below `config.minXOffset` (then it scrolls). Node discs take Ignition icons (`{path, color}`; the path must exist in the gateway's icon library, see the [calendar's icon note](calendar-scheduler.md#features)) and show a **markdown** hover info card (react-markdown@4, React-16 compatible) that stays open while hovered.
- **Selection + events**: clicking a node writes `state.selectedNode` (two-way, drives a highlight) and fires **`onNodeClick`** `{id, name, category}`. Display-only: the component never mutates `data.nodes`.
- **Validation feedback**: when a dataset won't fully draw, the reason is surfaced instead of a blank canvas: the empty state distinguishes *no nodes* / *cycle (no entry point)* / *no root*, and **`output.warnings`** lists machine-readable issues (no edges, cycle, edges to unknown ids, nodes unreachable from the root and silently dropped). Empty `output.warnings` = clean.

## Panning and zooming a large tree

The Branching Diagram has **no pan/zoom of its own, by design**. Wrap it in a [Pan & Zoom View](pan-zoom-view.md) instead of duplicating a second gesture stack inside it. Live example: `/branching-panzoom` in the verify project (`BranchingPanZoom` → `BranchingCanvas`).

The pattern is two views:

1. **An inner "canvas" view holding nothing but the diagram.** No help labels, no readouts: Pan & Zoom measures the *whole* embedded view, so any chrome becomes part of the pannable content and scrolls away with the tree.
2. **The wrapper**, a Pan & Zoom View whose `config.viewPath` points at that canvas view, with `config.contentWidth`/`contentHeight` left at `0`. The canvas view's **`defaultSize` is then the content coordinate space**: the wrapper's fit/home/minimap all work off it.

Three things decide whether this feels right:

- **Size the canvas view so the whole tree fits inside it.** The diagram fills its container and scrolls internally when the layout doesn't fit (`config.minXOffset` is the floor for column width). Left too small, you get the component's own scrollbars *inside* the wrapper: two nested ways to move the same picture. Give it room and the wrapper becomes the only navigation.
- **Don't size it exactly; leave slack.** A canvas sized to the diagram's measured extent can still overflow it by a few tens of pixels and raise a scrollbar; give the diagram a margin inside the canvas view rather than tuning the fit to the pixel.
- **Give parallel branches different `category` values.** Category is the row and the layer is the column, so two nodes sharing a (layer, category) cell are drawn on top of each other. A decision whose branches both sit in the same category renders as one overlapping smudge; the fix is a distinct category per branch, not more spacing.

Selection survives the wrapper: clicking a node inside the embedded view still writes `state.selectedNode` and fires `onNodeClick` as usual, and pan/zoom gestures don't swallow the click.

> Sizing that canvas view is manual today: the diagram doesn't measure itself to its content, so you pick a `defaultSize` that fits the tree you expect. Native auto-size-to-content is tracked in [#37](https://github.com/Mustry-Solutions/mustry-perspective-component-module/issues/37).

## Theming

Override the `--brn-*` variables via a style class / project stylesheet: `--brn-text`, `--brn-muted`, `--brn-line`, `--brn-node-bg`, `--brn-accent`, plus `config.backgroundColor` for the label halo, matching the original.
