import { SettledWriter, SyncedTree } from '../../shared/settledWriter';

/** A property tree whose sync the test completes by hand. */
class FakeTree implements SyncedTree {
    dirty = false;
    listeners: Array<() => unknown> = [];
    readonly written: number[] = [];

    isDirty(): boolean {
        return this.dirty;
    }

    subscribe(listener: () => unknown): () => unknown {
        this.listeners.push(listener);
        return () => { this.listeners = this.listeners.filter((l) => l !== listener); };
    }

    /** A local write: pending until the gateway confirms it. */
    write(v: number): void {
        this.written.push(v);
        this.dirty = true;
    }

    /** The gateway confirmed the sync in flight. */
    confirm(): void {
        this.dirty = false;
        this.listeners.slice().forEach((l) => l());
    }
}

describe('SettledWriter (#91)', () => {
    const setup = () => {
        const tree = new FakeTree();
        return { tree, writer: new SettledWriter<number>(tree, (v) => tree.write(v)) };
    };

    it('writes at once when nothing is in flight', () => {
        const { tree, writer } = setup();
        writer.write(80);
        expect(tree.written).toEqual([80]);
        expect(writer.holding).toBe(false);
        expect(tree.listeners).toHaveLength(0);
    });

    it('holds values while a write is in flight and writes only the latest once it is confirmed', () => {
        const { tree, writer } = setup();
        writer.write(80);
        writer.write(90);
        writer.write(100);
        expect(tree.written).toEqual([80]);
        expect(writer.holding).toBe(true);
        tree.confirm();
        expect(tree.written).toEqual([80, 100]);
        expect(writer.holding).toBe(false);
        expect(tree.listeners).toHaveLength(0);
        // The next value waits for that write in turn.
        writer.write(110);
        tree.confirm();
        expect(tree.written).toEqual([80, 100, 110]);
    });

    it('keeps holding through notifications that leave the tree dirty', () => {
        const { tree, writer } = setup();
        tree.dirty = true;   // some other prop is still syncing
        writer.write(80);
        tree.listeners.forEach((l) => l());
        expect(tree.written).toEqual([]);
        tree.confirm();
        expect(tree.written).toEqual([80]);
    });

    it('writes at once, held value included, when the tree has settled without a notification yet', () => {
        const { tree, writer } = setup();
        writer.write(80);
        writer.write(90);
        tree.dirty = false;
        writer.write(100);
        expect(tree.written).toEqual([80, 100]);
        expect(writer.holding).toBe(false);
        expect(tree.listeners).toHaveLength(0);
    });

    it('merges held values when given a merge', () => {
        const tree = new FakeTree();
        const sums: number[] = [];
        const writer = new SettledWriter<number>(tree, (v) => { sums.push(v); tree.write(v); }, (held, next) => held + next);
        writer.write(1);
        writer.write(2);
        writer.write(3);
        tree.confirm();
        expect(sums).toEqual([1, 5]);
        writer.write(4);
        tree.dirty = false;   // settled, notification still to come
        writer.write(5);
        expect(sums).toEqual([1, 5, 9]);
    });

    it('cancel drops a held value', () => {
        const { tree, writer } = setup();
        writer.write(80);
        writer.write(90);
        writer.cancel();
        tree.confirm();
        expect(tree.written).toEqual([80]);
        expect(writer.holding).toBe(false);
    });
});
