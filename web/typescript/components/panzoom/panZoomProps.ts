// Prop-tree -> typed props for the Pan & Zoom View.
import { PropReader } from '../../shared/propReader';
import { PZ_MINIMAP_POSITIONS, PzHome, PzMinimapPosition, PzPoi, PzPoint } from './panZoomLogic';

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
}

export function mapPanZoomProps(tree: PropReader): PanZoomProps {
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
                flagged: !!(e && e.flagged)
            }))
            .filter((poi: PzPoi) => poi.name !== ''),
        zoom: num('state.zoom', 0),
        center: { x: num('state.center.x', 0), y: num('state.center.y', 0) },
        target: tree.readString('state.target', '')
    };
}
