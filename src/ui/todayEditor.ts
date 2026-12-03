import joplin from 'api';
import { applyEdits, TrackerError } from '../core/markdown';
import { localToday, noteId, record } from '../core/model';
import { liveEdit, liveRead } from '../core/protocol';
import { TodayChange, todayStatusEdits } from '../core/today';
import { getNote } from '../storage';
import { editorCommand } from './commands';

const pause = () => new Promise<void>(resolve => setTimeout(resolve, 125));
const editorWait = 4000;

export async function selectedTrackerNote() {
    const ids = await joplin.workspace.selectedNoteIds();
    return ids.length === 1 && noteId(ids[0]) ? ids[0] : null;
}

export async function readTrackerEditor(id: string): Promise<string | null> {
    const live: unknown = await editorCommand(liveRead, id);
    return record(live) && live.noteId === id && typeof live.body === 'string' ? live.body : null;
}

async function requireSelected(id: string) {
    if (await selectedTrackerNote() !== id) throw new TrackerError('The selected note changed. Open the tracker and try again.');
}

async function markdownMode(): Promise<boolean | null> {
    const [value] = await joplin.settings.globalValues(['editor.codeView']);
    return typeof value === 'boolean' ? value : null;
}

async function waitFor<T>(check: () => Promise<T | null>, message: string): Promise<T> {
    const deadline = Date.now() + editorWait;
    do {
        const result = await check();
        if (result !== null) return result;
        await pause();
    } while (Date.now() < deadline);
    throw new TrackerError(message);
}

async function setEditorMode(id: string, markdown: boolean) {
    await waitFor(async () => {
        await requireSelected(id);
        const current = await markdownMode();
        if (current === null) throw new TrackerError('Choose an editable Markdown pane for this tracker.');
        if (current === markdown) return true;
        // Joplin disables this command while an editor save is in progress.
        await joplin.commands.execute('toggleEditors').catch(() => undefined);
        return null;
    }, 'Joplin is still saving this note. Try the habit change again in a moment.');
}

export async function updateTodayInEditor(request: TodayChange) {
    const { noteId: id } = request;
    await requireSelected(id);
    const note = await getNote(id);
    if (note.is_conflict || note.deleted_time || note.markup_language !== 1) {
        throw new TrackerError('Open an editable Markdown tracker without a synchronization conflict.');
    }

    let body = await readTrackerEditor(id);
    let switched = false;
    let savedBody: string | null = null;
    let restoreFailed = false;
    try {
        if (body === null && await markdownMode() === false) {
            // Validate the persisted tracker before asking Joplin to finish saving Rich Text edits.
            todayStatusEdits(note.body, request, localToday());
            await setEditorMode(id, true);
            switched = true;
        }
        if (body === null) {
            body = await waitFor(async () => {
                await requireSelected(id);
                return readTrackerEditor(id);
            }, 'The editable tracker did not become available. Try again from the Markdown pane.');
        }
        const changes = todayStatusEdits(body, request, localToday());
        if (changes.length) {
            await requireSelected(id);
            const result: unknown = await editorCommand(liveEdit, { noteId: id, kind: 'today', expected: body, change: request });
            if (!record(result) || result.ok !== true) {
                throw new TrackerError(record(result) && typeof result.error === 'string' ? result.error : 'Joplin could not save the habit change.');
            }
            savedBody = applyEdits(body, changes);
        }
    } finally {
        if (switched && await selectedTrackerNote() === id) {
            try {
                if (savedBody !== null) {
                    const committed = savedBody;
                    await waitFor(async () => {
                        await requireSelected(id);
                        const live = await readTrackerEditor(id);
                        if (live !== committed) throw new TrackerError('The tracker changed while Joplin was saving.');
                        return (await getNote(id)).body.replace(/\r\n/g, '\n') === committed ? true : null;
                    }, 'Joplin is still saving the habit change.');
                }
                await setEditorMode(id, false);
            } catch { restoreFailed = true; }
        }
    }
    if (restoreFailed) return 'Habit updated in the Markdown editor. Use Toggle editors to return to Rich Text.';
    return 'Habit updated.';
}
