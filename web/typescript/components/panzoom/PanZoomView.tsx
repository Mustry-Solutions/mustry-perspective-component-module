import * as React from 'react';
import {
    Component,
    ComponentMeta,
    ComponentProps,
    PComponent,
    PropertyTree,
    Size2d,
    View,
    ViewStateType
} from '@inductiveautomation/perspective-client';
import { PzLabels, pzLabelBase } from '../../shared/labelPacks';
import {
    PzHistory, PzPoi, PzPoint, PzRect, PzStateWriter, PzViewport, canStep, clampCenter, clampZoom,
    contentFullyVisible, contentToViewportPt, emptyHistory, fitZoom,
    flyStep, gestureAllowed, glideFrame, historyFor, historyRecord, historyStep, homeViewport, minimapAnchor, minimapGrabOffset,
    minimapLayout, minimapMaxBox, minimapViewRect, panBy, resolveViewport, rubberBandCenter, viewTransform, writePzState, zoomAt
} from './panZoomLogic';
import { PanZoomGestureController } from './panZoomGestureController';
import { Minimap } from './Minimap';
import { BoxZoomRect } from './BoxZoomRect';
import { PoiOverlays } from './PoiOverlays';
import { PoiColorProbe } from './poiColorProbe';
import { poiAlertMarks } from './poiAlertLogic';
import { MinimapSnapshot } from './minimapSnapshot';
import { PanZoomProps, mapPanZoomProps } from './panZoomProps';
import { PzZoomLevel, zoomStepReady } from './zoomLevelLogic';

// Must match PanZoomView.COMPONENT_ID on the Java side.
export const COMPONENT_TYPE = 'mustrysolutions.perspective.display.panzoomview';

interface PanZoomState {
    viewportW: number;
    viewportH: number;
    // Local echo of the viewport while navigating: gestures write here for
    // instant feedback; the two-way state.zoom/center write is debounced and
    // the draft clears once the props echo it back (house draft pattern).
    draft: PzViewport | null;
    viewState: string;
    // the embedded view's reported size, used when config.contentWidth/Height is 0 (auto)
    measuredW: number;
    measuredH: number;
    box: PzRect | null;   // the box-zoom rectangle being drawn
    history: PzHistory;   // back/forward: the positions left by discrete moves
    // the config.viewPath the reported size and load state belong to: after a
    // swap they describe the previous view until the new one reports
    measuredFor: string;
    viewStateFor: string;
}

/**
 * Embeds any Perspective view (config.viewPath + viewParams) inside a clipped,
 * pannable, zoomable viewport. `state.zoom`/`state.center` are two-way: bind or
 * script them to fly the viewport ("center on Pump 3 on alarm"). config.home is
 * the reset target (zoom 0 = fit; x/y -1 = content center). Drag pans past a
 * threshold, so clicks INSIDE the embedded view keep working; wheel zooms
 * toward the cursor.
 */
export class PanZoomView extends Component<ComponentProps<PanZoomProps>, PanZoomState> {

    private viewportRef = React.createRef<HTMLDivElement>();
    private resizeObs: ResizeObserver | null = null;
    // Debounced two-way write of zoom/center, and echo detection for it.
    private writer = new PzStateWriter((vpt) => writePzState(this.props.store.props, vpt));
    // fly-to animation (visual only — the target is already in props)
    private flyRaf = 0;
    private flyTimeout = 0;
    private flyTarget: PzViewport | null = null;   // where the running flight lands
    // inertia glide after a flick
    private glideRaf = 0;
    private miniRef = React.createRef<HTMLDivElement>();
    private contentRef = React.createRef<HTMLDivElement>();
    // the minimap's content preview: an inert clone of the embedded view
    private snapshot = new MinimapSnapshot(() => this.contentRef.current);
    private pendingTarget = '';   // state.target pre-set before the first measure
    // checks POI colours as drawn here, so an invisible one is ignored
    private colorProbe = new PoiColorProbe();
    private externalMove = false;  // an external state write arrived; fly there after this render
    // the config.zoomLevels step passed to the embedded view
    private zoomLevel = new PzZoomLevel();

    // Pan/pinch/wheel/double-click live in the controller; it reads the live
    // viewport and hands releases back to the animation machinery here.
    private gestures = new PanZoomGestureController({
        env: () => {
            const p = this.props.props;
            const c = this.cs();
            return {
                minZoom: p.minZoom, maxZoom: p.maxZoom, zoomStep: p.zoomStep,
                wheelZoom: p.wheelZoom, doubleClickZoom: p.doubleClickZoom, boxZoom: p.boxZoom, locked: p.locked,
                contentW: c.w, contentH: c.h,
                viewportW: this.state.viewportW, viewportH: this.state.viewportH
            };
        },
        vp: () => this.vp(),
        motionActive: () => !!(this.flyRaf || this.glideRaf),
        apply: (next, immediate, soft) => this.applyViewport(next, immediate, soft),
        springBack: (from, to) => this.animateTo(from, to, 220),
        glide: (vx, vy) => this.startGlide(vx, vy),
        boxPreview: (box) => this.setState({ box }),
        boxZoom: (target) => this.jump(target, true),
        jump: (next) => this.jump(next, false)
    });

    constructor(props: ComponentProps<PanZoomProps>) {
        super(props);
        this.state = {
            viewportW: 0, viewportH: 0, draft: null, viewState: '', measuredW: 0, measuredH: 0, box: null,
            history: emptyHistory(props.props.viewPath), measuredFor: '', viewStateFor: ''
        };
    }

    componentDidMount(): void {
        this.measure();
        const el = this.viewportRef.current;
        if (typeof ResizeObserver !== 'undefined' && el) {
            this.resizeObs = new ResizeObserver(() => this.measure());
            this.resizeObs.observe(el);
        }
        if (el) {
            this.gestures.attach(el);   // wheel/move/up/cancel — native, see the controller
        }
        // a target pre-set before we can measure flies once the size is known
        if (this.props.props.target) {
            this.pendingTarget = this.props.props.target;
        }
        this.syncSnapshot();
        this.syncZoomLevelOutput();
    }

    /** Props about to change; a setState here lands in the same render.
     *
     *  An EXTERNAL state write (script, binding, sync-group partner), not the
     *  echo of our own write, animates the viewport to the new target. It is
     *  caught here, before the render, so the draft holds the position on
     *  screen: a render at the destination would hand the embedded view the
     *  destination's zoom step, and a state.target written in the same batch
     *  would start its flight from the destination instead of from the screen.
     *
     *  A new config.viewPath starts the history over, also when it later
     *  changes back: its positions belong to the view shown at the time.
     *
     *  Both live here because getDerivedStateFromProps cannot reach the writer
     *  that tells our own echo apart, and React skips this method on a class
     *  that has getDerivedStateFromProps. */
    // eslint-disable-next-line @eslint-react/no-unsafe-component-will-receive-props
    UNSAFE_componentWillReceiveProps(next: ComponentProps<PanZoomProps>): void {
        const p = next.props;
        const q = this.props.props;
        if (p.viewPath !== this.state.history.path) {
            this.setState({ history: emptyHistory(p.viewPath) });
        }
        const changed = Math.abs(p.zoom - q.zoom) > 1e-6
            || Math.abs(p.center.x - q.center.x) > 0.5
            || Math.abs(p.center.y - q.center.y) > 0.5;
        if (changed && !this.writer.received({ zoom: p.zoom, center: p.center })) {
            this.externalMove = true;
            if (!this.state.draft) {
                this.setState({ draft: this.resolveFor(q.zoom, q.center) });
            }
        }
    }

    componentDidUpdate(prevProps: ComponentProps<PanZoomProps>): void {
        const p = this.props.props;
        const q = prevProps.props;
        // Where the operator was before this update, taken before startFly below
        // sets a new flight: a script that writes state.zoom/center and
        // state.target together must not record its own stop as the position left.
        const before: PzViewport = this.flyRaf && this.flyTarget
            ? this.flyTarget : this.state.draft || this.resolveFor(q.zoom, q.center);
        const m = p.minimap, pm = prevProps.props.minimap;
        if (m.show !== pm.show || m.preview !== pm.preview) {
            this.syncSnapshot();
        }
        const d = this.state.draft;
        if (d && !this.flyRaf && PzStateWriter.matches(d, { zoom: p.zoom, center: p.center })) {
            this.setState({ draft: null });   // the write echoed back; props lead again
        }
        if (this.externalMove) {
            this.externalMove = false;
            this.startFly(q);
        }
        // A name written to state.target flies to that POI (and clears the target
        // so the same name can be written again).
        if (p.target && p.target !== q.target && !this.pendingTarget) {
            const poi = p.pois.find((x) => x.name === p.target);
            if (poi) {
                // the position left was shown in the previous view when the same
                // write also replaced config.viewPath
                this.jump(this.poiViewport(poi), true, { vp: before, path: q.viewPath });
            } else {
                this.props.store.props.write('state.target', '');
            }
        }
        this.syncZoomLevelOutput();
    }

    /** Mirror the step the last render passed to the embedded view, for other
     *  components to bind to. Written only when it changes. */
    private syncZoomLevelOutput(): void {
        if (!this.zoomStepReady()) {
            return;
        }
        const level = this.zoomLevel.level;
        if (level !== this.props.props.outputZoomLevel) {
            this.props.store.props.write('output.zoomLevel', level);
        }
    }

    componentWillUnmount(): void {
        this.gestures.dispose();
        this.snapshot.dispose();
        this.cancelMotion();
        if (this.resizeObs) {
            this.resizeObs.disconnect();
        }
        this.writer.cancel();
    }

    private measure(): void {
        const el = this.viewportRef.current;
        if (el && (el.clientWidth !== this.state.viewportW || el.clientHeight !== this.state.viewportH)) {
            const viewportW = el.clientWidth;
            this.setState({ viewportW, viewportH: el.clientHeight }, () => {
                if (this.pendingTarget && viewportW > 0) {
                    const poi = this.props.props.pois.find((x) => x.name === this.pendingTarget);
                    this.pendingTarget = '';
                    // not a jump: the view was never shown anywhere else to go back to
                    if (poi) {
                        this.flyTo(this.poiViewport(poi));
                    } else {
                        this.props.store.props.write('state.target', '');
                    }
                }
            });
        }
    }

    /** True once the content size is known: either configured, or reported by the
     *  embedded view. Auto-sizing depends on the view reporting a size, and a
     *  fixed-mode coordinate container may never do so. */
    private measured(): boolean {
        const p = this.props.props;
        return (p.contentWidth > 0 || this.state.measuredW > 0)
            && (p.contentHeight > 0 || this.state.measuredH > 0);
    }

    /** The zoom step goes out only once the sizes are known (see zoomStepReady):
     *  a wrong first step shows every label of a zoomed-out view until the
     *  next one arrives. */
    private zoomStepReady(): boolean {
        const p = this.props.props;
        const s = this.state;
        return zoomStepReady({
            viewportW: s.viewportW, viewportH: s.viewportH,
            contentW: p.contentWidth, contentH: p.contentHeight, viewPath: p.viewPath,
            measuredW: s.measuredW, measuredH: s.measuredH, measuredFor: s.measuredFor,
            viewState: s.viewState, viewStateFor: s.viewStateFor
        });
    }

    /** The effective content size: the configured one, or — when configured 0
     *  (auto) — the size the embedded view reported. Until a size is known the
     *  viewport stands in, so fit resolves to 1:1 and the content is not framed
     *  inside an invented canvas. A fixed guess here is what drew an empty box
     *  around views that never report a size. */
    private cs(): { w: number; h: number } {
        const p = this.props.props;
        return {
            w: p.contentWidth > 0 ? p.contentWidth : (this.state.measuredW || this.state.viewportW || 1),
            h: p.contentHeight > 0 ? p.contentHeight : (this.state.measuredH || this.state.viewportH || 1)
        };
    }

    /** The viewport being displayed: the in-flight draft, else the two-way state. */
    private vp(): PzViewport {
        if (this.state.draft) {
            return this.state.draft;
        }
        const p = this.props.props;
        return this.resolveFor(p.zoom, p.center);
    }

    private resolveFor(zoom: number, center: PzPoint): PzViewport {
        const p = this.props.props;
        const c = this.cs();
        return resolveViewport(zoom, center, p.home, c.w, c.h,
            this.state.viewportW, this.state.viewportH, p.minZoom, p.maxZoom);
    }

    private reducedMotion(): boolean {
        return typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // --- fly-to animation ------------------------------------------------------------
    private cancelFly(): void {
        if (this.flyRaf) {
            window.cancelAnimationFrame(this.flyRaf);
            this.flyRaf = 0;
        }
        if (this.flyTimeout) {
            window.clearTimeout(this.flyTimeout);
            this.flyTimeout = 0;
        }
        this.flyTarget = null;
    }

    private cancelGlide(): void {
        if (this.glideRaf) {
            window.cancelAnimationFrame(this.glideRaf);
            this.glideRaf = 0;
        }
    }

    /** Stop every viewport animation (fly + glide). */
    private cancelMotion(): void {
        this.cancelFly();
        this.cancelGlide();
    }

    /** Animate from what's on screen to the (already-in-props) target. Visual only:
     *  the draft interpolates and then clears so props lead again — no state writes. */
    private startFly(prev: PanZoomProps): void {
        const from = this.state.draft || this.resolveFor(prev.zoom, prev.center);
        const p = this.props.props;
        this.animateTo(from, this.resolveFor(p.zoom, p.center));
    }

    private animateTo(from: PzViewport, target: PzViewport, ms: number = this.props.props.flyToMs): void {
        this.cancelMotion();
        // rAF doesn't fire in background/hidden tabs — snap there instead of animating
        if (ms <= 0 || this.state.viewportW <= 0 || document.hidden || this.reducedMotion()) {
            this.setState({ draft: null });
            return;
        }
        if (Math.abs(from.zoom - target.zoom) < 1e-6
            && Math.abs(from.center.x - target.center.x) < 0.5
            && Math.abs(from.center.y - target.center.y) < 0.5) {
            this.setState({ draft: null });
            return;
        }
        // hold the starting position until the first frame — without this, the
        // render carrying the already-written target props would FLASH the
        // destination before the flight begins
        this.setState({ draft: from });
        this.flyTarget = target;
        const t0 = performance.now();
        const step = (now: number): void => {
            const k = (now - t0) / ms;
            if (k >= 1) {
                this.flyRaf = 0;
                this.cancelFly();
                this.setState({ draft: null });   // land exactly on the props target
                return;
            }
            this.setState({ draft: flyStep(from, target, k) });
            this.flyRaf = window.requestAnimationFrame(step);
        };
        this.flyRaf = window.requestAnimationFrame(step);
        // safety net: if rAF stalls (tab hidden mid-flight), land after the duration
        this.flyTimeout = window.setTimeout(() => {
            if (this.flyRaf) {
                window.cancelAnimationFrame(this.flyRaf);
                this.flyRaf = 0;
                this.setState({ draft: null });
            }
        }, ms + 250);
    }

    /** Glide out a flick with exponential decay; a wall zeroes that axis. The final
     *  position is written when the glide comes to rest. */
    private startGlide(vx: number, vy: number): void {
        if (document.hidden || this.reducedMotion()) {
            return;
        }
        let last = performance.now();
        const step = (now: number): void => {
            const dt = Math.min(64, now - last);
            last = now;
            const fx = glideFrame(vx, dt);
            const fy = glideFrame(vy, dt);
            vx = fx.v;
            vy = fy.v;
            const c = this.cs();
            const cur = this.vp();
            const un = panBy(cur, fx.dist, fy.dist);
            const next: PzViewport = {
                zoom: un.zoom,
                center: clampCenter(un.center, un.zoom, c.w, c.h, this.state.viewportW, this.state.viewportH)
            };
            if (Math.abs(next.center.x - un.center.x) > 0.01) {
                vx = 0;
            }
            if (Math.abs(next.center.y - un.center.y) > 0.01) {
                vy = 0;
            }
            this.setState({ draft: next });
            if (Math.hypot(vx, vy) < 0.02) {
                this.glideRaf = 0;
                this.writer.write(next);
                return;
            }
            this.glideRaf = window.requestAnimationFrame(step);
        };
        this.glideRaf = window.requestAnimationFrame(step);
    }

    /** Show `next` immediately and write it (debounced) to the two-way state.
     *  `soft` (live drags) rubber-bands the DRAFT past the pan bounds for feel;
     *  the write is always the hard-clamped position. */
    private applyViewport(next: PzViewport, immediate: boolean = false, soft: boolean = false): void {
        this.cancelMotion();   // a gesture always takes over from an in-flight animation
        const p = this.props.props;
        const c = this.cs();
        const zoom = clampZoom(next.zoom, p.minZoom, p.maxZoom);
        const clamped: PzViewport = {
            zoom,
            center: clampCenter(next.center, zoom, c.w, c.h, this.state.viewportW, this.state.viewportH)
        };
        this.setState((s) => ({
            draft: soft
                ? { zoom, center: rubberBandCenter(next.center, zoom, c.w, c.h, s.viewportW, s.viewportH) }
                : clamped
        }));
        this.writer.write(clamped, immediate ? 0 : 200);
    }

    /** Where a POI flies to (zoom 0 keeps the current zoom). */
    private poiViewport(poi: PzPoi): PzViewport {
        return { zoom: poi.zoom > 0 ? poi.zoom : this.vp().zoom, center: { x: poi.x, y: poi.y } };
    }

    /** A viewport clamped to the zoom limits and the pan bounds. */
    private clampVp = (v: PzViewport): PzViewport => {
        const p = this.props.props;
        const c = this.cs();
        const zoom = clampZoom(v.zoom, p.minZoom, p.maxZoom);
        return { zoom, center: clampCenter(v.center, zoom, c.w, c.h, this.state.viewportW, this.state.viewportH) };
    };

    /** The back/forward history of the view shown now (empty after a viewPath change). */
    private history(): PzHistory {
        return historyFor(this.state.history, this.props.props.viewPath);
    }

    /** The position a jump leaves: mid-flight that is where the flight lands
     *  (already in props), not the point in the air the user happened to see. */
    private here(): PzViewport {
        return this.flyRaf && this.flyTarget ? this.flyTarget : this.vp();
    }

    /** Every discrete move (POI pick, state.target, home, fit, minimap jump,
     *  double-click, box zoom) goes through here, so each one records the
     *  position it leaves, the way a browser does. Back/forward call flyTo
     *  directly: travelling through the history must not add to it. Plain
     *  pans, wheel ticks, pinches, the +/- buttons and state.zoom/center
     *  writes don't come here. */
    private jump(dest: PzViewport, fly: boolean,
                 from: { vp: PzViewport; path: string } = { vp: this.here(), path: this.props.props.viewPath }): void {
        const p = this.props.props;
        const to = this.clampVp(dest);
        this.setState((s) => ({ history: historyRecord(s.history, p.viewPath, from.vp, from.path, to, p) }));
        if (fly) {
            this.flyTo(to);
        } else {
            this.applyViewport(to, true);
        }
    }

    /** Back (-1) or forward (+1) through the history. */
    private step(dir: -1 | 1): void {
        if (!gestureAllowed('history', this.props.props)) {
            return;
        }
        const r = historyStep(this.history(), this.here(), dir, this.clampVp);
        if (r) {
            this.setState({ history: r.history });
            this.flyTo(r.dest);
        }
    }

    /** Fly to a destination the component picked itself (a POI, a box zoom, a
     *  history step): write it (our own write, so its echo doesn't fly again),
     *  clear the target in the same batch, and play the flight locally. */
    private flyTo(dest: PzViewport): void {
        const cur = this.vp();
        const target = this.clampVp(dest);
        // The write reaches the props a moment later, and until then they hold
        // the old position: the draft holds what is shown instead. The flight
        // starts from here; without one it is set to the target below.
        this.setState({ draft: cur });
        this.writer.forget();   // force the write even if we're already there
        // write() also drops a gesture's pending write (a wheel tick just before
        // Back), which would land after this one and pull the view back
        this.writer.write(target);
        if (this.props.props.target) {
            // so the same name can fly again; the writes above and this one leave
            // in one sync message
            this.props.store.props.write('state.target', '');
        }
        this.animateTo(cur, target);
        if (!this.flyRaf) {
            // No flight (flyToMs 0, reduced motion, hidden tab, already there):
            // animateTo cleared the draft, so the render before the write comes
            // back would show the old props, and hand the embedded view their
            // zoom step. componentDidUpdate clears this once the props match,
            // which is at once when they already do. Not in animateTo: an
            // external write of zoom 0 (fit) never matches a resolved draft.
            this.setState({ draft: target });
        }
    }

    /** A POI the operator picked (edge indicator, minimap dot, Go-to list). Kept
     *  apart from the state.target path, which scripts use: scripts are never gated. */
    private pickPoi = (poi: PzPoi): void => {
        if (gestureAllowed('poi', this.props.props)) {
            this.jump(this.poiViewport(poi), true);
        }
    };

    // --- controls -----------------------------------------------------------------
    private zoomStepBy(dir: 1 | -1): void {
        const p = this.props.props;
        const cur = this.vp();
        const nextZoom = clampZoom(dir > 0 ? cur.zoom * p.zoomStep : cur.zoom / p.zoomStep, p.minZoom, p.maxZoom);
        const centerPt = { x: this.state.viewportW / 2, y: this.state.viewportH / 2 };
        this.applyViewport(zoomAt(cur, centerPt, nextZoom, this.state.viewportW, this.state.viewportH), true);
    }

    private goHome = (): void => {
        const p = this.props.props;
        const c = this.cs();
        this.jump(homeViewport(p.home, c.w, c.h,
            this.state.viewportW, this.state.viewportH, p.minZoom, p.maxZoom), false);
    };

    private fit = (): void => {
        const p = this.props.props;
        const c = this.cs();
        const zoom = clampZoom(fitZoom(c.w, c.h, this.state.viewportW, this.state.viewportH),
            p.minZoom, p.maxZoom);
        this.jump({ zoom, center: { x: c.w / 2, y: c.h / 2 } }, false);
    };

    // --- minimap --------------------------------------------------------------------
    private onMiniPointerDown = (e: React.PointerEvent, scale: number): void => {
        e.stopPropagation();   // never starts a viewport pan
        const el = this.miniRef.current;
        if (!el || !gestureAllowed('minimap', this.props.props)
            || (e.pointerType === 'mouse' && e.button !== 0)
            || (e.target instanceof Element && e.target.closest('.mustry-pz-mini-poi'))) {
            return;   // a POI dot flies there on click instead
        }
        // minimap px, measured from the padding box the children are laid out in
        const toMini = (clientX: number, clientY: number): PzPoint => {
            const rect = el.getBoundingClientRect();
            return { x: clientX - rect.left - el.clientLeft, y: clientY - rect.top - el.clientTop };
        };
        // pressed on the view rectangle: drag it from where it was grabbed; elsewhere: jump there
        const grab = minimapGrabOffset(toMini(e.clientX, e.clientY),
            minimapViewRect(this.vp(), this.state.viewportW, this.state.viewportH, scale));
        const toCenter = (clientX: number, clientY: number): PzPoint => {
            const m = toMini(clientX, clientY);
            return { x: (m.x - grab.x) / scale, y: (m.y - grab.y) / scale };
        };
        // a press beside the view rectangle jumps (recorded); on it, nothing moves yet
        this.jump({ zoom: this.vp().zoom, center: toCenter(e.clientX, e.clientY) }, false);
        try {
            el.setPointerCapture(e.pointerId);
        } catch (ignored) { /* ignore */ }
        const move = (ev: PointerEvent): void => {
            this.applyViewport({ zoom: this.vp().zoom, center: toCenter(ev.clientX, ev.clientY) });
        };
        const up = (ev: PointerEvent): void => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            this.applyViewport({ zoom: this.vp().zoom, center: toCenter(ev.clientX, ev.clientY) }, true);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    };

    /** Only pay for the preview while a minimap can show it. */
    private syncSnapshot(): void {
        const p = this.props.props;
        if (p.minimap.show && p.minimap.preview) {
            this.snapshot.watch();
        } else {
            this.snapshot.dispose();
        }
    }

    // stable callback ref: the minimap (and so the preview host) unmounts while the content fits
    private previewHost = (el: HTMLDivElement | null): void => this.snapshot.attach(el);

    /** The minimap hides itself while the whole content is visible. */
    private minimapShown(vp: PzViewport): boolean {
        const c = this.cs();
        return this.props.props.minimap.show && this.state.viewportW > 0
            && !contentFullyVisible(vp, c.w, c.h, this.state.viewportW, this.state.viewportH);
    }

    private minimapPlacement(): ReturnType<typeof minimapAnchor> {
        const p = this.props.props;
        return minimapAnchor(p.minimap.position, this.controlsShown(), p.showPoiList && p.pois.length > 0);
    }

    private renderMinimap(vp: PzViewport): React.ReactNode {
        const p = this.props.props;
        const c = this.cs();
        if (!this.minimapShown(vp)) {
            return null;
        }
        const box = minimapMaxBox(p.minimap.width, p.minimap.height, this.state.viewportW, this.state.viewportH);
        const layout = minimapLayout(c.w, c.h, box.w, box.h);
        const { badgeRight, ...anchor } = this.minimapPlacement();
        return (
            <Minimap
                rootRef={this.miniRef}
                previewRef={this.previewHost}
                label={this.labels().overview}
                anchor={anchor}
                layout={layout}
                viewRect={minimapViewRect(vp, this.state.viewportW, this.state.viewportH, layout.scale)}
                contentW={c.w}
                contentH={c.h}
                preview={p.minimap.preview}
                pois={p.pois}
                resolveColor={this.colorProbe.resolve}
                onPointerDown={this.onMiniPointerDown}
                onPoiClick={this.pickPoi}
            />
        );
    }

    // --- POIs -----------------------------------------------------------------------
    /** Flagged POIs: a pulse ring where visible, a clickable edge indicator where not. */
    private renderPoiOverlays(vp: PzViewport): React.ReactNode {
        const { viewportW, viewportH } = this.state;
        if (viewportW <= 0) {
            return null;
        }
        const marks = poiAlertMarks(this.props.props.pois,
            (pt) => contentToViewportPt(pt, vp, viewportW, viewportH), viewportW, viewportH, this.colorProbe.resolve);
        return <PoiOverlays {...marks} labels={this.labels()} onFly={this.pickPoi} />;
    }

    private renderPoiList(): React.ReactNode {
        const p = this.props.props;
        if (!p.showPoiList || p.pois.length === 0) {
            return null;
        }
        const L = this.labels();
        return (
            <select
                className="mustry-pz-poi-select"
                value=""
                aria-label={L.goTo}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => {
                    const poi = p.pois.find((x) => x.name === e.target.value);
                    if (poi) {
                        this.pickPoi(poi);
                    }
                }}
            >
                <option value="" disabled hidden>{L.goTo}</option>
                {p.pois.map((poi, i) => <option key={i} value={poi.name}>{poi.name}</option>)}
            </select>
        );
    }

    // --- rendering ------------------------------------------------------------------
    private labels(): PzLabels {
        return pzLabelBase(this.props.props.locale);
    }

    /** Locked hides the controls rather than leaving buttons that do nothing. */
    private controlsShown(): boolean {
        const p = this.props.props;
        return p.showControls && gestureAllowed('controls', p);
    }

    private renderControls(): React.ReactNode {
        if (!this.controlsShown()) {
            return null;
        }
        const L = this.labels();
        const here = this.here();
        return (
            <div className="mustry-pz-controls">
                <button type="button" title={L.zoomIn} aria-label={L.zoomIn} onClick={() => this.zoomStepBy(1)}>+</button>
                <button type="button" title={L.zoomOut} aria-label={L.zoomOut} onClick={() => this.zoomStepBy(-1)}>−</button>
                <button type="button" title={L.home} aria-label={L.home} onClick={this.goHome}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3 11h2v8h5v-5h4v5h5v-8h2z" /></svg>
                </button>
                <button type="button" title={L.fit} aria-label={L.fit} onClick={this.fit}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5v2H6v3H4zm11-5h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z" /></svg>
                </button>
                <button type="button" className="mustry-pz-back" title={L.back} aria-label={L.back}
                        disabled={!canStep(this.history(), here, -1, this.clampVp)} onClick={() => this.step(-1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
                </button>
                <button type="button" className="mustry-pz-forward" title={L.forward} aria-label={L.forward}
                        disabled={!canStep(this.history(), here, 1, this.clampVp)} onClick={() => this.step(1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z" /></svg>
                </button>
            </div>
        );
    }

    render(): React.ReactNode {
        const p = this.props.props;
        const store = this.props.store;
        const client = store.clientStore;
        const c = this.cs();
        const auto = p.contentWidth <= 0 || p.contentHeight <= 0;
        const vp = this.vp();
        const t = viewTransform(vp, this.state.viewportW, this.state.viewportH);
        const mountPath = `${store.view.mountPath}.pz${store.addressPath.join('_')}`;
        // the hysteresis band is for a pinch, the one input that can rest on a threshold
        const params = this.zoomStepReady()
            ? this.zoomLevel.params(p.viewParams, p.zoomLevels, p.zoomLevelParam, vp.zoom, this.gestures.pinching)
            : p.viewParams;
        return (
            <div {...this.props.emit({ classes: ['mustry-panzoom'] })}>
                <span className="mustry-pz-color-probe" ref={this.colorProbe.attach} aria-hidden="true"><span /></span>
                <div
                    className={`mustry-pz-viewport${p.locked ? ' mustry-pz-locked' : ''}`}
                    ref={this.viewportRef}
                    onPointerDown={this.gestures.pointerDown}
                    onDoubleClick={this.gestures.doubleClick}
                >
                    <div
                        ref={this.contentRef}
                        className={`mustry-pz-content${this.measured() ? '' : ' mustry-pz-unsized'}`}
                        style={{
                            width: c.w,
                            height: c.h,
                            transform: `translate(${t.tx}px, ${t.ty}px) scale(${t.scale})`
                        }}
                    >
                        {p.viewPath && client ? (
                            <View
                                store={client}
                                resourcePath={p.viewPath}
                                mountPath={mountPath}
                                parent={store}
                                params={params}
                                useDefaultWidth={auto}
                                useDefaultHeight={auto}
                                onViewSizeChange={(size: Size2d) => {
                                    // config 0 = auto: adopt the embedded view's own size
                                    const path = this.props.props.viewPath;
                                    if (auto && size && size.width > 0 && size.height > 0
                                        && (size.width !== this.state.measuredW || size.height !== this.state.measuredH
                                            || path !== this.state.measuredFor)) {
                                        this.setState({ measuredW: size.width, measuredH: size.height, measuredFor: path });
                                    }
                                }}
                                onViewStateChange={(vs: ViewStateType) => {
                                    const path = this.props.props.viewPath;
                                    const changed = vs !== this.state.viewState;
                                    if (changed || path !== this.state.viewStateFor) {
                                        this.setState({ viewState: vs, viewStateFor: path });
                                    }
                                    if (changed) {
                                        this.props.store.props.write('output.viewState', vs);
                                    }
                                }}
                            />
                        ) : (
                            <div className="mustry-pz-placeholder">{p.viewPath ? '' : 'config.viewPath'}</div>
                        )}
                    </div>
                    <BoxZoomRect rect={this.state.box} />
                    {this.renderPoiOverlays(vp)}
                    {this.renderControls()}
                    {this.renderPoiList()}
                    {this.renderMinimap(vp)}
                    <div
                        className={`mustry-pz-zoom-badge${this.minimapShown(vp) && this.minimapPlacement().badgeRight
                            ? ' mustry-pz-zoom-badge--right' : ''}`}
                    >
                        {Math.round(vp.zoom * 100)}%
                    </div>
                </div>
            </div>
        );
    }
}

export class PanZoomViewMeta implements ComponentMeta {

    getComponentType(): string {
        return COMPONENT_TYPE;
    }

    getViewComponent(): PComponent {
        // PComponent is typed over PlainObject props; getPropsReducer below is
        // what actually guarantees the shape this class receives.
        return PanZoomView as unknown as PComponent;
    }

    getDefaultSize(): Size2d {
        return { width: 640, height: 420 };
    }

    getPropsReducer(tree: PropertyTree): PanZoomProps {
        return mapPanZoomProps(tree);
    }
}
