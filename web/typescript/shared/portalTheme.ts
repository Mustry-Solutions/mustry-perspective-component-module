import * as React from 'react';

/**
 * The resolved theme at `el`, as inline style for a popup portalled to
 * document.body. The portal escapes the component's stacking context (#254),
 * but also its CSS scope: an author's per-component override of the listed
 * custom properties, or the font, would otherwise fall back to the defaults.
 */
export function themeOf(el: HTMLElement, vars: string[]): React.CSSProperties {
    const cs = window.getComputedStyle(el);
    const theme: { [k: string]: string } = { fontFamily: cs.fontFamily };
    vars.forEach((v) => {
        const value = cs.getPropertyValue(v).trim();
        if (value) {
            theme[v] = value;
        }
    });
    return theme as React.CSSProperties;
}
