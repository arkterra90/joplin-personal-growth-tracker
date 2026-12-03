import joplin from 'api';
import { ViewHandle } from 'api/types';
import { Tracker, parseTracker } from '../core/markdown';
import { applicable, calendarDate, Day, localToday, monthKey, monthName, record, statuses } from '../core/model';
import { fmtPercent, scoreMonth } from '../core/score';
import { dateKey, readTodayChange } from '../core/today';
import { getSettings, Settings } from '../settings';
import { getNote, Note, openNote, TrackerIndex } from '../storage';
import { html, option } from './html';
import { readTrackerEditor, selectedTrackerNote, updateTodayInEditor } from './todayEditor';

const button = (action: string, label: string, value = '') =>
    `<button type="button" data-today-action="${action}" data-value="${html(value)}">${html(label)}</button>`;
const empty = (message: string) => `<p class="pgt-empty">${html(message)}</p>`;

export class TodayPanel {
    private handle: ViewHandle | null = null;
    private isOpen = false;
    private busy = false;
    private revision = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private targets = new Set<string>();
    private currentId: string | null = null;
    private shownDate = '';

    constructor(private index: TrackerIndex, private create: (day: Day) => Promise<void>) {}

    async open() {
        if (!this.handle) {
            const handle = await joplin.views.panels.create('pgt-today');
            this.handle = handle;
            await joplin.views.panels.addScript(handle, './ui/panel.css');
            await joplin.views.panels.addScript(handle, './ui/todayPanelView.js');
            await joplin.views.panels.onMessage(handle, (message: unknown) => this.receive(message));
        }
        await joplin.views.panels.show(this.handle);
        this.isOpen = true;
        await this.render();
    }

    schedule() {
        if (!this.isOpen || !this.handle || this.busy) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            if (!this.busy && this.isOpen) {
                void joplin.views.panels.visible(this.handle!).then(visible => visible ? this.render() : undefined)
                    .catch(error => console.error('Personal Growth Tracker today panel:', error instanceof Error ? error.message : 'failed'));
            }
        }, 200);
    }

    private async receive(message: unknown) {
        if (!record(message) || this.busy || !this.isOpen || typeof message.action !== 'string') return { ok: false };
        this.busy = true;
        try {
            let notice = '';
            const today = localToday();
            if (message.action === 'change') {
                const change = readTodayChange(message, today);
                if (change.noteId !== this.currentId) {
                    return { ok: false, error: 'The panel is showing a different note. Refresh and try again.' };
                }
                notice = await updateTodayInEditor(change);
            } else if (message.action === 'open' && typeof message.value === 'string' && this.targets.has(message.value)) {
                await openNote(message.value);
            } else if (message.action === 'create' && this.targets.size === 0) {
                await this.create(today);
            } else if (message.action === 'close') {
                this.isOpen = false;
                await joplin.views.panels.hide(this.handle!);
                return { ok: true };
            } else if (message.action === 'clock') {
                if (dateKey(today) === this.shownDate) return { ok: true };
            } else if (message.action === 'refresh') {
                this.index.invalidate();
            } else return { ok: false };

            await this.render();
            return { ok: true, notice };
        } catch (error) {
            await this.render().catch(() => undefined);
            return { ok: false, error: error instanceof Error ? error.message : 'The habit change failed.' };
        } finally {
            this.busy = false;
        }
    }

    private async render() {
        const revision = ++this.revision;
        const id = await selectedTrackerNote();
        const today = localToday();
        const settings = await getSettings();
        let targets = new Set<string>();
        let currentId = null as string | null;
        let content: string;
        try {
            const note = id ? await getNote(id) : null;
            // The live editor is read only when CodeMirror is configured. Rich Text uses the saved preview.
            const [markdown] = await joplin.settings.globalValues(['editor.codeView']);
            const live = id && markdown === true ? await readTrackerEditor(id).catch(() => null) : null;
            const tracker = note ? parseTracker(live ?? note.body) : null;
            if (note && tracker && monthKey(tracker.meta) === monthKey(today)) {
                currentId = note.id;
                content = entries(note, tracker, today, settings);
            } else {
                await this.index.ensure();
                const candidates = [
                    ...this.index.records().filter(item => monthKey(item.meta) === monthKey(today)),
                    ...this.index.issues().filter(item => item.meta && monthKey(item.meta) === monthKey(today)),
                ];
                targets = new Set(candidates.map(candidate => candidate.noteId));
                content = candidates.length
                    ? empty(`Open a tracker for ${monthName(today)} to log today’s habits.`) +
                        candidates.map(candidate => button('open', candidate.title, candidate.noteId)).join('')
                    : empty(`No tracker found for ${monthName(today)}.`) + button('create', 'Create this month’s tracker');
            }
        } catch (error) {
            content = empty(error instanceof Error ? error.message : 'The tracker could not be loaded.');
        }
        if (revision !== this.revision || !this.isOpen) return;

        this.targets = targets;
        this.currentId = currentId;
        this.shownDate = dateKey(today);
        const formattedDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(calendarDate(today, today.day));
        await joplin.views.panels.setHtml(this.handle!, `<main class="pgt-dashboard pgt-today" data-date="${this.shownDate}">
            <header class="pgt-header">
                <div class="pgt-title"><h1>Today’s Habits</h1></div>
                <div class="pgt-today-nav"><span>${html(formattedDate)}</span><div>${button('refresh', 'Refresh')} ${button('close', 'Close')}</div></div>
            </header>
            <p class="pgt-message" role="status"></p>${content}
        </main>`);
    }
}

function entries(note: Note, { meta, table }: Tracker, today: Day, settings: Settings) {
    if (note.is_conflict || note.deleted_time || note.markup_language !== 1) return empty('Open the editable version of this tracker to log a habit.');
    const row = table.records.get(today.day);
    if (!row) return empty('Today’s row is missing. Open the tracker in the Markdown editor to review its daily table.');
    const stats = scoreMonth(meta, table.records, today);
    const coverage = settings.editor.coverage ? ` · <span>Coverage ${fmtPercent(stats.coverage, settings.precision)}</span>` : '';
    const controls = meta.habits.map((habit, index) => {
        const status = row[index];
        const scheduled = status !== 'off' && applicable(habit, meta, today.day);
        const standard = scheduled && habit.standard ? `<small>${html(habit.standard)}</small>` : '';
        const select = scheduled
            ? `<select id="pgt-today-${habit.id}" data-habit="${habit.id}" data-expected="${status}" aria-label="${html(habit.name)} status">
                ${Object.entries(statuses).map(([value, [icon, name]]) => option(value, `${icon} ${name}`, value === status)).join('')}</select>`
            : '<span class="pgt-today-off">Not scheduled</span>';
        return `<li><div><label${scheduled ? ` for="pgt-today-${habit.id}"` : ''}>${html(habit.name)}</label>${standard}</div>${select}</li>`;
    }).join('');
    return `<section class="pgt-today-note" data-note-id="${note.id}" data-tracker-id="${meta.id}">
        <h2>${html(note.title)}</h2>
        <p class="pgt-today-score"><span>Monthly completion ${fmtPercent(stats.completion, settings.precision)}</span>${coverage}</p>
        <ul class="pgt-today-habits">${controls}</ul>
    </section>`;
}
