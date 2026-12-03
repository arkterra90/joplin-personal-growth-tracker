import joplin from 'api';
type ItemChangeEventType = 1 | 2 | 3;
const deletedEvent: ItemChangeEventType = 3;
import { TrackerRecord } from './core/annual';
import { defaultLibrary, Library, libraryMarker, Metadata, noteId, trackerMarker } from './core/model';
import { parseLibrary, parseTracker, readTrackerMetadata, TrackerError } from './core/markdown';

export interface Note { id: string; title: string; body: string; parent_id: string; is_conflict?: number; deleted_time?: number; markup_language?: number }
export interface Folder { id: string; title: string; parent_id?: string; children?: Folder[] }
export interface ImportIssue { noteId: string; title: string; message: string; meta?: Metadata }
interface Indexed { record?: TrackerRecord; library?: true; issue?: ImportIssue }
const fields = ['id', 'title', 'body', 'parent_id', 'is_conflict', 'deleted_time', 'markup_language'];

async function* pages<T>(path: string[], query: Record<string, unknown>): AsyncGenerator<T> {
    let page = 1;
    for (;;) {
        const result = await joplin.data.get(path, { ...query, page, limit: 100 }) as { items: T[]; has_more: boolean };
        yield* result.items;
        if (!result.has_more) return;
        page++;
    }
}
export async function notebooks(): Promise<Folder[]> {
    const all: Folder[] = [];
    const seen = new Set<string>();
    const visit = (folder: Folder, prefix = '') => {
        if (!noteId(folder.id) || seen.has(folder.id)) return;
        seen.add(folder.id);
        const title = prefix + folder.title;
        all.push({ id: folder.id, title, parent_id: folder.parent_id });
        for (const child of folder.children ?? []) visit(child, `${title} / `);
    };
    const folders: Folder[] = [];
    for await (const folder of pages<Folder>(['folders'], { fields: ['id', 'title', 'parent_id'] })) folders.push(folder);
    const ids = new Set(folders.map(folder => folder.id));
    const children = new Map<string, Folder[]>();
    for (const folder of folders) {
        if (!folder.parent_id || !ids.has(folder.parent_id)) continue;
        const list = children.get(folder.parent_id) ?? [];
        list.push(folder);
        children.set(folder.parent_id, list);
    }
    for (const folder of folders) if (!folder.children) folder.children = children.get(folder.id);
    for (const folder of folders.filter(folder => !folder.parent_id || !ids.has(folder.parent_id))) visit(folder);
    for (const folder of folders) visit(folder);
    return all;
}
export const getNote = async (id: string): Promise<Note> => {
    if (!noteId(id)) throw new TrackerError('The note identifier is invalid.');
    return joplin.data.get(['notes', id], { fields });
};
export async function openNote(id: string) {
    if (!noteId(id)) throw new TrackerError('The note identifier is invalid.');
    await joplin.commands.execute('openNote', id);
}

function classify(note: Note): Indexed | null {
    if (!noteId(note.id) || typeof note.body !== 'string' || note.deleted_time) return null;
    if (note.body.includes(`<!-- ${libraryMarker}`)) {
        try {
            if (parseLibrary(note.body)) return { library: true };
        } catch { return { library: true }; }
    }
    if (!note.body.includes(`<!-- ${trackerMarker}`)) return null;
    try {
        const tracker = parseTracker(note.body);
        if (!tracker) return null;
        return { record: { noteId: note.id, title: note.title, conflict: !!note.is_conflict, meta: tracker.meta, records: tracker.table.records } };
    } catch (error) {
        let meta: Metadata | undefined;
        try { meta = readTrackerMetadata(note.body) ?? undefined; } catch { /* Invalid metadata requires manual review. */ }
        return { issue: { noteId: note.id, title: note.title, message: error instanceof Error ? error.message : 'Could not read this tracker.', meta } };
    }
}

export class TrackerIndex {
    private entries = new Map<string, Indexed>();
    private loaded = false;
    private refresh: Promise<void> | null = null;
    private changedDuringScan = new Map<string, ItemChangeEventType>();
    private generation = 0;
    private pendingChange = Promise.resolve();

    invalidate() { this.generation++; this.loaded = false; }

    async ensure() {
        if (this.loaded) return;
        if (!this.refresh) this.refresh = this.scan().finally(() => { this.refresh = null; });
        await this.refresh;
        if (!this.loaded) await this.ensure();
    }

    private async scan() {
        const generation = this.generation;
        await this.pendingChange;
        const scanned = new Map<string, Indexed>();
        for await (const note of pages<Note>(['notes'], { fields, include_conflicts: 1, order_by: 'id', order_dir: 'ASC' })) {
            const item = classify(note);
            if (item) scanned.set(note.id, item);
        }
        this.entries = scanned;
        while (this.changedDuringScan.size) {
            const changed = this.changedDuringScan;
            this.changedDuringScan = new Map();
            for (const [id, type] of changed) await this.readChange(id, type);
        }
        this.loaded = generation === this.generation;
    }

    private async readChange(id: string, type: ItemChangeEventType) {
        if (type === deletedEvent) return this.entries.delete(id);
        try {
            const item = classify(await getNote(id));
            if (item) { this.entries.set(id, item); return true; }
            return this.entries.delete(id);
        } catch {
            this.invalidate();
            return false;
        }
    }

    async change(id: string, type: ItemChangeEventType) {
        if (!noteId(id)) return false;
        if (this.refresh) { this.changedDuringScan.set(id, type); return true; }
        if (!this.loaded) return false;
        const previous = this.pendingChange;
        const update = previous.then(() => this.readChange(id, type));
        this.pendingChange = update.then(() => undefined, () => undefined);
        return update;
    }

    remember(note: Note) {
        const item = classify(note);
        if (item) this.entries.set(note.id, item);
        else this.entries.delete(note.id);
    }

    records() { return [...this.entries.values()].flatMap(entry => entry.record ? [entry.record] : []); }
    issues() { return [...this.entries.values()].flatMap(entry => entry.issue ? [entry.issue] : []); }

    async library(): Promise<{ value: Library; note: Note | null }> {
        await this.ensure();
        const ids = [...this.entries.entries()].filter(([, entry]) => entry.library).map(([id]) => id);
        if (ids.length > 1) throw new TrackerError('Multiple growth settings notes were found. Resolve their differences in Joplin before editing the habit library.');
        if (!ids.length) return { value: defaultLibrary(), note: null };
        const note = await getNote(ids[0]);
        if (note.is_conflict || note.deleted_time) throw new TrackerError('The growth settings note is in conflict or has been deleted.');
        const parsed = parseLibrary(note.body);
        if (!parsed) throw new TrackerError('The growth settings note changed. Refresh the index and try again.');
        return { value: parsed.value, note };
    }
}
