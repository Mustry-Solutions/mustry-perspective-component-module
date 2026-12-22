// Pure colour rules for events, bars and items, shared by every component. Kept
// free of React and perspective-client so node jest can test them; eventStyle.tsx
// re-exports them next to the icon helpers.
import { Category, Styleable } from './types';

/** Colour for uncategorised events when categories are in use — a neutral grey so
 *  "None" events are clearly distinct from any defined category. */
export const UNCATEGORIZED_COLOR = '#6b7280';

/** A category's colour by id (undefined if none / unknown). */
export function categoryColor(categories: Category[], id?: string): string | undefined {
    const cat = (categories || []).find((c) => c.id === id);
    return cat ? cat.color : undefined;
}

/** Effective colour: explicit `color` > the event's calendar colour (calendar only) >
 *  category colour > neutral grey (if categories are in use) > undefined (no
 *  categories at all → CSS falls back to the theme accent). */
export function resolveColor(categories: Category[], ev: Styleable): string | undefined {
    if (ev.color) {
        return ev.color;
    }
    if (ev.__calendarColor) {
        return ev.__calendarColor;
    }
    const c = categoryColor(categories, ev.category);
    if (c) {
        return c;
    }
    return (categories || []).length ? UNCATEGORIZED_COLOR : undefined;
}
