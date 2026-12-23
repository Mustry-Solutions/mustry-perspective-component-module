// The box-zoom rectangle while it is being drawn. Pure presentation: the
// gesture lives in PanZoomGestureController and the geometry in panZoomLogic.
import * as React from 'react';
import { PzRect } from './panZoomLogic';

export function BoxZoomRect(p: { rect: PzRect | null }): React.ReactElement | null {
    if (!p.rect) {
        return null;
    }
    const { x, y, w, h } = p.rect;
    return <div className="mustry-pz-box" aria-hidden="true" style={{ left: x, top: y, width: w, height: h }} />;
}
