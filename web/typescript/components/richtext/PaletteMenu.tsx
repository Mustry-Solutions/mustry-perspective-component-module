// A toolbar button that opens a palette of swatches: text colour or
// highlight. Picking a swatch hands its value to the editor, which applies it
// to the selection; the last entry removes the colour. Key handling lives in
// paletteLogic.ts, placement in shared/popupPlacement.ts.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { themeOf } from '../../shared/portalTheme';
import { placePopup } from '../../shared/popupPlacement';
import { SEALED_PORTAL_EVENTS } from '../../shared/portalSeal';
import { PALETTE_COLS, PaletteEntry, PaletteKind, paletteKey } from './paletteLogic';
import { RTE_THEME_VARS } from './SymbolMenu';

interface PaletteMenuProps {
    kind: PaletteKind;
    /** The button's tooltip and the popup's accessible name. */
    label: string;
    /** The entry that removes the colour. */
    removeLabel: string;
    entries: PaletteEntry[];
    /** The selection's colour, '' when it has none. */
    current: string;
    enabled: boolean;
    /** Apply a palette value to the selection; '' removes it. */
    onPick: (value: string) => void;
    /** Closed from inside the popup without a pick: focus back to the editor. */
    onDismiss: () => void;
}

interface PaletteMenuState {
    open: boolean;
    top: number;
    left: number;
    /** The editor's resolved theme, carried into the portal. */
    theme: React.CSSProperties;
}

// preventDefault on mousedown keeps focus (and so the selection and the
// touch keyboard) in the editor while the popup is used by pointer or touch.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

/** How a swatch shows its colour: as the letter's colour, or behind it. */
function swatchStyle(kind: PaletteKind, value: string): React.CSSProperties {
    return kind === 'color' ? { color: value } : { backgroundColor: value };
}

/**
 * The popup is position:fixed and portalled to document.body, as the symbols
 * menu is, for the same reasons (SymbolMenu.tsx): the editor clips overflow
 * and a later component would paint over it. Opened from the keyboard, focus
 * moves to the selection's swatch (arrows move, Enter or Space pick, Escape
 * or Tab close). Opened by pointer or touch, focus stays in the editor and
 * Escape just closes the popup. A page scroll or resize moves it with its
 * button; it closes once the button goes out of sight.
 */
export class PaletteMenu extends React.Component<PaletteMenuProps, PaletteMenuState> {

    private btnEl: HTMLButtonElement | null = null;
    private popEl: HTMLDivElement | null = null;
    private buttonWatch: IntersectionObserver | null = null;

    constructor(props: PaletteMenuProps) {
        super(props);
        this.state = { open: false, top: 0, left: 0, theme: {} };
    }

    componentDidUpdate(prev: PaletteMenuProps): void {
        if (this.state.open && !this.props.enabled) {
            this.closeFromOutside();
            return;
        }
        if (this.state.open && prev.entries !== this.props.entries) {
            this.place();
        }
    }

    componentWillUnmount(): void {
        this.close();
    }

    private setBtnEl = (el: HTMLButtonElement | null): void => { this.btnEl = el; };
    private setPopEl = (el: HTMLDivElement | null): void => { this.popEl = el; };

    private toggle = (e: React.MouseEvent): void => {
        if (this.state.open) {
            this.close();
            return;
        }
        if (!this.btnEl) {
            return;
        }
        const rect = this.btnEl.getBoundingClientRect();
        // A click with no pointer comes from Enter/Space on the button.
        const fromKeyboard = e.detail === 0;
        this.setState({
            open: true, theme: themeOf(this.btnEl, RTE_THEME_VARS), top: rect.bottom + 2, left: rect.left
        }, () => {
            this.place();
            if (fromKeyboard) {
                const i = this.props.entries.findIndex((x) => x.value === this.props.current);
                this.focusItem(i >= 0 ? i : 0);
            }
        });
        window.addEventListener('mousedown', this.onOutside, true);
        window.addEventListener('keydown', this.onWindowKey, true);
        window.addEventListener('scroll', this.follow, true);
        window.addEventListener('resize', this.follow, true);
        this.watchButton(this.btnEl);
    };

    /** Close once the button is scrolled or clipped out of sight (see
     *  SymbolMenu.watchButton for why an observer and why 0.99). */
    private watchButton(btn: HTMLElement): void {
        if (typeof IntersectionObserver === 'undefined') {
            return;
        }
        const WHOLE = 0.99;
        let startedWhole: boolean | null = null;
        this.buttonWatch = new IntersectionObserver((entries) => {
            entries.forEach((e) => {
                if (startedWhole === null) {
                    startedWhole = e.intersectionRatio >= WHOLE;
                }
                if (!e.isIntersecting || (startedWhole && e.intersectionRatio < WHOLE)) {
                    this.closeFromOutside();
                }
            });
        }, { threshold: [0, WHOLE] });
        this.buttonWatch.observe(btn);
    }

    /** A close nobody asked for: with focus inside the popup, hand it back
     *  to the editor, or the next keys land on <body>. */
    private closeFromOutside(): void {
        const hadFocus = this.contains(document.activeElement);
        this.close();
        if (hadFocus) {
            this.props.onDismiss();
        }
    }

    /** Measure the rendered popup and move it fully into the viewport. */
    private place(): void {
        if (!this.popEl || !this.btnEl) {
            return;
        }
        const a = this.btnEl.getBoundingClientRect();
        const el = this.popEl;
        el.style.left = '0px';
        const p = el.getBoundingClientRect();
        el.style.left = `${this.state.left}px`;
        const { top, left } = placePopup(
            { left: a.left, top: a.top, bottom: a.bottom },
            { width: p.width, height: p.height },
            { width: window.innerWidth, height: window.innerHeight }
        );
        if (top !== this.state.top || left !== this.state.left) {
            this.setState({ top, left });
        }
    }

    private close(): void {
        window.removeEventListener('mousedown', this.onOutside, true);
        window.removeEventListener('keydown', this.onWindowKey, true);
        window.removeEventListener('scroll', this.follow, true);
        window.removeEventListener('resize', this.follow, true);
        if (this.buttonWatch) {
            this.buttonWatch.disconnect();
            this.buttonWatch = null;
        }
        if (this.state.open) {
            this.setState({ open: false });
        }
    }

    private contains(t: EventTarget | null): boolean {
        return !!this.popEl && t instanceof Node && this.popEl.contains(t);
    }

    private onOutside = (e: MouseEvent): void => {
        if (this.contains(e.target) || (this.btnEl && e.target instanceof Node && this.btnEl.contains(e.target))) {
            return;
        }
        this.close();
    };

    private follow = (): void => {
        this.place();
    };

    /** Escape while focus is still in the editor (popup opened by pointer). */
    private onWindowKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape' && !this.contains(document.activeElement)) {
            this.close();
        }
    };

    private focusItem(index: number): void {
        const el = this.popEl && this.popEl.querySelector<HTMLButtonElement>(`[data-swatch="${index}"]`);
        if (el) {
            el.focus();
        }
    }

    private onMenuKey = (e: React.KeyboardEvent): void => {
        // Keys stay in the popup: the toolbar, the author's scripts on the
        // editor's root and the session never see them.
        e.stopPropagation();
        const at = (e.target as HTMLElement).getAttribute('data-swatch');
        if (at === null) {
            return;
        }
        const index = Number(at);
        const r = paletteKey(e.key, index, this.props.entries.length, PALETTE_COLS);
        if (!r) {
            return;
        }
        e.preventDefault();
        if (r.kind === 'move') {
            this.focusItem(r.index);
        } else if (r.kind === 'pick') {
            this.pick(index < this.props.entries.length ? this.props.entries[index].value : '');
        } else {
            this.close();
            this.props.onDismiss();
        }
    };

    private pick(value: string): void {
        this.close();
        this.props.onPick(value);
    }

    render(): React.ReactNode {
        const { kind, label, removeLabel, entries, current } = this.props;
        return (
            <>
                <button
                    type="button"
                    ref={this.setBtnEl}
                    className={`mustry-rte-btn mustry-rte-palette-btn mustry-rte-palette-btn--${kind}`
                        + (this.state.open ? ' mustry-rte-btn--active' : '')}
                    title={label}
                    aria-label={label}
                    aria-haspopup="menu"
                    aria-expanded={this.state.open}
                    disabled={!this.props.enabled}
                    onMouseDown={keepFocus}
                    onClick={this.toggle}
                >
                    <span className="mustry-rte-palette-glyph" aria-hidden="true">A</span>
                    {/* The bar shows the selection's colour, as office suites do. */}
                    <span className="mustry-rte-palette-bar" style={current ? { backgroundColor: current } : undefined} />
                </button>
                {this.state.open && ReactDOM.createPortal(
                    // eslint-disable-next-line jsx-a11y-x/interactive-supports-focus -- focus is on the menu items
                    <div
                        ref={this.setPopEl}
                        className={`mustry-rte-palette-pop mustry-rte-palette-pop--${kind}`}
                        role="menu"
                        aria-label={label}
                        style={{ ...this.state.theme, position: 'fixed', top: this.state.top, left: this.state.left }}
                        {...SEALED_PORTAL_EVENTS}
                        onKeyDown={this.onMenuKey}
                    >
                        <div className="mustry-rte-palette-grid" role="none">
                            {entries.map((entry, i) => (
                                <button
                                    key={entry.value}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={entry.value === current}
                                    aria-label={entry.name}
                                    title={entry.name}
                                    tabIndex={-1}
                                    data-swatch={i}
                                    className={`mustry-rte-palette-swatch${entry.value === current ? ' is-current' : ''}`}
                                    style={swatchStyle(kind, entry.value)}
                                    onMouseDown={keepFocus}
                                    onClick={() => this.pick(entry.value)}
                                >
                                    A
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            data-swatch={entries.length}
                            className="mustry-rte-palette-remove"
                            onMouseDown={keepFocus}
                            onClick={() => this.pick('')}
                        >
                            {removeLabel}
                        </button>
                    </div>,
                    document.body
                )}
            </>
        );
    }
}
