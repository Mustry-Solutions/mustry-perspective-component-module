// Writes a prop that can change in quick succession, one gateway sync at a time.
//
// Perspective's client keeps a local write pending until the gateway confirms its
// sync. A write that changes an array's length is pending as ONE node, and a later
// write made before the confirmation lands inside that node: the confirmation then
// replaces the node with the gateway's copy of the earlier value, and the later
// write is gone. So the first value goes out at once; while the tree still has a
// write in flight, later values are held (merged into one by `merge`, by default
// the latest wins) and written once the tree has settled.

/** The part of Perspective's PropertyTree this needs. */
export interface SyncedTree {
    isDirty(): boolean;
    subscribe(listener: () => unknown): () => unknown;
}

export class SettledWriter<T> {
    private held: { value: T } | null = null;
    private unsubscribe: (() => unknown) | null = null;

    constructor(
        private tree: SyncedTree,
        private commit: (value: T) => void,
        private merge: (held: T, next: T) => T = (_held, next) => next
    ) {}

    /** A value is waiting for the tree to settle. */
    get holding(): boolean {
        return this.held !== null;
    }

    write(value: T): void {
        const next = this.held ? this.merge(this.held.value, value) : value;
        if (!this.tree.isDirty()) {
            this.cancel();
            this.commit(next);
            return;
        }
        this.held = { value: next };
        if (!this.unsubscribe) {
            this.unsubscribe = this.tree.subscribe(this.flush);
        }
    }

    /** Drops a held value without writing it. */
    cancel(): void {
        this.held = null;
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    private flush = (): void => {
        if (this.held && !this.tree.isDirty()) {
            const { value } = this.held;
            this.cancel();
            this.commit(value);
        }
    };
}
