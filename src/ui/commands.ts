import joplin from 'api';
import { ButtonSpec, ToastType, ViewHandle } from 'api/types';
import { randomUUID } from 'node:crypto';
import {
    defaultLibrary, Habit, Library, localToday, Metadata, Month, monthKey, months, newHabit, normalizeName,
    noteId, record, singleLine, snapshot, trackerTitle, validHabit, validLibrary, validMonth, weekdays,
} from '../core/model';
import { legacyGoals, parseLegacyTable, parseTracker, TrackerError } from '../core/markdown';
import { defaultTemplate, libraryBody, migrationEdits, monthlyBody, snapshotEdits } from '../core/template';
import { liveEdit, liveRead } from '../core/protocol';
import { getNote, notebooks, openNote, TrackerIndex } from '../storage';
import { getSettings, setNotebook, Settings } from '../settings';
import { checkbox, checked, field, form, html, numberInput, numericField, option, textInput } from './html';

const uuid = () => randomUUID().replace(/-/g, '');
const cancel: ButtonSpec = { id: 'cancel', title: 'Cancel' };
const save: ButtonSpec = { id: 'ok', title: 'Save' };
export const toast = (message: string, type = ToastType.Info) => joplin.views.dialogs.showToast({ message, type });
export const editorCommand = (name: string, ...args: unknown[]) => joplin.commands.execute('editor.execCommand', { name, args });

async function selectedId(): Promise<string> {
    const selected = await joplin.workspace.selectedNoteIds();
    if (selected.length !== 1 || !noteId(selected[0])) throw new TrackerError('Select one note in Joplin first.');
    return selected[0];
}
async function editorBody(id: string, retry = false): Promise<string> {
    for (let attempt = 0; attempt < (retry ? 15 : 1); attempt++) {
        const data: unknown = await editorCommand(liveRead, id);
        if (record(data) && data.noteId === id && typeof data.body === 'string') return data.body;
        if (retry) await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new TrackerError('Open the note in Joplin’s editable Markdown pane and try again.');
}
async function commit(id: string, body: string, change: Record<string, unknown>) {
    const result: unknown = await editorCommand(liveEdit, { ...change, noteId: id, expected: body });
    if (!record(result) || result.ok !== true) {
        throw new TrackerError(record(result) && typeof result.error === 'string' ? result.error : 'The Markdown editor could not apply the update.');
    }
}

export class TrackerDialogs {
    private handle: ViewHandle | null = null;
    private active = false;
    constructor(private index: TrackerIndex) {}

    async init() {
        this.handle = await joplin.views.dialogs.create('pgt-dialog');
        await joplin.views.dialogs.addScript(this.handle, './ui/panel.css');
        await joplin.views.dialogs.addScript(this.handle, './ui/forms.js');
    }
    async exclusive(work: () => Promise<void>) {
        if (this.active) return;
        this.active = true;
        try { await work(); } finally { this.active = false; }
    }
    private async show(title: string, content: string, buttons: ButtonSpec[], intro = '') {
        const id = this.handle!;
        await joplin.views.dialogs.setHtml(id, form(title, content, intro));
        await joplin.views.dialogs.setButtons(id, buttons);
        const result = await joplin.views.dialogs.open(id);
        return { id: result.id, data: record(result.formData?.tracker) ? result.formData.tracker as Record<string, unknown> : {} };
    }

    async generate(period: Month = localToday()) {
        this.index.invalidate();
        const folderSelection: Promise<{ id: string } | null> = joplin.workspace.selectedFolder();
        const [settings, allFolders, source, selectedFolder] = await Promise.all([
            getSettings(), notebooks(), this.index.library(), folderSelection,
        ]);
        if (!allFolders.length) throw new TrackerError('Create a Joplin notebook before generating a monthly tracker.');
        const habits = source.value.habits.filter(habit => habit.state === 'active');
        if (!habits.length) throw new TrackerError('Activate at least one habit in Manage Growth Habits.');
        const folder = allFolders.find(item => item.id === settings.notebook)?.id ??
            allFolders.find(item => item.id === selectedFolder?.id)?.id ?? allFolders[0].id;
        const fields = `<div class="pgt-fields">${field('Month', `<select name="month">${months.map((name, index) => option(index + 1, name, period.month === index + 1)).join('')}</select>`)}
            ${field('Year', numberInput('year', period.year, 1, 9999))}
            ${field('Notebook', `<select name="notebook">${allFolders.map(item => option(item.id, item.title, folder === item.id)).join('')}</select>`)}
            ${field('Title', `<input name="title" type="text" maxlength="120" placeholder="${html(trackerTitle(period))}">`)}
            ${field('Template', `<select name="template">${source.value.template !== null ? option('custom', 'Synchronized template', true) : ''}${option('default', 'Default template')}</select>`)}
            </div><label class="pgt-inline">${checkbox('remember', false)} Make this my default notebook</label>
            <fieldset><legend>Habits and goals</legend><div class="pgt-habit-choices">${habits.map((habit, index) => `<label class="pgt-inline">${checkbox(`use${index}`, true)} ${html(habit.name)}</label><label class="pgt-inline"><span class="pgt-sr">Goal for ${html(habit.name)}</span>${numberInput(`goal${index}`, habit.goal, 0, 100, 'any')} %</label>`).join('')}</div></fieldset>`;
        const result = await this.show('Create Monthly Growth Tracker', fields, [{ id: 'ok', title: 'Create tracker' }, cancel]);
        if (result.id !== 'ok') return;
        const data = result.data;
        const month = { year: numericField(data, 'year', 1, 9999, true), month: numericField(data, 'month', 1, 12, true) };
        const parent = data.notebook;
        if (!noteId(parent) || !allFolders.some(item => item.id === parent)) throw new TrackerError('Select a valid destination notebook.');
        const customTitle = typeof data.title === 'string' ? data.title.trim() : '';
        if (!singleLine(customTitle)) throw new TrackerError('Use a single-line title with at most 120 characters.');
        const title = customTitle || trackerTitle(month);
        const day = localToday();
        const selected = habits.flatMap((habit, index) => checked(data[`use${index}`]) ? [
            snapshot({ ...habit, goal: numericField(data, `goal${index}`, 0, 100) }),
        ] : []);
        if (!selected.length) throw new TrackerError('Select at least one active habit.');
        const meta: Metadata = { ...month, v: 1, id: uuid(), habits: selected };
        const template = data.template === 'custom' ? source.value.template ?? defaultTemplate : defaultTemplate;
        const body = monthlyBody(meta, title, template, day);
        await this.index.ensure();
        const duplicates = [
            ...this.index.records().filter(item => monthKey(item.meta) === monthKey(month)),
            ...this.index.issues().filter(item => item.meta && monthKey(item.meta) === monthKey(month)),
        ];
        if (duplicates.length) {
            const action = await this.show('Tracker already exists', field('Existing tracker', `<select name="note">${duplicates.map(item => option(item.noteId, item.title)).join('')}</select>`),
                [{ id: 'ok', title: 'Open tracker' }, { id: 'duplicate', title: 'Create another tracker' }, cancel],
                'Choose the existing note or explicitly create a separate tracker for the same month.');
            if (action.id === 'ok' && noteId(action.data.note) && duplicates.some(item => item.noteId === action.data.note)) await openNote(action.data.note);
            if (action.id !== 'duplicate') return;
        }
        const note = await joplin.data.post(['notes'], null, { parent_id: parent, title, body });
        if (!noteId(note?.id)) throw new TrackerError('Joplin did not return the newly created note.');
        this.index.remember({ id: note.id, parent_id: parent, title, body });
        if (checked(data.remember)) await setNotebook(parent);
        await openNote(note.id);
    }

    async manageHabits() {
        const source = await this.index.library();
        const settings = await getSettings();
        const initial = source.value;
        const habits = initial.habits;
        const list = field('Habit', `<select name="habit">${option('', 'Add a habit', true)}${habits.map(habit => option(habit.id, `${habit.name}${habit.state === 'active' ? '' : ` · ${habit.state}`}`)).join('')}</select>`);
        const result = await this.show('Manage Growth Habits', list, [
            { id: 'ok', title: 'Edit or add' }, { id: 'up', title: 'Move up' }, { id: 'down', title: 'Move down' }, cancel,
        ], 'This library sets the defaults for future trackers. Run Apply Habit Settings to This Month to change an existing snapshot.');
        if (result.id === 'cancel') return;
        const index = habits.findIndex(habit => habit.id === result.data.habit);
        if (result.id === 'up' || result.id === 'down') {
            const destination = index + (result.id === 'up' ? -1 : 1);
            if (index < 0 || destination < 0 || destination >= habits.length) { await toast('Choose a habit that can move in that direction.'); return; }
            const reordered = [...habits];
            [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
            await this.saveLibrary(source, { ...initial, habits: reordered });
            return;
        }
        if (result.id !== 'ok') return;
        const existing = habits[index];
        const draft = existing ?? newHabit(uuid(), '', settings.goal, settings.partial, settings.days);
        const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const fields = `<div class="pgt-fields">
            ${field('Name', textInput('name', draft.name, 120, true))}
            ${field('Status', `<select name="state">${option('active', 'Active', draft.state === 'active')}${option('paused', 'Paused', draft.state === 'paused')}${option('archived', 'Archived', draft.state === 'archived')}</select>`)}
            ${field('Description', textInput('description', draft.description, 1000))}
            ${field('Completion standard', textInput('standard', draft.standard, 1000))}
            ${field('Partial completion standard', textInput('partialStandard', draft.partialStandard, 1000))}
            ${field('Goal (%)', numberInput('goal', draft.goal, 0, 100, 'any'))}
            ${field('Partial credit (0–1)', numberInput('partial', draft.partial, 0, 1, 'any'))}
            ${field('Accent color', `<input type="color" name="color" value="${html(draft.color)}">`)}
            </div><fieldset><legend>Applicable weekdays</legend><div class="pgt-weekdays">${weekdays.map(offset => {
                const day = (offset + settings.weekStart) % 7;
                return `<label class="pgt-inline">${checkbox(`day${day}`, draft.days.includes(day))} ${names[day]}</label>`;
            }).join('')}</div></fieldset>`;
        const details = await this.show(existing ? `Edit ${existing.name}` : 'Add a Habit', fields, [save, cancel]);
        if (details.id !== 'ok') return;
        const data = details.data;
        const edited: unknown = {
            id: draft.id, name: typeof data.name === 'string' ? data.name.trim() : '', description: data.description ?? '',
            standard: data.standard ?? '', partialStandard: data.partialStandard ?? '', color: data.color, state: data.state,
            goal: numericField(data, 'goal', 0, 100), partial: numericField(data, 'partial', 0, 1),
            days: weekdays.filter(day => checked(data[`day${day}`])),
        };
        if (!validHabit(edited)) throw new TrackerError('Choose a habit name, at least one applicable weekday, and valid standards and color.');
        const updated = existing ? habits.map(habit => habit.id === existing.id ? edited : habit) : [...habits, edited];
        await this.saveLibrary(source, { ...initial, habits: updated });
        await toast(existing ? 'Habit updated.' : 'Habit added.', ToastType.Success);
    }

    async manageTemplate() {
        const source = await this.index.library();
        const result = await this.show('Monthly Tracker Template', field('Template Markdown',
            `<textarea name="template" maxlength="40000" rows="19" spellcheck="false">${html(source.value.template ?? defaultTemplate)}</textarea>`),
            [save, { id: 'restore', title: 'Restore default' }, cancel],
            'Keep the title, scorecard, standards, and dailyTracker placeholders and the Daily Habit Tracker heading. Changes apply to future trackers.');
        if (result.id !== 'ok' && result.id !== 'restore') return;
        const template = result.id === 'restore' ? null : result.data.template;
        if (template !== null && typeof template !== 'string') throw new TrackerError('Provide a template or choose Restore default.');
        const day = localToday();
        const habits = source.value.habits.filter(habit => habit.state === 'active');
        monthlyBody({ ...day, v: 1, id: uuid(), habits: (habits.length ? habits : defaultLibrary().habits).map(snapshot) }, trackerTitle(day), template ?? defaultTemplate, day);
        await this.saveLibrary(source, { ...source.value, template });
        await toast('Monthly template saved.', ToastType.Success);
    }

    private async saveLibrary(source: Awaited<ReturnType<TrackerIndex['library']>>, value: Library) {
        if (!validLibrary(value)) throw new TrackerError('Use distinct habit names and keep the library at 100 habits or fewer.');
        const latest = await this.index.library();
        if (latest.note?.id !== source.note?.id || latest.note?.body !== source.note?.body) {
            throw new TrackerError('The synchronized habit library changed. Reopen the command and review the latest settings.');
        }
        if (latest.note) {
            const id = latest.note.id;
            await openNote(id);
            const live = await editorBody(id, true);
            if (live !== latest.note.body.replace(/\r\n/g, '\n')) throw new TrackerError('The settings note has unsaved changes. Review them in the Markdown editor first.');
            await commit(id, live, { kind: 'library', library: value });
            return;
        }
        const folder = await joplin.workspace.selectedFolder();
        const choices = await notebooks();
        const folderId = choices.find(item => item.id === folder?.id)?.id ?? choices[0]?.id;
        if (!folderId) throw new TrackerError('Create a notebook to store the synchronized habit settings.');
        const body = libraryBody(value);
        const title = 'Personal Growth Tracker Settings';
        const created = await joplin.data.post(['notes'], null, { parent_id: folderId, title, body });
        if (!noteId(created?.id)) throw new TrackerError('Joplin did not create the growth settings note.');
        this.index.remember({ id: created.id, title, body, parent_id: folderId });
    }

    async applySnapshot() {
        const id = await selectedId();
        const [body, source] = await Promise.all([editorBody(id), this.index.library()]);
        const changes = snapshotEdits(body, source.value.habits, localToday());
        if (!changes.length) { await toast('This month already uses these habit settings.'); return; }
        const answer = await this.show('Apply Habit Settings to This Month',
            '<p>Update this month’s names, standards, goals, schedules, and partial credit. The tracker keeps historical entries for paused or archived habits. New columns start after the elapsed days.</p>',
            [{ id: 'ok', title: 'Apply to this month' }, cancel]);
        if (answer.id !== 'ok') return;
        await commit(id, body, { kind: 'snapshot', habits: source.value.habits });
        await toast('This month’s habit snapshot was updated.', ToastType.Success);
    }

    async migrate() {
        const id = await selectedId();
        const [body, note, settings, source] = await Promise.all([editorBody(id), getNote(id), getSettings(), this.index.library()]);
        if (parseTracker(body)) { await toast('This note is already a growth tracker.'); return; }
        const table = parseLegacyTable(body);
        const candidates = this.historyHabits(source.value);
        const historicalGoals = legacyGoals(body);
        const suggested = legacyMonth(note.title + '\n' + body.slice(0, 300));
        const today = localToday();
        const period = suggested ?? today;
        const rows = table.names.map((column, index) => {
            const matching = candidates.filter(candidate => candidate.names.some(name => normalizeName(name) === normalizeName(column)));
            const selected = matching.length === 1 ? matching[0].habit.id : '';
            const useGoal = historicalGoals.get(normalizeName(column)) ?? (matching.length === 1 ? matching[0].habit.goal : settings.goal);
            return `<div class="pgt-mapping-row"><strong>${html(column)}</strong>${field(`Match for ${column}`,
                `<select name="map${index}">${option('', 'Choose a match', !selected)}${option('new', 'Create a separate historical habit')}${candidates.map(({ habit, names }) =>
                option(habit.id, names.length > 1 ? `${habit.name} · ${names.join(' / ')}` : habit.name, selected === habit.id)).join('')}</select>`)}
                ${field('Historical goal (%)', numberInput(`goal${index}`, useGoal, 0, 100, 'any'))}</div>`;
        });
        const total = [...table.records.values()].flat().filter(value => value !== 'off' && value !== 'unrecorded').length;
        const result = await this.show('Convert Existing Note to Growth Tracker',
            `<div class="pgt-fields">${field('Year', numberInput('year', period.year, 1, 9999))}${field('Month', `<select name="month">${months.map((name, index) => option(index + 1, name, index + 1 === period.month)).join('')}</select>`)}</div>
            <fieldset><legend>Map historical columns</legend>${rows.join('')}</fieldset>`, [{ id: 'ok', title: 'Convert note' }, cancel],
            `Found ${table.days.size} daily rows and ${total} recorded entries. Conversion keeps the entries and reflections, adds missing rows and a managed scorecard, and assigns stable habit IDs.`);
        if (result.id !== 'ok') return;
        const data = result.data;
        const month = { year: numericField(data, 'year', 1, 9999, true), month: numericField(data, 'month', 1, 12, true) };
        const habits = table.names.map((column, index) => {
            const choice = data[`map${index}`];
            const known = candidates.find(candidate => candidate.habit.id === choice)?.habit;
            if (!known && choice !== 'new') throw new TrackerError(`Choose a historical mapping for ${column}.`);
            const habit = known ?? newHabit(uuid(), column, settings.goal, settings.partial);
            return { ...snapshot(habit), column, days: [...weekdays], goal: numericField(data, `goal${index}`, 0, 100) };
        });
        const meta: Metadata = { ...month, v: 1, id: uuid(), habits };
        migrationEdits(body, meta, today);
        await commit(id, body, { kind: 'convert', meta });
        await toast('The note was converted to a growth tracker.', ToastType.Success);
    }

    private historyHabits(library: Library) {
        const entries = new Map<string, { habit: Habit; names: string[] }>();
        for (const habit of library.habits) entries.set(habit.id, { habit, names: [habit.name] });
        for (const record of this.index.records()) for (const habit of record.meta.habits) {
            const entry = entries.get(habit.id) ?? { habit, names: [] };
            for (const name of [habit.name, habit.column]) if (!entry.names.includes(name)) entry.names.push(name);
            entries.set(habit.id, entry);
        }
        for (const [id, aliases] of Object.entries({ 'up-by-5': ['5 AM', '5am'], reading: ['Reading'] })) {
            entries.get(id)?.names.push(...aliases);
        }
        return [...entries.values()];
    }
}

function legacyMonth(text: string): Month | null {
    const yearMonth = /\b(\d{4})-(0[1-9]|1[0-2])\b/.exec(text);
    if (yearMonth) {
        const date = { year: Number(yearMonth[1]), month: Number(yearMonth[2]) };
        if (validMonth(date)) return date;
    }
    const monthYear = new RegExp(`\\b(${months.join('|')})\\s+(\\d{4})\\b`, 'i').exec(text);
    if (!monthYear) return null;
    const date = { year: Number(monthYear[2]), month: months.findIndex(name => name.toLowerCase() === monthYear[1].toLowerCase()) + 1 };
    return validMonth(date) ? date : null;
}
