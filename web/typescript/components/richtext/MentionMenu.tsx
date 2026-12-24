// The `@` suggestion popup: the people data.mentionables offers for what was
// typed after `@`. TipTap's suggestion plugin (richTextExtensions.ts) drives
// it through show / hide / keyDown; focus stays in the editor throughout, so
// typing keeps narrowing the list and a touch panel's keyboard stays up.
// Emoji by `:shortcode:` use the same popup, with the emoji as the label and
// its shortcode as the id. Filtering and key handling live in
// richTextLogic.ts, placement in shared/popupPlacement.ts.
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { SuggestionProps } from '@tiptap/suggestion';
import { themeOf } from '../../shared/portalTheme';
import { placePopup } from '../../shared/popupPlacement';
import { SEALED_PORTAL_EVENTS } from '../../shared/portalSeal';
import { Mentionable, mentionKey } from './richTextLogic';
import { RTE_THEME_VARS } from './SymbolMenu';

interface MentionMenuProps {
    /** The popup's accessible name, and its text when nothing matches. */
    listLabel: string;
    emptyLabel: string;
    /** Start with no row selected, so Enter stays a new line until the
     *  arrow keys select one. */
    startUnselected?: boolean;
    /** The editor element: the popup takes its --rte-* theme from it. */
    themeSource: () => HTMLElement | null;
}

interface MentionMenuState {
    open: boolean;
    items: Mentionable[];
    /** The suggestions for the current query are not in yet. */
    loading: boolean;
    /** The selected row, -1 for none. */
    active: number;
    top: number;
    left: number;
    theme: React.CSSProperties;
}

type Suggestion = SuggestionProps<Mentionable, Mentionable>;

// preventDefault on mousedown keeps focus (and so the cursor, the query and
// the touch keyboard) in the editor while a suggestion is tapped or clicked.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

/**
 * Portalled to document.body and position:fixed, like the symbols menu: the
 * editor's root clips overflow, and a component later in the view would
 * otherwise paint over the list. The plugin's mount() keeps it on the `@`
 * text through scrolling, resizing and layout shifts (it calls place()), and
 * closes it on a pointer press outside the popup and the editor.
 */
export class MentionMenu extends React.Component<MentionMenuProps, MentionMenuState> {

    private popEl: HTMLDivElement | null = null;
    private suggestion: Suggestion | null = null;
    private unmountPopup: (() => void) | null = null;

    constructor(props: MentionMenuProps) {
        super(props);
        this.state = { open: false, items: [], loading: false, active: 0, top: 0, left: 0, theme: {} };
    }

    componentWillUnmount(): void {
        this.release();
    }

    private setPopEl = (el: HTMLDivElement | null): void => { this.popEl = el; };

    /** The popup opened, or its query or suggestions changed. */
    show(p: Suggestion): void {
        const prev = this.suggestion;
        this.suggestion = p;
        const next: Partial<MentionMenuState> = { open: true, items: p.items, loading: p.loading };
        if (!prev) {
            const src = this.props.themeSource();
            const at = p.clientRect ? p.clientRect() : null;
            next.theme = src ? themeOf(src, RTE_THEME_VARS) : {};
            if (at) {
                next.top = at.bottom + 2;
                next.left = at.left;
            }
        }
        this.setState((state) => ({
            ...next as MentionMenuState,
            // A new query starts over; the same query's results arriving
            // keep the highlight where the arrows put it. Read from `state`:
            // the previous call's update may not be in this.state yet.
            active: prev && prev.query === p.query ? Math.min(state.active, Math.max(0, p.items.length - 1))
                : this.props.startUnselected ? -1 : 0
        }), () => {
            if (!this.unmountPopup && this.popEl && this.suggestion) {
                this.unmountPopup = this.suggestion.mount(this.popEl, { onPosition: this.place });
            }
            this.place();
        });
    }

    /** The popup closed (a pick, Escape, the cursor left the `@` text). */
    hide(): void {
        this.release();
        if (this.state.open) {
            this.setState({ open: false, items: [] });
        }
    }

    /** A key in the editor while the popup is open: true when it was used. */
    keyDown(e: KeyboardEvent): boolean {
        const r = mentionKey(e.key, this.state.active, this.state.items.length, e);
        if (!r) {
            return false;
        }
        if (r.kind === 'move') {
            this.setState({ active: r.index });
        } else {
            // Tab with no row selected takes the first.
            this.pick(this.state.items[Math.max(0, this.state.active)]);
        }
        return true;
    }

    private release(): void {
        this.suggestion = null;
        if (this.unmountPopup) {
            this.unmountPopup();
            this.unmountPopup = null;
        }
    }

    private pick(item: Mentionable | undefined): void {
        if (this.suggestion && item) {
            this.suggestion.command({ id: item.id, label: item.label });
        }
    }

    /** Measure the rendered popup and place it under the `@` text, or above
     *  it when only that fits, inside the window. */
    private place = (): void => {
        const anchor = this.suggestion && this.suggestion.clientRect ? this.suggestion.clientRect() : null;
        if (!this.popEl || !anchor) {
            return;
        }
        // Measure at the left edge: a fixed box near the right edge shrinks
        // to the space left of it (as in SymbolMenu.place).
        const el = this.popEl;
        el.style.left = '0px';
        const size = el.getBoundingClientRect();
        el.style.left = `${this.state.left}px`;
        const { top, left } = placePopup(
            { left: anchor.left, top: anchor.top, bottom: anchor.bottom },
            { width: size.width, height: size.height },
            { width: window.innerWidth, height: window.innerHeight }
        );
        if (top !== this.state.top || left !== this.state.left) {
            this.setState({ top, left });
        }
    };

    render(): React.ReactNode {
        const { open, items, loading, active, top, left, theme } = this.state;
        if (!open) {
            return null;
        }
        return ReactDOM.createPortal(
            <div
                ref={this.setPopEl}
                className="mustry-rte-mention-pop"
                role="listbox"
                aria-label={this.props.listLabel}
                // Nothing to show until the first suggestions are in.
                style={{ ...theme, position: 'fixed', top, left, visibility: loading && items.length === 0 ? 'hidden' : undefined }}
                {...SEALED_PORTAL_EVENTS}
            >
                {items.map((m, i) => (
                    <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={i === active}
                        tabIndex={-1}
                        className={`mustry-rte-mention-item${i === active ? ' is-active' : ''}`}
                        onMouseDown={keepFocus}
                        onClick={() => this.pick(m)}
                    >
                        <span className="mustry-rte-mention-label">{m.label}</span>
                        {m.label !== m.id && <span className="mustry-rte-mention-id">{m.id}</span>}
                    </button>
                ))}
                {!loading && items.length === 0 && (
                    <div className="mustry-rte-mention-empty">{this.props.emptyLabel}</div>
                )}
            </div>,
            document.body
        );
    }
}
