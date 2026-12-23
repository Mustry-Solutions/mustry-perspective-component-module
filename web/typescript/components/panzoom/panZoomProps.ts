// Prop-tree -> typed props for the Pan & Zoom View.
import { priorityIndex } from '../../shared/alarmPriority';
import { PropReader } from '../../shared/propReader';
import { PZ_MINIMAP_POSITIONS, PzHome, PzMinimapPosition, PzPoi, PzPoint } from './panZoomLogic';
import { normalizeZoomLevels } from './zoomLevelLogic';

export interface PzMinimapConfig {
    show: boolean;
    preview: boolean;              // live content preview behind the view rect
    position: PzMinimapPosition;
    width: number;                 // max box; the content aspect is kept inside it
    height: number;
}

export interface PanZoomProps {
    viewPath: string;
    viewParams: Record<string, unknown>;
    contentWidth: number;
    contentHeight: number;
    // config.zoom.* — kept flat here because `zoom` is state.zoom below
    minZoom: number;
    maxZoom: number;
    zoomStep: number;
    wheelZoom: boolean;
    doubleClickZoom: boolean;
    boxZoom: boolean;    // config.zoom.box: shift + mouse drag zooms to fit a rectangle
    locked: boolean;     // config.locked: no user gesture moves the viewport; scripts still do
    showControls: boolean;
    locale: string;
    flyToMs: number;     // externally-written state.zoom/center animate over this; 0 = snap
    minimap: PzMinimapConfig;
    showPoiList: boolean;
    home: PzHome;
    pois: PzPoi[];       // data.pois — named fly-to targets
    zoom: number;        // state.zoom (two-way; <= 0 = unset -> home)
    center: PzPoint;     // state.center (two-way, content coords)
    target: string;      // state.target (two-way) — write a POI name to fly there; cleared by the component
    zoomLevels: number[];      // config.zoomLevels, sorted thresholds; [] = no zoom step param
    zoomLevelParam: string;    // config.zoomLevelParam, the embedded view's param name for the step
    outputZoomLevel: number;   // output.zoomLevel as it stands, so the component writes only a change
}

/** A reader that never runs a path through a value that is not an object.
 *  PropertyTree logs an error and throws there, and a two-way binding whose
 *  source is missing or bad quality writes null into the prop it is bound to
 *  (state.center bound to a session property that does not exist yet, say).
 *  Such a path reads as missing instead, so it gets its default. So does a
 *  null string, which PropertyTree's readString would turn into "null". Each
 *  top-level section is read once; reading a root key never throws. */
function guarded(tree: PropReader): PropReader {
    const sections = new Map<string, unknown>();
    const blocked = Symbol('blocked');
    // The value at path, undefined when missing, or `blocked` when a parent
    // on the way is null or not an object.
    const at = (path: string): unknown => {
        const keys = path.split('.');
        const top = keys[0];
        if (!sections.has(top)) {
            sections.set(top, tree.read(top));
        }
        let cur = sections.get(top);
        for (let i = 1; i < keys.length; i++) {
            if (cur === undefined) {
                return undefined;   // missing: PropertyTree gives the default
            }
            if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) {
                return blocked;
            }
            cur = (cur as Record<string, unknown>)[keys[i]];
        }
        return cur;
    };
    const ok = (path: string): boolean => at(path) !== blocked;
    return {
        readString: (path, dflt = '') => {
            const v = at(path);
            return v === blocked || v === null ? dflt : tree.readString(path, dflt);
        },
        readBoolean: (path, dflt = false) => (ok(path) ? tree.readBoolean(path, dflt) : dflt),
        readNumber: <T>(path: string, dflt: T): T => (ok(path) ? tree.readNumber(path, dflt) : dflt),
        readArray: (path, dflt = []) => (ok(path) ? tree.readArray(path, dflt) : dflt),
        read: (path, dflt) => (path === undefined || ok(path) ? tree.read(path, dflt) : dflt)
    };
}

export function mapPanZoomProps(raw: PropReader): PanZoomProps {
    const tree = guarded(raw);
    const num = (path: string, dflt: number): number => {
        const n = tree.readNumber(path, dflt);
        return Number.isFinite(n) ? n : dflt;
    };
    const minZoom = Math.max(0.01, num('config.zoom.min', 0.1));
    const maxZoom = Math.max(minZoom, num('config.zoom.max', 8));
    return {
        viewPath: tree.readString('config.viewPath', ''),
        // readObject isn't in the reader contract; params arrive as an array of
        // {name, value} pairs OR we read known keys — simplest portable shape:
        viewParams: ((arr) => {
            const out: Record<string, unknown> = {};
            (arr || []).forEach((e: any) => {
                const k = String((e && e.name) || '');
                if (k) {
                    out[k] = e.value;
                }
            });
            return out;
        })(tree.readArray('config.viewParams', [])),
        contentWidth: Math.max(0, num('config.contentWidth', 0)),    // 0 = auto (embedded view's size)
        contentHeight: Math.max(0, num('config.contentHeight', 0)),
        minZoom,
        maxZoom,
        zoomStep: Math.min(3, Math.max(1.05, num('config.zoom.step', 1.25))),
        wheelZoom: tree.readBoolean('config.zoom.wheel', true),
        doubleClickZoom: tree.readBoolean('config.zoom.doubleClick', true),
        boxZoom: tree.readBoolean('config.zoom.box', true),
        locked: tree.readBoolean('config.locked', false),
        showControls: tree.readBoolean('config.showControls', true),
        locale: tree.readString('config.locale', ''),
        flyToMs: Math.min(5000, Math.max(0, num('config.flyToMs', 350))),
        minimap: {
            show: tree.readBoolean('config.minimap.show', true),
            preview: tree.readBoolean('config.minimap.preview', true),
            position: ((pos) => (PZ_MINIMAP_POSITIONS as string[]).includes(pos)
                ? pos as PzMinimapPosition : 'bottom-right')(tree.readString('config.minimap.position', 'bottom-right')),
            width: Math.min(640, Math.max(60, num('config.minimap.width', 160))),
            height: Math.min(480, Math.max(40, num('config.minimap.height', 110)))
        },
        showPoiList: tree.readBoolean('config.showPoiList', true),
        home: {
            x: num('config.home.x', -1),
            y: num('config.home.y', -1),
            zoom: num('config.home.zoom', 0)
        },
        pois: (tree.readArray('data.pois', []) || [])
            .map((e: any): PzPoi => ({
                name: String((e && e.name) || ''),
                x: Number(e && e.x) || 0,
                y: Number(e && e.y) || 0,
                zoom: Number(e && e.zoom) || 0,
                flagged: !!(e && e.flagged),
                // a name or 0-4: tag alarm bindings give either
                priority: priorityIndex(e && e.priority, -1),
                color: typeof (e && e.color) === 'string' ? e.color.trim() : ''
            }))
            .filter((poi: PzPoi) => poi.name !== ''),
        zoom: num('state.zoom', 0),
        center: { x: num('state.center.x', 0), y: num('state.center.y', 0) },
        target: tree.readString('state.target', ''),
        zoomLevels: normalizeZoomLevels(tree.readArray('config.zoomLevels', [])),
        zoomLevelParam: tree.readString('config.zoomLevelParam', '').trim() || 'zoomLevel',
        outputZoomLevel: num('output.zoomLevel', 0)
    };
}
