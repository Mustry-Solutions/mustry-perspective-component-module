// Pure viewport geometry for the Pan & Zoom View — no DOM, no React, unit-tested.
// Convention: `center` is the CONTENT point (natural view coordinates) currently
// under the middle of the viewport; `zoom` is the scale factor (1 = natural size).

export interface PzPoint {
    x: number;
    y: number;
}

export interface PzHome {
    x: number;      // content coords; -1 = content center
    y: number;
    zoom: number;   // 0 = fit the whole content in the viewport
}

export interface PzViewport {
    zoom: number;
    center: PzPoint;
}

export const PZ_MIN_ZOOM_FLOOR = 0.01;

/** The zoom that fits the whole content inside the viewport (with a margin). */
export function fitZoom(contentW: number, contentH: number, viewportW: number, viewportH: number, margin: number = 0.95): number {
    if (contentW <= 0 || contentH <= 0 || viewportW <= 0 || viewportH <= 0) {
        return 1;
    }
    return Math.max(PZ_MIN_ZOOM_FLOOR, Math.min(viewportW / contentW, viewportH / contentH) * margin);
}

export function clampZoom(zoom: number, minZoom: number, maxZoom: number): number {
    return Math.max(Math.max(PZ_MIN_ZOOM_FLOOR, minZoom), Math.min(maxZoom, zoom));
}

/** Clamp the center so the viewport can't wander far off the content: each axis
 *  keeps at least `keep` (fraction of the viewport) covered by content. When the
 *  content is smaller than the viewport on an axis, it stays centered instead. */
export function clampCenter(center: PzPoint, zoom: number, contentW: number, contentH: number,
                            viewportW: number, viewportH: number, keep: number = 0.25): PzPoint {
    const clampAxis = (c: number, content: number, viewport: number): number => {
        const half = viewport / (2 * zoom);
        if (content <= viewport / zoom) {
            return content / 2;   // smaller than the viewport: keep centered
        }
        const slack = half * 2 * (1 - keep);
        return Math.max(half - slack, Math.min(content - half + slack, c));
    };
    return {
        x: clampAxis(center.x, contentW, viewportW),
        y: clampAxis(center.y, contentH, viewportH)
    };
}

/** The effective viewport for the current two-way state: an unset zoom (<= 0)
 *  resolves to home (whose zoom 0 = fit, x/y -1 = content center). */
export function resolveViewport(
    stateZoom: number, stateCenter: PzPoint, home: PzHome,
    contentW: number, contentH: number, viewportW: number, viewportH: number,
    minZoom: number, maxZoom: number
): PzViewport {
    if (stateZoom > 0) {
        const zoom = clampZoom(stateZoom, minZoom, maxZoom);
        return { zoom, center: clampCenter(stateCenter, zoom, contentW, contentH, viewportW, viewportH) };
    }
    return homeViewport(home, contentW, contentH, viewportW, viewportH, minZoom, maxZoom);
}

/** The `config.home` viewport (also the reset target). */
export function homeViewport(home: PzHome, contentW: number, contentH: number,
                             viewportW: number, viewportH: number, minZoom: number, maxZoom: number): PzViewport {
    const zoom = home.zoom > 0
        ? clampZoom(home.zoom, minZoom, maxZoom)
        : clampZoom(fitZoom(contentW, contentH, viewportW, viewportH), minZoom, maxZoom);
    const center = {
        x: home.x >= 0 ? home.x : contentW / 2,
        y: home.y >= 0 ? home.y : contentH / 2
    };
    return { zoom, center: clampCenter(center, zoom, contentW, contentH, viewportW, viewportH) };
}

/** The CSS transform for a viewport (transform-origin 0 0). */
export function viewTransform(vp: PzViewport, viewportW: number, viewportH: number): { tx: number; ty: number; scale: number } {
    return {
        tx: viewportW / 2 - vp.center.x * vp.zoom,
        ty: viewportH / 2 - vp.center.y * vp.zoom,
        scale: vp.zoom
    };
}

/** Zoom toward a viewport point (wheel / double-click target), keeping the content
 *  under that point stationary: the anchor's content position is preserved. */
export function zoomAt(vp: PzViewport, viewportPt: PzPoint, nextZoom: number,
                       viewportW: number, viewportH: number): PzViewport {
    const t = viewTransform(vp, viewportW, viewportH);
    const contentPt = { x: (viewportPt.x - t.tx) / vp.zoom, y: (viewportPt.y - t.ty) / vp.zoom };
    // solve center so contentPt stays under viewportPt at nextZoom
    return {
        zoom: nextZoom,
        center: {
            x: contentPt.x + (viewportW / 2 - viewportPt.x) / nextZoom,
            y: contentPt.y + (viewportH / 2 - viewportPt.y) / nextZoom
        }
    };
}

/** Pan by a viewport-pixel delta (drag): the content follows the pointer. */
export function panBy(vp: PzViewport, dxPx: number, dyPx: number): PzViewport {
    return {
        zoom: vp.zoom,
        center: { x: vp.center.x - dxPx / vp.zoom, y: vp.center.y - dyPx / vp.zoom }
    };
}

/** Multiplicative zoom factor for a wheel event. One standard mouse tick
 *  (|deltaY| ≈ 100 px) is exactly one zoomStep — unchanged mouse behaviour —
 *  while trackpad pinches (many small deltas, ctrl+wheel in Chromium) zoom
 *  proportionally and feel smooth. deltaMode 1 = lines (Firefox mice). */
export function wheelZoomFactor(deltaY: number, deltaMode: number, zoomStep: number): number {
    const dy = deltaMode === 1 ? deltaY * 33 : deltaY;
    return Math.pow(zoomStep, -dy / 100);
}

export interface PzDragSample {
    t: number;    // ms timestamp
    x: number;    // viewport px
    y: number;
}

/** Pointer velocity (px/ms) over the trailing `windowMs` of drag samples —
 *  the flick speed at release, for inertia. */
export function dragVelocity(samples: PzDragSample[], windowMs: number = 100): PzPoint {
    if (samples.length < 2) {
        return { x: 0, y: 0 };
    }
    const last = samples[samples.length - 1];
    let first = samples[0];
    for (const s of samples) {
        if (last.t - s.t <= windowMs) {
            first = s;
            break;
        }
    }
    const dt = last.t - first.t;
    if (dt <= 0) {
        return { x: 0, y: 0 };
    }
    return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
}

/** One frame of glide physics: the distance travelled during dtMs of exponential
 *  velocity decay (time constant tauMs) and the velocity left afterwards.
 *  Total glide distance from v0 asymptotes to v0 * tauMs. */
export function glideFrame(v: number, dtMs: number, tauMs: number = 325): { dist: number; v: number } {
    const decay = Math.exp(-dtMs / tauMs);
    return { dist: v * tauMs * (1 - decay), v: v * decay };
}

/** clampCenter with iOS-style rubber-band overshoot for live drags: outside the
 *  pan bounds the excess is compressed hyperbolically (soft, asymptoting to one
 *  viewport), so the view tugs past the edge and springs back on release. */
export function rubberBandCenter(center: PzPoint, zoom: number, contentW: number, contentH: number,
                                 viewportW: number, viewportH: number, keep: number = 0.25,
                                 c: number = 0.55): PzPoint {
    const soft = (over: number, d: number): number => (1 - 1 / ((over * c) / d + 1)) * d;
    const axis = (v: number, content: number, viewport: number): number => {
        const d = viewport / zoom;                    // one viewport, in content units
        const half = d / 2;
        if (content <= d) {
            // smaller than the viewport: tug around the centered anchor
            const anchor = content / 2;
            const over = v - anchor;
            return anchor + Math.sign(over) * soft(Math.abs(over), d);
        }
        const slack = half * 2 * (1 - keep);
        const min = half - slack;
        const max = content - half + slack;
        if (v < min) {
            return min - soft(min - v, d);
        }
        if (v > max) {
            return max + soft(v - max, d);
        }
        return v;
    };
    return { x: axis(center.x, contentW, viewportW), y: axis(center.y, contentH, viewportH) };
}

/** How a pan release resolves — an overpanned drag springs back, a fast enough
 *  flick glides out, anything else just comes to rest. */
export interface PzRelease {
    kind: 'spring' | 'glide' | 'rest';
    hard: PzViewport;   // the clamped position (always the one written)
    soft: PzViewport;   // the rubber-banded draft to spring back from (== hard unless 'spring')
}

/** Resolve the end of a pan drag: `un` is the unclamped drag result at release.
 *  Overpan is checked first so a flick past the edge springs back instead of
 *  gliding into the void. Velocity is px/ms (from dragVelocity). */
export function panRelease(un: PzViewport, velocity: PzPoint,
                           contentW: number, contentH: number,
                           viewportW: number, viewportH: number,
                           minZoom: number, maxZoom: number,
                           glideMinV: number = 0.25): PzRelease {
    const zoom = clampZoom(un.zoom, minZoom, maxZoom);
    const hard: PzViewport = {
        zoom,
        center: clampCenter(un.center, zoom, contentW, contentH, viewportW, viewportH)
    };
    const overpanned = Math.abs(hard.center.x - un.center.x) > 0.5
        || Math.abs(hard.center.y - un.center.y) > 0.5;
    if (overpanned) {
        return {
            kind: 'spring', hard,
            soft: { zoom, center: rubberBandCenter(un.center, zoom, contentW, contentH, viewportW, viewportH) }
        };
    }
    return { kind: Math.hypot(velocity.x, velocity.y) > glideMinV ? 'glide' : 'rest', hard, soft: hard };
}

/** Two-finger pinch, relative to the GESTURE START: scale by the finger-distance
 *  ratio and keep the content point that began under the fingers' midpoint under
 *  the (possibly moving) midpoint — so a pinch both zooms and pans naturally. */
export function pinchViewport(startVp: PzViewport, startMid: PzPoint, mid: PzPoint,
                              startDist: number, dist: number,
                              viewportW: number, viewportH: number,
                              minZoom: number, maxZoom: number): PzViewport {
    const zoom = clampZoom(startVp.zoom * (startDist > 0 ? dist / startDist : 1), minZoom, maxZoom);
    const t = viewTransform(startVp, viewportW, viewportH);
    const contentMid = { x: (startMid.x - t.tx) / startVp.zoom, y: (startMid.y - t.ty) / startVp.zoom };
    return {
        zoom,
        center: {
            x: contentMid.x + (viewportW / 2 - mid.x) / zoom,
            y: contentMid.y + (viewportH / 2 - mid.y) / zoom
        }
    };
}

/** A rectangle in viewport pixels. */
export interface PzRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A box zoom whose longer side is shorter than this is a slip, not a request:
 *  it cancels instead of zooming in to config.zoom.max. */
export const PZ_BOX_MIN_PX = 10;

/** The box-zoom rectangle between the press and the pointer, in viewport px.
 *  Clipped to the viewport: the pointer is captured and may leave it, but only
 *  what is on screen can be zoomed to. */
export function boxRect(a: PzPoint, b: PzPoint, viewportW: number, viewportH: number): PzRect {
    const clip = (v: number, max: number): number => Math.max(0, Math.min(max, v));
    const x1 = clip(Math.min(a.x, b.x), viewportW), x2 = clip(Math.max(a.x, b.x), viewportW);
    const y1 = clip(Math.min(a.y, b.y), viewportH), y2 = clip(Math.max(a.y, b.y), viewportH);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Box zoom: the viewport that shows the whole screen rectangle `rect` (drawn
 *  over `vp`), centered on it. A contain fit, so a thin rectangle is fit along
 *  its longer side (relative to the viewport's shape) and gets extra context
 *  across the short one, instead of zooming in until the short side fills the
 *  screen. Zoom clamps to min/max: past the max, the rectangle is centered at
 *  the max zoom. The center is not clamped to the content; the fly-to does that.
 *  Null (cancel) when the longer side is under minPx or there is no viewport. */
export function boxZoomViewport(vp: PzViewport, rect: PzRect, viewportW: number, viewportH: number,
                                minZoom: number, maxZoom: number, minPx: number = PZ_BOX_MIN_PX): PzViewport | null {
    if (viewportW <= 0 || viewportH <= 0 || Math.max(rect.w, rect.h) < minPx) {
        return null;
    }
    const t = viewTransform(vp, viewportW, viewportH);
    const factor = Math.min(viewportW / Math.max(1, rect.w), viewportH / Math.max(1, rect.h));
    return {
        zoom: clampZoom(vp.zoom * factor, minZoom, maxZoom),
        center: {
            x: (rect.x + rect.w / 2 - t.tx) / vp.zoom,
            y: (rect.y + rect.h / 2 - t.ty) / vp.zoom
        }
    };
}

/** A named point of interest (data.pois): a fly-to target by name; `zoom` 0 keeps
 *  the current zoom when flying; `flagged` drives edge indicators + pulse ring,
 *  coloured by `priority`/`color` (poiAlertLogic.ts). */
export interface PzPoi {
    name: string;
    x: number;
    y: number;
    zoom: number;
    flagged: boolean;
    priority: number;   // alarm priority 0 (Diagnostic) to 4 (Critical); -1 = none
    color: string;      // overrides the priority colour; '' = none
}

/** A content point in viewport pixels under the given viewport. */
export function contentToViewportPt(pt: PzPoint, vp: PzViewport, viewportW: number, viewportH: number): PzPoint {
    const t = viewTransform(vp, viewportW, viewportH);
    return { x: pt.x * vp.zoom + t.tx, y: pt.y * vp.zoom + t.ty };
}

/** True when the whole content fits inside the viewport (nothing to navigate —
 *  the minimap hides itself). */
export function contentFullyVisible(vp: PzViewport, contentW: number, contentH: number,
                                    viewportW: number, viewportH: number): boolean {
    return contentW * vp.zoom <= viewportW + 0.5 && contentH * vp.zoom <= viewportH + 0.5;
}

/** The box the minimap may use: the configured size, but never more than half
 *  the viewport, so a large minimap in a small component still leaves room to
 *  pan (presses on the minimap never pan the viewport). */
export function minimapMaxBox(width: number, height: number, viewportW: number, viewportH: number):
    { w: number; h: number } {
    return {
        w: Math.max(1, Math.min(width, viewportW / 2)),
        h: Math.max(1, Math.min(height, viewportH / 2))
    };
}

/** Minimap geometry: the content scaled into a maxW×maxH box (aspect preserved). */
export function minimapLayout(contentW: number, contentH: number, maxW: number, maxH: number):
    { w: number; h: number; scale: number } {
    if (contentW <= 0 || contentH <= 0) {
        return { w: maxW, h: maxH, scale: 1 };
    }
    const scale = Math.min(maxW / contentW, maxH / contentH);
    return { w: Math.max(1, Math.round(contentW * scale)), h: Math.max(1, Math.round(contentH * scale)), scale };
}

/** The current viewport as a rectangle in minimap pixels. */
export function minimapViewRect(vp: PzViewport, viewportW: number, viewportH: number, scale: number):
    { x: number; y: number; w: number; h: number } {
    const w = (viewportW / vp.zoom) * scale;
    const h = (viewportH / vp.zoom) * scale;
    return {
        x: vp.center.x * scale - w / 2,
        y: vp.center.y * scale - h / 2,
        w,
        h
    };
}

export type PzMinimapPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export const PZ_MINIMAP_POSITIONS: PzMinimapPosition[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];

/** Where the minimap sits inside the viewport (CSS offsets, px). It steps aside
 *  for the overlays that own a corner: left of the zoom-controls column
 *  (top-right), below the Go-to dropdown (top-left). The zoom badge is the one
 *  overlay that moves instead: `badgeRight` when the minimap takes bottom-left. */
export function minimapAnchor(position: PzMinimapPosition, controlsShown: boolean, poiListShown: boolean):
    { top?: number; right?: number; bottom?: number; left?: number; badgeRight: boolean } {
    switch (position) {
        case 'top-right':
            return { top: 10, right: controlsShown ? 48 : 10, badgeRight: false };
        case 'top-left':
            return { top: poiListShown ? 44 : 10, left: 10, badgeRight: false };
        case 'bottom-left':
            return { bottom: 8, left: 10, badgeRight: true };
        default:
            return { bottom: 8, right: 10, badgeRight: false };
    }
}

/** A minimap press, in minimap px: inside the view rectangle it grabs the
 *  rectangle where pressed (the offset from its center is kept while dragging,
 *  so it doesn't jump); outside, the center jumps to the press (zero offset). */
export function minimapGrabOffset(press: PzPoint, rect: { x: number; y: number; w: number; h: number }): PzPoint {
    const inside = press.x >= rect.x && press.x <= rect.x + rect.w
        && press.y >= rect.y && press.y <= rect.y + rect.h;
    return inside
        ? { x: press.x - (rect.x + rect.w / 2), y: press.y - (rect.y + rect.h / 2) }
        : { x: 0, y: 0 };
}

/** Where a (possibly off-screen) point's edge indicator sits: the point clamped
 *  into the viewport with an inset margin per axis (the chip is wider than
 *  tall), plus the angle (deg, 0 = right) from the indicator toward the real
 *  point. `onScreen` = no indicator needed. */
export function edgeIndicator(poiPt: PzPoint, viewportW: number, viewportH: number,
                              insetX: number, insetY: number):
    { onScreen: boolean; x: number; y: number; angle: number } {
    const onScreen = poiPt.x >= 0 && poiPt.x <= viewportW && poiPt.y >= 0 && poiPt.y <= viewportH;
    const x = Math.max(insetX, Math.min(viewportW - insetX, poiPt.x));
    const y = Math.max(insetY, Math.min(viewportH - insetY, poiPt.y));
    return { onScreen, x, y, angle: Math.atan2(poiPt.y - y, poiPt.x - x) * 180 / Math.PI };
}

/** The viewport at progress k (0..1) of a fly-to animation: ease-in-out, with the
 *  zoom interpolated in log space (a constant zoom-FACTOR per step feels linear). */
export function flyStep(from: PzViewport, target: PzViewport, k: number): PzViewport {
    const kk = Math.max(0, Math.min(1, k));
    const e = kk < 0.5 ? 2 * kk * kk : 1 - Math.pow(-2 * kk + 2, 2) / 2;
    return {
        zoom: from.zoom * Math.pow(target.zoom / from.zoom, e),
        center: {
            x: from.center.x + (target.center.x - from.center.x) * e,
            y: from.center.y + (target.center.y - from.center.y) * e
        }
    };
}

/** The user gestures that move the viewport. Script and binding writes to
 *  state.zoom/center/target are not gestures and are never gated. */
export type PzGesture = 'pan' | 'pinch' | 'wheel' | 'doubleClick' | 'boxZoom' | 'controls' | 'minimap' | 'history' | 'poi';

export interface PzGestureFlags {
    locked: boolean;           // config.locked: a view-only wall display
    wheelZoom: boolean;
    doubleClickZoom: boolean;
    boxZoom: boolean;          // config.zoom.box: shift + mouse drag zooms to a rectangle
}

/** The one place that decides whether a user gesture may move the viewport, so
 *  every gesture (and any added later) answers to config.locked the same way.
 *  POI navigation (edge indicators, minimap POI dots, the Go-to list) stays
 *  allowed when locked: it is a deliberate pick of a named target, not a brush
 *  against the screen, and the Go-to list has its own switch. */
export function gestureAllowed(gesture: PzGesture, flags: PzGestureFlags): boolean {
    switch (gesture) {
        case 'poi':
            return true;
        case 'wheel':
            return !flags.locked && flags.wheelZoom;
        case 'doubleClick':
            return !flags.locked && flags.doubleClickZoom;
        case 'boxZoom':
            return !flags.locked && flags.boxZoom;
        default:
            return !flags.locked;
    }
}

/** Back/forward viewport history, like a browser's: `back` holds the positions
 *  left by discrete moves (oldest first), `forward` the ones gone back from
 *  (the next one last). Only discrete moves are recorded, never pans, wheel
 *  ticks or pinches, so Back undoes a jump rather than the last nudge. `path`
 *  is the config.viewPath the positions belong to: another view's history
 *  reads as empty (historyFor). */
export interface PzHistory {
    path: string;
    back: PzViewport[];
    forward: PzViewport[];
}

export const PZ_HISTORY_MAX = 50;

export function emptyHistory(path: string): PzHistory {
    return { path, back: [], forward: [] };
}

/** The history of the view at `path`: `h` itself, or empty when `h` belongs to
 *  a view that was replaced. */
export function historyFor(h: PzHistory, path: string): PzHistory {
    return h.path === path ? h : emptyHistory(path);
}

/** Two viewports a user can't tell apart: the state write rounds the center to
 *  whole content px and the zoom to 4 decimals, so a position read back from
 *  props is never bit-identical to the one written. */
export function sameViewport(a: PzViewport, b: PzViewport): boolean {
    return Math.abs(a.zoom - b.zoom) <= 1e-3 * Math.max(a.zoom, b.zoom)
        && Math.abs(a.center.x - b.center.x) < 1
        && Math.abs(a.center.y - b.center.y) < 1;
}

/** A discrete move from `leaving` to `dest`: record the position left and drop
 *  the forward entries. A move that goes nowhere (Home while at home) records
 *  nothing and keeps the forward entries. `leaving` equal to the newest entry
 *  is not stored twice. Past `max` the oldest entry goes. */
export function historyPush(h: PzHistory, leaving: PzViewport, dest: PzViewport,
                            max: number = PZ_HISTORY_MAX): PzHistory {
    if (sameViewport(leaving, dest)) {
        return h;
    }
    const top = h.back[h.back.length - 1];
    const back = top && sameViewport(top, leaving) ? h.back : [...h.back, leaving];
    return { path: h.path, back: back.slice(Math.max(0, back.length - max)), forward: [] };
}

/** The history after a discrete move in the view at `path`. Nothing is
 *  recorded while the history is off (config.locked: the history is for an
 *  operator, and a locked view has none, only scripts, whose tour would fill
 *  it), or when the position left was shown in another view (a script that
 *  writes config.viewPath and state.target together). */
export function historyRecord(h: PzHistory, path: string, leaving: PzViewport, leavingPath: string,
                              dest: PzViewport, flags: PzGestureFlags): PzHistory {
    const cur = historyFor(h, path);
    if (!gestureAllowed('history', flags) || leavingPath !== path) {
        return cur;
    }
    return historyPush(cur, leaving, dest);
}

/** One step back (`dir` -1) or forward (+1) from `here`: the destination and
 *  the history after it, or null when there is nowhere to go. Entries that
 *  land on `here` once clamped (the user panned back onto one, or a resize
 *  moved the pan bounds) are skipped, so a step always moves. `here` goes
 *  onto the other stack, so the opposite step returns to it. */
export function historyStep(h: PzHistory, here: PzViewport, dir: -1 | 1,
                            clamp: (v: PzViewport) => PzViewport = (v) => v):
    { dest: PzViewport; history: PzHistory } | null {
    const from = (dir < 0 ? h.back : h.forward).slice();
    let dest = from.pop();
    while (dest && sameViewport(clamp(dest), here)) {
        dest = from.pop();
    }
    if (!dest) {
        return null;
    }
    const to = [...(dir < 0 ? h.forward : h.back), here];
    return {
        dest,
        history: dir < 0 ? { path: h.path, back: from, forward: to } : { path: h.path, back: to, forward: from }
    };
}

/** Whether a step in `dir` would move (drives the buttons' disabled state). */
export function canStep(h: PzHistory, here: PzViewport, dir: -1 | 1,
                        clamp?: (v: PzViewport) => PzViewport): boolean {
    return historyStep(h, here, dir, clamp) !== null;
}

/** What writePzState needs of the component's props tree (PropertyTree). */
export interface PzStateStore {
    read(path?: string, defaultValue?: any): any;
    write(path: string, value: any): void;
}

/** Write zoom and center as their own keys, the way they are bound and the
 *  way the other components write state; `target` is left alone. When
 *  `state` itself is not an object (a binding on the whole of it gave null),
 *  a per-key write has nothing to write into and PropertyTree throws, so the
 *  whole object is written instead. */
export function writePzState(store: PzStateStore, vp: PzViewport): void {
    const center = { x: Math.round(vp.center.x), y: Math.round(vp.center.y) };
    const state = store.read('state');
    if (state === null || typeof state !== 'object' || Array.isArray(state)) {
        store.write('state', { zoom: vp.zoom, center, target: '' });
        return;
    }
    store.write('state.zoom', vp.zoom);
    store.write('state.center', center);
}

/** The viewport's two-way state write. Gestures write through it, debounced
 *  while they last, and it tells the echo of our own write apart from a change
 *  made elsewhere (a script, or another view bound to the same property), so
 *  only the latter animates. The signature rounds like the write does. */
export class PzStateWriter {
    private last = '';
    private pending: ReturnType<typeof setTimeout> | null = null;

    constructor(private readonly send: (vp: PzViewport) => void) {}

    private static sig(vp: PzViewport): string {
        return `${vp.zoom.toFixed(4)}|${Math.round(vp.center.x)}|${Math.round(vp.center.y)}`;
    }

    /** Write `vp` after `delayMs` (0 = now). A newer write replaces a pending
     *  one, and a write of what we wrote last is skipped. */
    write(vp: PzViewport, delayMs: number = 0): void {
        this.cancel();
        const flush = (): void => {
            this.pending = null;
            const sig = PzStateWriter.sig(vp);
            if (sig !== this.last) {
                this.last = sig;
                this.send(vp);
            }
        };
        if (delayMs > 0) {
            this.pending = setTimeout(flush, delayMs);
        } else {
            flush();
        }
    }

    /** A state change arrived: true when it is the echo of our own last write.
     *  Anything else came from elsewhere and wins: a pending write is dropped,
     *  because it was aimed from the old state, and the next write always goes
     *  out, because the state no longer holds what we wrote last. */
    received(vp: PzViewport): boolean {
        if (PzStateWriter.sig(vp) === this.last) {
            return true;
        }
        this.cancel();
        this.last = '';
        return false;
    }

    /** True when writing `a` would put `b` in the state: the same values once
     *  rounded like the write. A draft that matches its state has landed; a
     *  stricter test leaves drafts behind whose write was skipped as a repeat. */
    static matches(a: PzViewport, b: PzViewport): boolean {
        return PzStateWriter.sig(a) === PzStateWriter.sig(b);
    }

    /** Make the next write go out even if it repeats the last one. */
    forget(): void {
        this.last = '';
    }

    /** Drop a pending write. */
    cancel(): void {
        if (this.pending !== null) {
            clearTimeout(this.pending);
            this.pending = null;
        }
    }
}
