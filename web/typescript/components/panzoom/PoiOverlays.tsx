// Flagged-POI marks over the viewport: a pulse ring where a flagged POI is on
// screen, a clickable edge indicator (grouped when they would overlap) where it
// is not. Pure presentation: placement, grouping and colour come from
// poiAlertLogic.ts; the fly-to lives in PanZoomView.
import * as React from 'react';
import { PzPoi } from './panZoomLogic';
import { PzAlertLabels, PzEdgeMark, PzPaint, PzPulse, edgeMarkLabel } from './poiAlertLogic';

interface PoiOverlaysProps {
    pulses: PzPulse[];
    edges: PzEdgeMark[];
    labels: PzAlertLabels;
    onFly: (poi: PzPoi) => void;
}

/** The browser's verdict on a POI's `color` (poiPaint ignores invalid ones). */
export function cssColor(value: string): boolean {
    return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('color', value);
}

/** The paint as the custom properties panzoom.scss reads. */
export function paintStyle(paint: PzPaint): React.CSSProperties {
    return { '--pz-poi': paint.fill, '--pz-poi-ink': paint.ink } as React.CSSProperties;
}

export function PoiOverlays(p: PoiOverlaysProps): React.ReactElement {
    return (
        <>
            {p.pulses.map((m) => (
                <div
                    key={`mustry-pz-pulse-${m.index}`}
                    className="mustry-pz-pulse"
                    style={{ left: m.x, top: m.y, ...paintStyle(m.paint) }}
                />
            ))}
            {p.edges.map((m) => {
                const label = edgeMarkLabel(m, p.labels);
                return (
                    <button
                        key={`mustry-pz-ind-${m.index}`}
                        type="button"
                        className="mustry-pz-indicator"
                        style={{ left: m.x, top: m.y, ...paintStyle(m.paint) }}
                        title={label}
                        aria-label={label}
                        onClick={() => p.onFly(m.poi)}
                    >
                        <svg viewBox="0 0 24 24" style={{ transform: `rotate(${m.angle}deg)` }} aria-hidden="true">
                            <path d="M8 5l8 7-8 7z" />
                        </svg>
                        <span>{m.poi.name}</span>
                        {m.count > 1 && <b className="mustry-pz-indicator__count" aria-hidden="true">{m.count}</b>}
                    </button>
                );
            })}
        </>
    );
}
