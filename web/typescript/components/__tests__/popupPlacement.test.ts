import { placePopup } from '../../shared/popupPlacement';

describe('placePopup', () => {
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
