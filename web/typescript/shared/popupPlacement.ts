// Where a toolbar popup portalled to document.body goes (position: fixed).
// Pure geometry, shared by every component popup that opens from a button.

export interface Rect { left: number; top: number; bottom: number }
export interface Size { width: number; height: number }

/**
 * Top-left of a `fixed` popup anchored under a toolbar button, kept `margin`
 * inside the viewport. It opens downward and flips above the button when only
 * the space above fits it, so an editor at the bottom of a panel still shows
 * its whole menu. When neither side fits, it is pinned to the viewport edge.
 */
export function placePopup(anchor: Rect, size: Size, viewport: Size, margin: number = 8): { top: number; left: number } {
    const left = Math.max(margin, Math.min(anchor.left, viewport.width - size.width - margin));
    const below = anchor.bottom + 2;
    const above = anchor.top - 2 - size.height;
    let top: number;
    if (below + size.height <= viewport.height - margin) {
        top = below;
    } else if (above >= margin) {
        top = above;
    } else {
        top = Math.max(margin, viewport.height - size.height - margin);
    }
    return { top, left };
}
