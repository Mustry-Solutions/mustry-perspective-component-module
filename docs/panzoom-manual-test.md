# Pan & Zoom View — manual test checklist

Hands-on checklist for the Pan & Zoom View (`mustrysolutions.perspective.display.panzoomview`).
The geometry (fit, clamping, zoom-at-point, pinch, fly interpolation) is
unit-tested in `panZoomLogic.ts`; this covers rendering, gestures and the
two-way state contract. The committed demo at `/panzoom` (verify project)
embeds `SynopticDemo` (2400×1500) with fly-to buttons.

> Prop sections: `config` = set-and-forget (viewPath/params, content size,
> zoom limits, home, locale, flyToMs), `state` = two-way `zoom`/`center`
> (write to fly), `output` = read-only `viewState`.

## Embed + render (M0)

- [ ] The embedded view renders at the home position (default: fit the whole
      content with a small margin) and the zoom badge matches.
- [ ] `config.viewParams` (`[{name, value}]`) reach the embedded view's input
      params; changing a bound value updates the embedded view in place.
- [ ] A bad `config.viewPath` doesn't break the component; `output.viewState`
      reports it (loading / valid / notFound / error).
- [ ] Text inside the embedded view stays crisp at 100%+ zoom (GPU scale).
- [ ] Known quirk: popups/dropdowns INSIDE the embedded view portal to the
      document and render UNSCALED — expected, documented in the plan.

## Navigation (M1)

- [ ] **Drag-pan**: drag moves the content with the pointer at any zoom; a
      plain CLICK (< 5 px movement) still reaches buttons/inputs inside the
      embedded view (the demo's click-counter proves it); after a real drag,
      no phantom click fires.
- [ ] **Wheel zoom** (`config.zoom.wheel`): zooms toward the cursor — the
      content under the pointer stays put; the page never scrolls while
      wheeling over the viewport.
- [ ] **Double-click zoom** (`config.zoom.doubleClick`): two zoom steps toward
      the click point.
- [ ] **Box zoom** (`config.zoom.box`, mouse): shift + drag draws a rectangle
      and the view flies to fit it; Escape mid-drag or a rectangle under
      10 px cancels; a shift-click on a button inside the embedded view still
      counts. On a tablet with a keyboard, a finger drag with shift held
      pans and never draws a rectangle.
- [ ] **Controls** (`config.showControls`): + / − step at the viewport center;
      home resets to `config.home` (zoom 0 = fit, x/y −1 = content center);
      fit always fits; tooltips follow `config.locale` (en/fr/de/es/nl/it/pt).
- [ ] **Back/forward** (in the controls): disabled on load. After a "Go to…"
      pick, an edge indicator, a minimap dot or jump, home, fit, double-click,
      box zoom or a `state.target` write, Back returns to where you were and
      Forward to where you went; a new jump after Back disables Forward.
      Pans, wheel, pinch, +/− and the demo's "Fly home" (`state.zoom`) leave
      the buttons as they were. Tooltips follow `config.locale`. On a
      tablet: the buttons are easy to hit and a tap never pans.
- [ ] **Bounds**: you can't lose the content — panning stops with ≥ 25% of the
      viewport still covered; content smaller than the viewport stays
      centered; zoom clamps to `config.zoom.min`/`max`.
- [ ] **Two-way state**: gestures write `state.zoom`/`state.center` (debounced
      ~200 ms, flushed on gesture end); writing them from a script/binding
      moves the viewport ("Fly to Pump 3" in the demo).

## Polish (M2)

- [ ] **Fly-to smoothing**: an external `state` write animates the viewport
      over `config.flyToMs` (default 350 ms; zoom eases in log space) and
      lands exactly on the target; `flyToMs: 0` snaps; a HIDDEN tab snaps
      (rAF doesn't run there); a gesture mid-flight cancels the animation and
      takes over. The component's own write-echo does NOT re-animate.
- [ ] **Pinch zoom** (touch): two fingers zoom by the distance ratio anchored
      at the midpoint, panning with the midpoint as it moves; lifting one
      finger continues as a pan; the pinch never fires a click. Synthetic
      two-pointer events verified exact (dist ×2 → zoom ×2); ⚠ REAL-DEVICE
      pass pending — joins the standing tablet item with the other
      components.
- [ ] **Dark mode**: viewport background, control buttons and zoom badge
      follow the theme (`--pz-*` vars); verified against the `dark` session
      theme.

## Navigation aids (M3)

- [ ] **POIs** (`data.pois`, `[{name, x, y, zoom, flagged, priority, color}]`): the localized
      "Go to…" list (`config.showPoiList`) flies to the picked POI at its
      `zoom` (`0` = keep the current zoom); writing a name to `state.target`
      from a script/binding flies there and the component clears the target
      back to `''`, so writing the SAME name later re-flies.
- [ ] **Minimap** (`config.minimap.show`): appears only when part of the
      content is off-screen; shows POI dots (flagged in the alert color) and
      the view rectangle; clicking outside the rectangle jumps the view
      there; dragging the rectangle pans from where it was grabbed (no jump,
      zoom unchanged); a press or double-click on the minimap never starts a
      viewport pan or zoom.
- [ ] **Minimap preview** (`config.minimap.preview`): the embedded view shows
      scaled behind the rectangle and follows live changes within about a
      second; off = dots only. Nothing in the preview reacts to taps.
- [ ] **Minimap POI dots**: tapping a dot flies to that POI (an easy target
      on a tablet); with a mouse, hovering shows its name.
- [ ] **Minimap placement** (`config.minimap.position`, `width`/
      `height`): each corner works; top-right sits left of the zoom
      controls, top-left below the Go-to dropdown, bottom-left moves the zoom
      badge to the right; the size changes within the configured box.
- [ ] **Flagged POIs** (bind `flagged` to alarm state): a pulse ring at the
      POI while it's visible (never blocks clicks — `pointer-events: none`);
      off-screen, a clickable edge chip (name + arrow rotated toward the real
      location, fully inside the viewport) that flies to it. The demo's
      "Toggle Pump 3 alarm" button exercises both live.
- [ ] **Priority colours** (`priority`, `color`; route `/panzoom-alarms`):
      ring, edge chip and minimap dot of one POI always share a colour.
      Critical red, High orange, Medium yellow, Low blue, Diagnostic grey,
      all with dark text; no priority keeps the plain alert look. A valid
      `color` wins; one that would not show (Valve 8 "redd", Valve 9 a
      `url()`, or `transparent`, `var(--nope)` or `currentColor` typed into
      the field) shows the priority colour instead. "Silo 2: Low/Critical"
      recolours live. Readable on the light and dark session themes.
- [ ] **Grouped chips**: Pump 3/4/5 off screen east show ONE chip with a
      count badge "3", in Critical red, named for Pump 4; clicking it flies
      to Pump 4. "Toggle Pump 4 alarm" regroups to "2", led by Pump 3. While
      panning slowly, a group's chip slides along the edge but keeps its
      lead and label (ties go to list order). Screen reader: the chip reads
      "3 flagged, most urgent Pump 4, priority Critical".
- [ ] **Grouped chip on touch**: a tap on the chip (including the count
      badge) flies to the lead POI and never starts a pan; the chip is easy
      to hit at the edge next to the zoom controls and the minimap.

## Feel + robustness (M4)

- [ ] **Trackpad zoom** is smooth (proportional to the pinch), while a mouse
      wheel tick still zooms exactly one `config.zoom.step`.
- [ ] **Flick to glide**: releasing a fast drag keeps the view moving with
      friction; it decelerates smoothly, stops at pan bounds, and a grab
      mid-glide (or mid-fly) freezes it in place. The rest position lands in
      `state.center`.
- [ ] **Rubber-band**: dragging past the pan bound stretches with resistance
      and springs back on release; `state` never holds an out-of-bounds
      value.
- [ ] **Reduced motion** (OS setting): fly/glide/spring all snap; the pulse
      ring is static but visible.
- [ ] **Auto content size** (`contentWidth/Height` 0 — the default): the
      component adopts the embedded view's own size; fit/home/minimap/POI
      coordinates all agree with it. Explicit sizes still win.
- [ ] **No destination flash**: a fly-to (Go to / target write / indicator
      click) starts from the current position — the target must never blink
      in before the flight.
- [ ] **Interrupted pan doesn't eat the next tap** (touch): start a one-finger
      pan and let the system CANCEL it (notification shade pull, palm touch,
      app switcher) — the very next tap on a control inside the embedded view
      must register. The click-swallower a pan arms on release is skipped on
      `pointercancel` and disarmed by the next pointerdown (native capture, so
      an embedded widget stopping propagation can't defeat it); DOM-level
      verified synthetically 2026-07-12, ⚠ REAL-DEVICE pass pending — a real
      touch cancel is exactly the case a desktop can't produce.
- [ ] **Locked** (`config.locked`, demo at `/panzoom-locked`; touch): a
      one-finger drag, a two-finger pinch and a double-tap leave the view where
      it is, and the page itself does not scroll or zoom. A tap on the button
      inside the synoptic counts, also when the finger slides a little. A tap on
      the Pump 3 edge indicator still flies there.

## Verified 2026-07-06 (dev gateway, Chrome)

M4 measured 2026-07-07: micro-delta wheel factor exact to 5 decimals (mouse
tick still exactly 1.25); glide travelled 1102 px with textbook exponential
decay (per-250 ms deltas 584/290/128/60/27/13); drag stretched 187 px past
the bound and settled back exactly onto it; auto size adopted the reported
2400×1500 (fit 34% unchanged); the fly-to destination flash was caught by a
MutationObserver trace (target painted at t=4 ms) and is fixed — first DOM
write is now an interpolated frame.

Everything above except the real-hardware touch pass: fit render 34%,
embedded click-counter through the transform, wheel 43→53% toward cursor,
double-click 53→83%, drag/home/fit, scripted fly (snap in hidden tab; frame
interpolation confirmed via instrumented rAF), synthetic pinch 34→68% exact,
EN tooltips, dark chrome + pinned demo label colors. M3: Go-to list flies at
POI zoom (120%), indicator click flies back (150% + pulse), `zoom: 0` keeps
current zoom, `state.target` re-trigger after self-clear, alarm toggle
pulse on/off, minimap jump/drag exact (predicted rect (9,20)/(73,49.5) →
measured (9,19)/(73,49)), minimap auto-hide at fit, chip fully inside the
viewport at the edge.
