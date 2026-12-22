import { groupListKey, placePopup, symbolGridKey } from '../richtext/symbolMenuLogic';

describe('symbols menu: group list keys', () => {
    it('Up and Down move through the groups and wrap', () => {
        expect(groupListKey('ArrowDown', 0, 3)).toEqual({ kind: 'move', index: 1 });
        expect(groupListKey('ArrowDown', 2, 3)).toEqual({ kind: 'move', index: 0 });
        expect(groupListKey('ArrowUp', 0, 3)).toEqual({ kind: 'move', index: 2 });
        expect(groupListKey('Home', 2, 3)).toEqual({ kind: 'move', index: 0 });
        expect(groupListKey('End', 0, 3)).toEqual({ kind: 'move', index: 2 });
    });

    it('Right, Enter and Space open the group; Escape and Tab close the menu', () => {
        ['ArrowRight', 'Enter', ' '].forEach((k) => expect(groupListKey(k, 1, 3)).toEqual({ kind: 'open' }));
        ['Escape', 'Tab'].forEach((k) => expect(groupListKey(k, 1, 3)).toEqual({ kind: 'close' }));
        expect(groupListKey('ArrowLeft', 1, 3)).toBeNull();
        expect(groupListKey('a', 1, 3)).toBeNull();
    });
});

describe('symbols menu: symbol grid keys', () => {
    // 12 symbols, 5 per row: indices 0-4, 5-9, 10-11.
    const key = (k: string, i: number) => symbolGridKey(k, i, 12, 5);

    it('arrows move across and between rows, stopping at the edges', () => {
        expect(key('ArrowRight', 3)).toEqual({ kind: 'move', index: 4 });
        expect(key('ArrowRight', 11)).toBeNull();
        expect(key('ArrowDown', 2)).toEqual({ kind: 'move', index: 7 });
        expect(key('ArrowDown', 7)).toBeNull();          // 12 does not exist
        expect(key('ArrowUp', 7)).toEqual({ kind: 'move', index: 2 });
        expect(key('ArrowUp', 2)).toBeNull();
        expect(key('ArrowLeft', 7)).toEqual({ kind: 'move', index: 6 });
        expect(key('End', 0)).toEqual({ kind: 'move', index: 11 });
        expect(key('Home', 11)).toEqual({ kind: 'move', index: 0 });
    });

    it('Left on the first column and Escape go back to the groups', () => {
        expect(key('ArrowLeft', 0)).toEqual({ kind: 'back' });
        expect(key('ArrowLeft', 5)).toEqual({ kind: 'back' });
        expect(key('Escape', 7)).toEqual({ kind: 'back' });
    });

    it('Enter and Space pick, Tab closes', () => {
        expect(key('Enter', 4)).toEqual({ kind: 'pick' });
        expect(key(' ', 4)).toEqual({ kind: 'pick' });
        expect(key('Tab', 4)).toEqual({ kind: 'close' });
        expect(symbolGridKey('Enter', 0, 0, 5)).toBeNull();
    });
});

describe('symbols menu: popup placement', () => {
    const viewport = { width: 1000, height: 700 };
    const size = { width: 400, height: 300 };

    it('opens under the button, left-aligned', () => {
        expect(placePopup({ left: 100, top: 50, bottom: 76 }, size, viewport)).toEqual({ top: 78, left: 100 });
    });

    it('stays inside the right edge', () => {
        expect(placePopup({ left: 900, top: 50, bottom: 76 }, size, viewport).left).toBe(1000 - 400 - 8);
    });

    it('flips above the button when only the space above fits', () => {
        expect(placePopup({ left: 100, top: 600, bottom: 626 }, size, viewport).top).toBe(600 - 2 - 300);
    });

    it('pins to the viewport when neither side fits', () => {
        const tall = { width: 400, height: 500 };
        expect(placePopup({ left: 100, top: 300, bottom: 326 }, tall, viewport).top).toBe(700 - 500 - 8);
        expect(placePopup({ left: 100, top: 300, bottom: 326 }, { width: 400, height: 900 }, viewport).top).toBe(8);
    });
});
