// Pure item-styling helpers (colour, icon, status) shared by every component and
// view. They take the category list explicitly so they have no component-state
// dependency, and only require the minimal Styleable shape from the item.
import * as React from 'react';
import { IconRenderer } from '@inductiveautomation/perspective-client';
import { Category, Styleable } from './types';
import { resolveColor } from './eventColor';

// The colour rules are pure and live in eventColor.ts (node-testable); re-exported
// so every caller keeps importing them from here.
export { UNCATEGORIZED_COLOR, categoryColor, resolveColor } from './eventColor';

/** The icon path for an event, taken from its category (undefined = no icon). */
export function eventIcon(categories: Category[], ev: Styleable): string | undefined {
    const cat = (categories || []).find((c) => c.id === ev.category);
    return cat ? cat.icon : undefined;
}

/** Status modifier class for an event chip ('' for normal/unset). */
export function statusClass(ev: Styleable): string {
    switch (ev.status) {
        case 'tentative': return ' mustry-cal-ev--tentative';
        case 'cancelled': return ' mustry-cal-ev--cancelled';
        case 'done': return ' mustry-cal-ev--done';
        default: return '';
    }
}

/** An event's category icon as a small inline element (renders nothing if there's no icon). */
export function EventIcon({ ev, categories }: { ev: Styleable; categories: Category[] }): React.ReactElement | null {
    const icon = eventIcon(categories, ev);
    if (!icon) {
        return null;
    }
    return (
        <span className="mustry-cal-ev-icon">
            <IconRenderer path={icon} color={resolveColor(categories, ev) || 'currentColor'} />
        </span>
    );
}
