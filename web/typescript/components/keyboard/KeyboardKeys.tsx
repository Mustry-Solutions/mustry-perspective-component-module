import * as React from 'react';
import { KeyDef } from './keyboardLayouts';

export interface KeyboardKeysProps {
    rows: KeyDef[][];
    shiftActive: boolean;
    enabled: boolean;
    onKey: (k: KeyDef, e: React.MouseEvent<HTMLElement>) => void;
    /** Shown above the rows (the symbols layer's group selector). */
    header?: React.ReactNode;
}

// Presentational alphanumeric (QWERTY) keyboard. It renders whatever rows
// getRows() produced; every press is reported up with its KeyDef and the
// parent applies the action (char / shift / layer / backspace / enter / space).
export function KeyboardKeys(props: KeyboardKeysProps): JSX.Element {
    const { rows, shiftActive, enabled, onKey, header } = props;

    const cell = (k: KeyDef, i: number): JSX.Element => {
        const cls = ['mustry-kbd-key'];
        if (k.kind === 'control') { cls.push('mustry-kbd-key--util'); }
        if (k.kind === 'accent') { cls.push('mustry-kbd-key--enter'); }
        if (k.kind === 'symbol') { cls.push('mustry-kbd-key--symbol'); }
        if (k.action === 'shift' && shiftActive) { cls.push('is-active'); }
        if (k.action === 'space') { cls.push('mustry-kbd-key--space'); }
        return (
            <button
                key={i}
                type="button"
                className={cls.join(' ')}
                style={{ flex: `${k.flex || 1} 1 0` }}
                disabled={!enabled}
                aria-label={k.name || k.label}
                // In a right-to-left page '°C' would show as 'C°' and '≤' as '≥'.
                dir={k.kind === 'symbol' ? 'auto' : undefined}
                data-layer={k.layer}
                onClick={(e) => onKey(k, e)}
            >
                {k.label}
            </button>
        );
    };

    return (
        <div className="mustry-kbd-keys mustry-kbd-keys--text" role="group">
            {header}
            {rows.map((row, i) => (
                <div className="mustry-kbd-row" key={i}>
                    {row.map(cell)}
                </div>
            ))}
        </div>
    );
}
