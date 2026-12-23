// Test helper: a PropReader backed by a plain nested object, mimicking PropertyTree's
// dot-path lookups + light coercion. (Filename has no `.test.` so jest won't run it as a suite.)
import { PropReader } from '../../shared/propReader';

export function stubReader(data: any): PropReader {
    const at = (path: string): any =>
        path.split('.').reduce((o: any, k) => (o == null ? undefined : o[k]), data);
    const missing = (v: any): boolean => v === undefined || v === null;
    return {
        readString: (p, fb = '') => { const v = at(p); return missing(v) ? (fb as string) : String(v); },
        readBoolean: (p, fb = false) => { const v = at(p); return missing(v) ? (fb as boolean) : !!v; },
        readNumber: <T,>(p: string, fb: T): T => { const v = at(p); return (missing(v) ? fb : v) as T; },
        readArray: (p, fb = [] as never[]) => { const v = at(p); return (missing(v) ? fb : v) as any[]; },
        read: (p = '', fb?: any) => { const v = p ? at(p) : data; return missing(v) ? fb : v; }
    };
}

/** Like stubReader, but walks paths the way perspective-client's PropertyTree
 *  does: a missing key gives the default, and running into a value that is
 *  not an object (a binding that gave null, say) throws, after PropertyTree has
 *  already logged "Unexpected type while operating on path". readString turns
 *  anything but a string into JSON, so a null leaf reads as "null". */
export function propertyTreeReader(data: any): PropReader {
    const at = (path: string): any => {
        let cur: any = data;
        for (const key of path.split('.')) {
            if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) {
                throw new Error(`Unexpected type while operating on path "${path}"`);
            }
            if (!(key in cur) || cur[key] === undefined) {
                return undefined;
            }
            cur = cur[key];
        }
        return cur;
    };
    const missing = (v: any): boolean => v === undefined || v === null;
    return {
        readString: (p, fb = '') => {
            const v = at(p);
            return v === undefined ? (fb as string) : typeof v === 'string' ? v : JSON.stringify(v);
        },
        readBoolean: (p, fb = false) => { const v = at(p); return missing(v) ? (fb as boolean) : !!v; },
        readNumber: <T,>(p: string, fb: T): T => { const v = at(p); return (missing(v) ? fb : v) as T; },
        readArray: (p, fb = [] as never[]) => { const v = at(p); return (missing(v) ? fb : v) as any[]; },
        read: (p = '', fb?: any) => { const v = p ? at(p) : data; return v === undefined ? fb : v; }
    };
}

/** A props tree that reads like propertyTreeReader and writes the way
 *  PropertyTree does: every key on the way must hold an object, so a write
 *  below a null throws; the last key is set or added. */
export function propertyTreeStore(data: any): { data: any; read(path?: string, fb?: any): any; write(path: string, value: any): void } {
    const reader = propertyTreeReader(data);
    return {
        data,
        read: (p?: string, fb?: any) => reader.read(p, fb),
        write: (path: string, value: any) => {
            const keys = path.split('.');
            let cur: any = data;
            keys.forEach((key, i) => {
                if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) {
                    throw new Error(`Unexpected type while operating on path "${path}"`);
                }
                if (i === keys.length - 1) {
                    cur[key] = value;
                } else if (!(key in cur)) {
                    throw new Error(`Error writing ${path}: ${key} not found`);
                } else {
                    cur = cur[key];
                }
            });
        }
    };
}
