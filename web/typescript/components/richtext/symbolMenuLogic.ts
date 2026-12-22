// Pure logic behind the symbols menu (SymbolMenu.tsx): which item a key moves
// to, and where the portalled popup goes. No DOM, node-tested.

/** What a key does inside the menu. */
export type MenuKeyResult =
    | { kind: 'move'; index: number }
    /** Group list: show the focused group's symbols and focus the first one. */
    | { kind: 'open' }
    /** Symbol grid: back to the group list. */
    | { kind: 'back' }
    /** Symbol grid: insert the focused symbol. */
    | { kind: 'pick' }
    /** Close the menu; focus returns to the editor at the cursor. */
    | { kind: 'close' }
    | null;

/** A key in the group list (a vertical menu). Up/Down wrap, as menus do. */
export function groupListKey(key: string, index: number, count: number): MenuKeyResult {
    if (count <= 0) {
        return key === 'Escape' || key === 'Tab' ? { kind: 'close' } : null;
    }
    switch (key) {
        case 'ArrowDown': return { kind: 'move', index: (index + 1) % count };
        case 'ArrowUp': return { kind: 'move', index: (index - 1 + count) % count };
        case 'Home': return { kind: 'move', index: 0 };
        case 'End': return { kind: 'move', index: count - 1 };
        case 'ArrowRight':
        case 'Enter':
        case ' ': return { kind: 'open' };
        case 'Escape':
        case 'Tab': return { kind: 'close' };
        default: return null;
    }
}

/**
 * A key in a group's symbol grid (`cols` per row, row-major). Left on the
 * first column goes back to the group list, like a cascading submenu. Up and
 * Down stop at the edges instead of wrapping, so a held key never jumps from
 * the last row to the first. Enter and Space pick here rather than through
 * the button's own click: that click lands after focus is back in the editor,
 * where the same Enter would also start a new paragraph.
 */
export function symbolGridKey(key: string, index: number, count: number, cols: number): MenuKeyResult {
    const c = Math.max(1, cols);
    switch (key) {
        case 'ArrowRight': return index + 1 < count ? { kind: 'move', index: index + 1 } : null;
        case 'ArrowLeft': return index % c === 0 ? { kind: 'back' } : { kind: 'move', index: index - 1 };
        case 'ArrowDown': return index + c < count ? { kind: 'move', index: index + c } : null;
        case 'ArrowUp': return index - c >= 0 ? { kind: 'move', index: index - c } : null;
        case 'Home': return { kind: 'move', index: 0 };
        case 'End': return count > 0 ? { kind: 'move', index: count - 1 } : null;
        case 'Enter':
        case ' ': return count > 0 ? { kind: 'pick' } : null;
        case 'Escape': return { kind: 'back' };
        case 'Tab': return { kind: 'close' };
        default: return null;
    }
}

interface Rect { left: number; top: number; bottom: number }
interface Size { width: number; height: number }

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
