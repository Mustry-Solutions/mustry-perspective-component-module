import * as React from 'react';

const stop = (e: React.SyntheticEvent): void => e.stopPropagation();

/**
 * Spread on the root of a popup portalled to document.body. React bubbles a
 * portal's events up the component tree, not the DOM: without this, a click
 * or a key in the popup reached the component's root, where Perspective puts
 * the author's DOM event scripts (onClick, onKeyDown, ...). onKeyDown is left
 * to the popup, which stops it once it has handled the key.
 */
export const SEALED_PORTAL_EVENTS = {
    onClick: stop, onDoubleClick: stop, onContextMenu: stop,
    onMouseDown: stop, onMouseUp: stop, onMouseMove: stop, onMouseOver: stop, onMouseOut: stop,
    onKeyUp: stop, onKeyPress: stop, onFocus: stop, onBlur: stop, onWheel: stop,
    onTouchStart: stop, onTouchMove: stop, onTouchEnd: stop, onTouchCancel: stop,
    onPointerDown: stop, onPointerMove: stop, onPointerUp: stop, onPointerCancel: stop
};
