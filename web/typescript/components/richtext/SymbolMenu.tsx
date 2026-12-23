// The toolbar's engineering symbols menu: a button that opens the symbol
// groups as a cascading menu (group list, and the active group's symbols
// beside it). Picking a symbol hands its text to the editor, which inserts it
// at the cursor. Key handling lives in symbolMenuLogic.ts, placement in
// shared/popupPlacement.ts.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { NamedSymbolGroup } from '../../shared/symbols';
import { themeOf } from '../../shared/portalTheme';
import { placePopup } from '../../shared/popupPlacement';
import { MenuKeyResult, groupListKey, symbolGridKey } from './symbolMenuLogic';

interface SymbolMenuProps {
    label: string;
    groups: NamedSymbolGroup[];
    enabled: boolean;
    /** Insert the picked symbol at the editor's cursor (and focus the editor). */
    onInsert: (text: string) => void;
    /** Closed from inside the menu without a pick: focus back to the editor. */
    onDismiss: () => void;
}

interface SymbolMenuState {
    open: boolean;
    top: number;
    left: number;
    active: number;
    /** The editor's resolved theme, carried into the portal. */
    theme: React.CSSProperties;
}

/** Symbols per row in a group's grid (richtext.scss sets the same count);
 *  the arrow keys move by it. */
const COLS = 5;

/** The --rte-* variables the popup's styles read. */
const THEME_VARS = ['--rte-accent', '--rte-accent-text', '--rte-text', '--rte-muted', '--rte-border', '--rte-bg', '--rte-toolbar-bg'];

// preventDefault on mousedown keeps focus (and so the cursor and the touch
// keyboard) in the editor while the menu is used by pointer or touch.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

// React bubbles a portal's events up the component tree, not the DOM: without
// this, a click or a key in the popup reached the editor's root, where
// Perspective puts the author's DOM event scripts (onClick, onKeyDown, ...).
const stop = (e: React.SyntheticEvent): void => e.stopPropagation();
const SEALED = {
    onClick: stop, onDoubleClick: stop, onContextMenu: stop,
    onMouseDown: stop, onMouseUp: stop, onMouseMove: stop, onMouseOver: stop, onMouseOut: stop,
    onKeyUp: stop, onKeyPress: stop, onFocus: stop, onBlur: stop, onWheel: stop,
    onTouchStart: stop, onTouchMove: stop, onTouchEnd: stop, onTouchCancel: stop,
    onPointerDown: stop, onPointerMove: stop, onPointerUp: stop, onPointerCancel: stop
};

/**
 * The popup is position:fixed and portalled to document.body, as RowMenu does
 * since #254: the editor's root clips overflow, and a component later in the
 * view would otherwise paint over the menu and take its taps. Opened from the
 * keyboard, focus moves into the menu (Up/Down through the groups, Right or
 * Enter into a group, arrows across its symbols, Left or Escape back, Escape
 * or Tab out to the editor). Opened by pointer or touch, focus stays in the
 * editor and Escape just closes the menu.
 *
 * A group opens on click or tap (or keyboard focus), not on hover: the grid
 * sits beside the list at its top, so a pointer moving from a low group
 * toward its symbols crosses the groups above, and hover would switch the
 * grid under it. Click works the same for mouse and touch, the panels this
 * menu is meant for, and needs no hover-intent timer.
 */
export class SymbolMenu extends React.Component<SymbolMenuProps, SymbolMenuState> {

    private btnEl: HTMLButtonElement | null = null;
    private popEl: HTMLDivElement | null = null;
    private buttonWatch: IntersectionObserver | null = null;

    constructor(props: SymbolMenuProps) {
        super(props);
        this.state = { open: false, top: 0, left: 0, active: 0, theme: {} };
    }

    componentDidUpdate(prev: SymbolMenuProps, prevState: SymbolMenuState): void {
        if (this.state.open && (!this.props.enabled || this.props.groups.length === 0)) {
            this.closeFromOutside();
            return;
        }
        // The symbol grid's size follows the group: keep the popup on screen.
        if (this.state.open && (this.state.active !== prevState.active || prev.groups !== this.props.groups)) {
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
            open: true, active: 0, theme: themeOf(this.btnEl, THEME_VARS),
            top: rect.bottom + 2, left: rect.left
        }, () => {
            this.place();
            if (fromKeyboard) {
                this.focusItem('group', 0);
            }
        });
        window.addEventListener('mousedown', this.onOutside, true);
        window.addEventListener('keydown', this.onWindowKey, true);
        window.addEventListener('scroll', this.onScroll, true);
        window.addEventListener('resize', this.follow, true);
        this.watchButton(this.btnEl);
    };

    /** Close once the button starts going out of sight: scrolled out of the
     *  window, or clipped by a scrolling container around the editor while
     *  still inside the window. The popup sits above everything, so left
     *  open it would hang over the neighbouring components. The observer sees
     *  the clipping by every scroll ancestor, which a rect check against the
     *  window does not. A button already partly clipped when tapped would
     *  close the menu at once under that rule, so it closes once it is gone
     *  completely instead. */
    private watchButton(btn: HTMLElement): void {
        if (typeof IntersectionObserver === 'undefined') {
            return;
        }
        // 0.99, not 1: a fully visible button at a fractional position can
        // report a ratio a hair under 1.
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

    /** A close the user did not ask for (button hidden, editor disabled, no
     *  groups left). Opened from the keyboard, focus is inside the popup,
     *  which is about to go: hand it back to the editor, or the next keys
     *  land on <body> and go nowhere. */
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
        // Measure at the left edge: a fixed box near the right edge shrinks
        // to the space left of it, then grows back once moved left, past the
        // margin. Both style writes land before the browser paints.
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
        window.removeEventListener('scroll', this.onScroll, true);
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

    /** The page scrolled under the fixed popup; scrolling a long group list
     *  inside the popup is not that. */
    private onScroll = (e: Event): void => {
        if (!this.contains(e.target)) {
            this.follow();
        }
    };

    /** Keep the popup on its button through a scroll or a resize; closing
     *  is watchButton's call. Closing on any scroll (as RowMenu does) shut
     *  the menu as it opened: Perspective's view container can still be
     *  finishing a smooth scroll from the tap that placed the cursor, and a
     *  touch panel's soft keyboard resizes the window. */
    private follow = (): void => {
        this.place();
    };

    /** Escape while focus is still in the editor (menu opened by pointer).
     *  Keys inside the menu are handled by onMenuKey. */
    private onWindowKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape' && !this.contains(document.activeElement)) {
            this.close();
        }
    };

    /** The groups can shrink under an open menu (a binding changed them). */
    private activeIndex(): number {
        return this.state.active < this.props.groups.length ? this.state.active : 0;
    }

    private focusItem(kind: 'group' | 'symbol', index: number): void {
        const el = this.popEl && this.popEl.querySelector<HTMLButtonElement>(`[data-${kind}="${index}"]`);
        if (el) {
            el.focus();
        }
    }

    private onMenuKey = (e: React.KeyboardEvent): void => {
        // Keys stay in the menu: the toolbar, the author's scripts on the
        // editor's root and the session never see them.
        e.stopPropagation();
        const t = e.target as HTMLElement;
        const g = t.getAttribute('data-group');
        const s = t.getAttribute('data-symbol');
        let r: MenuKeyResult = null;
        if (g !== null) {
            r = groupListKey(e.key, Number(g), this.props.groups.length);
        } else if (s !== null) {
            const group = this.props.groups[this.activeIndex()];
            r = symbolGridKey(e.key, Number(s), group ? group.symbols.length : 0, COLS);
        }
        if (!r) {
            return;
        }
        e.preventDefault();
        if (r.kind === 'move') {
            this.focusItem(g !== null ? 'group' : 'symbol', r.index);
        } else if (r.kind === 'open') {
            this.setState({ active: Number(g) }, () => this.focusItem('symbol', 0));
        } else if (r.kind === 'back') {
            this.focusItem('group', this.activeIndex());
        } else if (r.kind === 'pick') {
            const group = this.props.groups[this.activeIndex()];
            if (group) {
                this.pick(group.symbols[Number(s)]);
            }
        } else {
            this.close();
            this.props.onDismiss();
        }
    };

    private pick(text: string): void {
        this.close();
        this.props.onInsert(text);
    }

    render(): React.ReactNode {
        const { groups, label } = this.props;
        if (groups.length === 0) {
            return null;
        }
        const activeIndex = this.activeIndex();
        const active = groups[activeIndex];
        return (
            <>
                <button
                    type="button"
                    ref={this.setBtnEl}
                    className={`mustry-rte-btn mustry-rte-symbols-btn${this.state.open ? ' mustry-rte-btn--active' : ''}`}
                    title={label}
                    aria-label={label}
                    aria-haspopup="menu"
                    aria-expanded={this.state.open}
                    disabled={!this.props.enabled}
                    onMouseDown={keepFocus}
                    onClick={this.toggle}
                >
                    Ω
                </button>
                {this.state.open && ReactDOM.createPortal(
                    <div
                        ref={this.setPopEl}
                        className="mustry-rte-symbols-pop"
                        style={{ ...this.state.theme, position: 'fixed', top: this.state.top, left: this.state.left }}
                        {...SEALED}
                        onKeyDown={this.onMenuKey}
                    >
                        <div className="mustry-rte-symbols-groups" role="menu" aria-label={label}>
                            {groups.map((g, i) => (
                                <button
                                    // Ids are unique once resolved, but a custom group may have none;
                                    // the list only changes as a whole, so its index is a stable key.
                                    // eslint-disable-next-line @eslint-react/no-array-index-key
                                    key={`${i}:${g.id}`}
                                    type="button"
                                    role="menuitem"
                                    tabIndex={-1}
                                    aria-haspopup="menu"
                                    aria-expanded={i === activeIndex}
                                    data-group={i}
                                    className={`mustry-rte-symbols-group${i === activeIndex ? ' is-active' : ''}`}
                                    onMouseDown={keepFocus}
                                    onFocus={() => this.setState({ active: i })}
                                    onClick={() => this.setState({ active: i })}
                                >
                                    <span>{g.name}</span>
                                    <span className="mustry-rte-symbols-chevron" aria-hidden="true">›</span>
                                </button>
                            ))}
                        </div>
                        <div
                            className="mustry-rte-symbols-grid"
                            role="menu"
                            aria-label={active.name}
                        >
                            {active.symbols.map((sym, j) => (
                                <button
                                    key={sym}
                                    type="button"
                                    role="menuitem"
                                    tabIndex={-1}
                                    data-symbol={j}
                                    className="mustry-rte-symbols-item"
                                    title={sym}
                                    onMouseDown={keepFocus}
                                    onClick={() => this.pick(sym)}
                                >
                                    {sym}
                                </button>
                            ))}
                        </div>
                    </div>,
                    document.body
                )}
            </>
        );
    }
}
