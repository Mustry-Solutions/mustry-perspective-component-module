// The engineering symbol table: units and symbols that are awkward to type
// (°, Ω, µF, ±, ¼), grouped by quantity. Pure data plus the `config.symbols`
// merge rules, shared by every component that offers symbols (the Rich Text
// Editor's toolbar menu today, the On-Screen Keyboard's symbols layer next), so
// both read the same groups and accept the same override.
//
// Group NAMES are not here: they are UI text and come from the locale packs
// (shared/labels/symbols.ts), keyed by the group id.

/** A group's id doubles as its key in the locale packs. */
export type SymbolGroupId =
    | 'degree' | 'temperature' | 'fraction' | 'math' | 'greekLower' | 'greekUpper'
    | 'resistance' | 'capacitance' | 'voltage' | 'current' | 'power' | 'pressure'
    | 'length' | 'flow';

export interface SymbolGroup {
    id: string;
    /** Each entry is inserted as-is: a single symbol or a short unit ('kΩ'). */
    symbols: string[];
}

/** A group ready to show: its name already resolved for the locale. */
export interface NamedSymbolGroup extends SymbolGroup {
    name: string;
}

/** `config.symbols`: 'extend' merges `groups` into the built-in ones,
 *  'replace' shows only `groups`. */
export interface SymbolConfig {
    mode: 'extend' | 'replace';
    /** `name` is optional: a built-in id falls back to its locale-pack name. */
    groups: Array<SymbolGroup & { name?: string }>;
}

const chars = (s: string): string[] => Array.from(s);

// Ω is U+03A9 (Greek capital omega), the form Unicode recommends over the
// legacy ohm sign U+2126; µ is U+00B5 (micro sign), what keyboards produce.
// Upper-case Greek letters that look like Latin ones (A, B, E, ...) are left
// out: inserting them only creates look-alike text that search can't find.
export const DEFAULT_SYMBOL_GROUPS: ReadonlyArray<{ readonly id: SymbolGroupId; readonly symbols: readonly string[] }> = [
    { id: 'degree', symbols: ['°', '′', '″'] },
    { id: 'temperature', symbols: ['°C', '°F', 'K', 'ΔT'] },
    { id: 'fraction', symbols: chars('½⅓⅔¼¾⅕⅛⅜⅝⅞') },
    { id: 'math', symbols: chars('±×÷≠≈≤≥√∞²³∑‰') },
    { id: 'greekLower', symbols: chars('αβγδεζηθικλμνξπρστυφχψω') },
    { id: 'greekUpper', symbols: chars('ΓΔΘΛΞΠΣΦΨΩ') },
    { id: 'resistance', symbols: ['mΩ', 'Ω', 'kΩ', 'MΩ'] },
    { id: 'capacitance', symbols: ['pF', 'nF', 'µF', 'mF', 'F'] },
    { id: 'voltage', symbols: ['mV', 'V', 'kV'] },
    { id: 'current', symbols: ['µA', 'mA', 'A', 'kA'] },
    { id: 'power', symbols: ['W', 'kW', 'MW', 'kVA', 'kvar', 'kWh'] },
    { id: 'pressure', symbols: ['Pa', 'kPa', 'MPa', 'mbar', 'bar', 'psi'] },
    { id: 'length', symbols: ['µm', 'mm', 'cm', 'm', 'km'] },
    { id: 'flow', symbols: ['l/min', 'l/h', 'm³/h', 'm³/s'] }
];

/** Non-empty strings, first occurrence kept. */
function cleanSymbols(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: string[] = [];
    raw.forEach((s) => {
        const v = s === null || s === undefined ? '' : String(s);
        if (v !== '' && out.indexOf(v) < 0) {
            out.push(v);
        }
    });
    return out;
}

/** `config.symbols` as the prop tree hands it over (a plain object or nothing),
 *  coerced to a SymbolConfig. The schema validates it in the Designer; this
 *  keeps a hand-written or scripted value from breaking the component. */
export function readSymbolConfig(raw: unknown): SymbolConfig {
    const o = (raw && typeof raw === 'object' ? raw : {}) as { mode?: unknown; groups?: unknown };
    const groups = Array.isArray(o.groups) ? o.groups : [];
    return {
        mode: o.mode === 'replace' ? 'replace' : 'extend',
        groups: groups.map((g: unknown) => {
            const e = (g && typeof g === 'object' ? g : {}) as { id?: unknown; name?: unknown; symbols?: unknown };
            const name = e.name === null || e.name === undefined ? '' : String(e.name);
            return {
                id: e.id === null || e.id === undefined ? '' : String(e.id).trim(),
                ...(name.trim() !== '' ? { name } : {}),
                symbols: cleanSymbols(e.symbols)
            };
        })
    };
}

/**
 * The groups to offer, in order, with their names resolved.
 *
 * 'extend' starts from the built-in groups. A configured group whose id is
 * already in the list replaces that group's symbols where it stands (and its
 * name, when given); one with an empty `symbols` list removes the group. Other
 * configured groups are appended. 'replace' starts from an empty list.
 *
 * A group's name is its configured `name`, else the locale pack's name for its
 * id, else the id itself. A group that ends up with no symbols is left out.
 */
export function resolveSymbolGroups(cfg: SymbolConfig, names: { [id: string]: string }): NamedSymbolGroup[] {
    const list: Array<SymbolGroup & { name?: string }> = cfg.mode === 'replace'
        ? []
        : DEFAULT_SYMBOL_GROUPS.map((g) => ({ id: g.id, symbols: g.symbols.slice() }));
    cfg.groups.forEach((g) => {
        const at = g.id ? list.findIndex((x) => x.id === g.id) : -1;
        if (at >= 0) {
            list[at] = { ...g, name: g.name !== undefined ? g.name : list[at].name };
        } else {
            list.push(g);
        }
    });
    return list
        .filter((g) => g.symbols.length > 0)
        .map((g) => ({
            id: g.id,
            name: g.name !== undefined ? g.name : (names[g.id] || g.id || g.symbols.slice(0, 3).join(' ')),
            symbols: g.symbols.slice()
        }));
}
