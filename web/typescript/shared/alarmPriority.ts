// Ignition alarm priorities, shared by the components that show alarm state
// (the Idle Guard, the Pan & Zoom View's flagged POIs). No DOM, node-tested.

/** Priority names as the gateway feed sends them (AlarmPriority.getIntValue order). */
export const PRIORITIES = ['diagnostic', 'low', 'medium', 'high', 'critical'] as const;
export type Priority = typeof PRIORITIES[number];

export const CRITICAL = 4;

/** 'High', 'high', 3 or '3' -> 3; anything else -> fallback. */
export function priorityIndex(value: unknown, fallback: number): number {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= CRITICAL) {
        return value;
    }
    if (typeof value === 'string') {
        const i = PRIORITIES.indexOf(value.trim().toLowerCase() as Priority);
        if (i >= 0) {
            return i;
        }
        const n = Number(value);
        if (value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= CRITICAL) {
            return n;
        }
    }
    return fallback;
}
