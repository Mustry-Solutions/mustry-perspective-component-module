import * as React from 'react';
import { KeyboardLabels } from '../../shared/labels/keyboard';

export interface SymbolGroupBarProps {
    names: string[];
    active: number;
    labels: KeyboardLabels;
    enabled: boolean;
    onSelect: (index: number) => void;
}

// The symbols layer's group selector: a strip of group names that scrolls
// sideways, between two arrows that step through the groups. The arrows are for
// panels without touch scrolling (a mouse, or a touch screen that acts as one).
export class SymbolGroupBar extends React.Component<SymbolGroupBarProps> {

    private stripEl: HTMLElement | null = null;
    private activeEl: HTMLElement | null = null;

    componentDidMount(): void {
        this.revealActive();
    }

    componentDidUpdate(prev: SymbolGroupBarProps): void {
        if (prev.active !== this.props.active) {
            this.revealActive();
        }
    }

    private setStripEl = (el: HTMLElement | null): void => { this.stripEl = el; };
    private setActiveEl = (el: HTMLElement | null): void => { this.activeEl = el; };

    /** Centre the active group when it is cut off. Not scrollIntoView, which
     *  would scroll the page as well. */
    private revealActive(): void {
        if (!this.stripEl || !this.activeEl) {
            return;
        }
        const strip = this.stripEl.getBoundingClientRect();
        const tab = this.activeEl.getBoundingClientRect();
        if (tab.left < strip.left || tab.right > strip.right) {
            this.stripEl.scrollLeft += (tab.left + tab.right - strip.left - strip.right) / 2;
        }
    }

    private step(delta: number): void {
        const { names, active, onSelect } = this.props;
        onSelect((active + delta + names.length) % names.length);
    }

    private renderArrow(glyph: string, name: string, delta: number): JSX.Element {
        const { names, enabled } = this.props;
        return (
            <button
                type="button"
                className="mustry-kbd-key mustry-kbd-key--util mustry-kbd-groups-arrow"
                disabled={!enabled || names.length < 2}
                aria-label={name}
                onClick={() => this.step(delta)}
            >
                {glyph}
            </button>
        );
    }

    render() {
        const { names, active, labels, enabled, onSelect } = this.props;
        return (
            <div className="mustry-kbd-row" role="group" aria-label={labels.symbols}>
                {this.renderArrow('‹', labels.previousGroup, -1)}
                <div className="mustry-kbd-groups" ref={this.setStripEl}>
                    {names.map((name, i) => (
                        <button
                            key={i}
                            type="button"
                            ref={i === active ? this.setActiveEl : undefined}
                            className={'mustry-kbd-key mustry-kbd-key--util mustry-kbd-group'
                                + (i === active ? ' is-active' : '')}
                            disabled={!enabled}
                            aria-pressed={i === active}
                            onClick={() => onSelect(i)}
                        >
                            {name}
                        </button>
                    ))}
                </div>
                {this.renderArrow('›', labels.nextGroup, 1)}
                {/* The arrows keep focus, so a screen reader hears the new group from here. */}
                <span className="mustry-kbd-visually-hidden" aria-live="polite">{names[active]}</span>
            </div>
        );
    }
}
