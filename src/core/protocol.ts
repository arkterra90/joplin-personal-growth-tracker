import { libraryMarker, noteId, record, validHabitList, validLibrary, validMetadata } from './model';
import { Edit, lineEnding, managedBlock, managedEdit, metadataLine, parseLibrary, TrackerError } from './markdown';
import { Day } from './model';
import { librarySummary, migrationEdits, snapshotEdits } from './template';
import { readTodayChange, todayStatusEdits } from './today';

export const editorContentId = 'pgt-cm6';
export const richTextContentId = 'pgt-rich-text';
export const liveRead = 'pgtReadLiveNote';
export const liveEdit = 'pgtEditLiveNote';
export const sourceToggle = 'pgtToggleMarkdownSource';
export const cursorToday = 'pgtJumpToToday';
export const configureEditor = 'pgtConfigureEditor';
export interface EditorOptions { highlight: boolean; gridKeys: boolean; interactive: boolean; coverage: boolean; streaks: boolean }
export const defaultEditorOptions: EditorOptions = { highlight: true, gridKeys: true, interactive: true, coverage: true, streaks: true };
export const validEditorOptions = (input: unknown): input is EditorOptions =>
    record(input) && Object.keys(defaultEditorOptions).every(key => typeof input[key] === 'boolean');

export function resolveLiveEdits(body: string, actualNote: unknown, request: unknown, today: Day): Edit[] {
    if (!record(request) || !noteId(request.noteId) || actualNote !== request.noteId || typeof request.expected !== 'string' ||
        request.expected !== body) throw new TrackerError('The note or its text changed after preview. Reopen the command to review the latest version.');
    if (request.kind === 'today') {
        const change = readTodayChange(request.change, today);
        if (change.noteId !== actualNote) throw new TrackerError('The selected note changed. Open the tracker and try again.');
        return todayStatusEdits(body, change, today);
    }
    if (request.kind === 'convert' && validMetadata(request.meta)) return migrationEdits(body, request.meta, today);
    if (request.kind === 'snapshot' && validHabitList(request.habits)) return snapshotEdits(body, request.habits, today);
    if (request.kind === 'library' && validLibrary(request.library)) {
        const existing = parseLibrary(body);
        if (!existing) throw new TrackerError('The selected note no longer contains synchronized habit settings.');
        const summary = librarySummary(request.library);
        const managed = managedEdit(body, 'library', summary);
        const insert = metadataLine(libraryMarker, request.library);
        const edits: Edit[] = [{ ...existing.range, insert }];
        if (managed) edits.push(managed);
        else {
            const nl = lineEnding(body);
            edits.push({ from: body.length, to: body.length, insert: `${nl}${nl}${managedBlock('library', summary).replace(/\n/g, nl)}${nl}` });
        }
        return edits.filter(edit => body.slice(edit.from, edit.to) !== edit.insert);
    }
    throw new TrackerError('The editor received an invalid growth tracker request.');
}
