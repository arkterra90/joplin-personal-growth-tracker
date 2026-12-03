import type { CodeMirrorControl } from '../api/types';
import { FacetReader, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from '@codemirror/view';
import { applicable, CellStatus, isStatus, localToday, monthKey, noteId, statuses } from './core/model';
import { changeStatus, parseTracker, summaryEdits, Tracker } from './core/markdown';
import { fmtNumber, fmtPercent, scoreMonth } from './core/score';
import {
    configureEditor, cursorToday, defaultEditorOptions, EditorOptions, liveEdit, liveRead, resolveLiveEdits, sourceToggle, validEditorOptions,
} from './core/protocol';

type NoteFacet = FacetReader<string>;
interface WidgetState { decorations: DecorationSet; raw: string | null; options: EditorOptions }
const display = StateEffect.define<string | null>();
const preferences = StateEffect.define<EditorOptions>();
const refresh = StateEffect.define<null>();
const statusKeys = Object.keys(statuses) as (keyof typeof statuses)[];
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The habit status could not be saved.';
const dayLabel = (day: number) => String(day).padStart(2, '0');

function append<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, type: K, value?: string): HTMLElementTagNameMap[K] {
    const child = parent.ownerDocument.createElement(type);
    if (value !== undefined) child.textContent = value;
    parent.append(child);
    return child;
}

class TrackerWidget extends WidgetType {
    constructor(private tracker: Tracker, private boundNote: string, private noteFacet: NoteFacet, private options: EditorOptions) { super(); }

    private summary(score: ReturnType<typeof scoreMonth>): string {
        const text = [`Completion ${fmtPercent(score.completion)}`];
        if (this.options.coverage) text.push(`Coverage ${fmtPercent(score.coverage)}`);
        if (this.options.streaks) text.push(`Perfect streak ${score.perfectStreak.current}`);
        return text.join(' · ');
    }

    private status(select: HTMLSelectElement, day: number, column: number, status: CellStatus) {
        if (status === 'off') return;
        const label = `${this.tracker.meta.habits[column].name}, ${monthKey(this.tracker.meta)}-${dayLabel(day)}`;
        select.value = status;
        select.title = `${label}: ${statuses[status][1]}`;
        select.dataset.status = status;
        const icon = select.parentElement?.querySelector<HTMLElement>('.pgt-select-symbol');
        if (icon) icon.textContent = statuses[status][0];
    }

    toDOM(view: EditorView): HTMLElement {
        const { meta, table } = this.tracker;
        const today = localToday();
        const score = scoreMonth(meta, table.records, today);
        const root = view.dom.ownerDocument.createElement('section');
        root.className = 'pgt-editor';
        root.setAttribute('aria-label', 'Daily habit tracker');
        const bar = append(root, 'div');
        bar.className = 'pgt-editor-bar';
        const summary = append(bar, 'span', this.summary(score));
        summary.dataset.summary = '';
        const raw = append(bar, 'button', 'Edit table in Joplin');
        raw.type = 'button';
        raw.addEventListener('click', () => {
            const live = parseTracker(view.state.doc.toString());
            if (!live || live.meta.id !== meta.id || view.state.facet(this.noteFacet) !== this.boundNote) return;
            view.dispatch({ effects: display.of(this.boundNote), selection: { anchor: live.table.from } });
            view.focus();
        });
        const feedback = append(root, 'div');
        feedback.className = 'pgt-editor-feedback';
        feedback.setAttribute('role', 'status');
        const scroller = append(root, 'div');
        scroller.className = 'pgt-editor-scroll';
        scroller.tabIndex = 0;
        scroller.setAttribute('aria-label', 'Habit entries');
        const grid = append(scroller, 'table');
        const headings = append(append(grid, 'thead'), 'tr');
        append(headings, 'th', 'Day').scope = 'col';
        for (const habit of meta.habits) {
            const th = append(headings, 'th', habit.name);
            th.scope = 'col';
            th.title = [habit.standard, habit.partialStandard].filter(Boolean).join('\n');
            th.style.setProperty('--pgt-habit-color', habit.color);
            th.className = 'pgt-editor-habit';
        }
        const gridBody = append(grid, 'tbody');
        const selects: HTMLSelectElement[] = [];
        for (const [day, row] of table.records) {
            const tr = append(gridBody, 'tr');
            const date = append(tr, 'th', dayLabel(day));
            date.scope = 'row';
            if (this.options.highlight && day === today.day && monthKey(meta) === monthKey(today)) {
                tr.className = 'pgt-editor-today';
                date.setAttribute('aria-current', 'date');
                date.title = 'Today';
            }
            for (const [column, habit] of meta.habits.entries()) {
                const td = append(tr, 'td');
                if (!applicable(habit, meta, day) || row[column] === 'off') {
                    const off = append(td, 'span', '—');
                    off.setAttribute('aria-label', 'Not scheduled');
                    off.title = 'Not scheduled';
                    continue;
                }
                const control = append(td, 'span');
                control.className = 'pgt-select';
                const select = append(control, 'select');
                const icon = append(control, 'span');
                icon.className = 'pgt-select-symbol';
                icon.setAttribute('aria-hidden', 'true');
                const label = `${habit.name}, ${monthKey(meta)}-${dayLabel(day)}`;
                select.dataset.key = `${day}:${column}`;
                select.setAttribute('aria-label', label);
                for (const status of statusKeys) {
                    const [symbol, name] = statuses[status];
                    const option = append(select, 'option', `${symbol} ${name}`);
                    option.value = status;
                }
                this.status(select, day, column, row[column]);
                select.disabled = view.state.readOnly;
                select.addEventListener('change', () => {
                    const status = select.value;
                    try {
                        if (view.state.readOnly || view.state.facet(this.noteFacet) !== this.boundNote || !isStatus(status)) {
                            throw new Error('The selected note changed. Open its tracker and try again.');
                        }
                        const changes = changeStatus(view.state.doc.toString(), {
                            day, habitId: habit.id, trackerId: meta.id, status, expected: select.dataset.status as CellStatus,
                        }, localToday());
                        if (changes.length) {
                            feedback.textContent = '';
                            view.dispatch({ changes, userEvent: 'input.pgt-status' });
                        }
                        const replacement = view.dom.querySelector<HTMLSelectElement>(`.pgt-editor select[data-key="${day}:${column}"]`);
                        replacement?.focus({ preventScroll: true });
                    } catch (error) {
                        select.value = select.dataset.status ?? 'unrecorded';
                        feedback.textContent = errorText(error);
                    }
                });
                selects.push(select);
            }
        }
        const footer = append(grid, 'tfoot');
        const total = append(footer, 'tr');
        append(total, 'th', 'Total').scope = 'row';
        const percent = append(footer, 'tr');
        append(percent, 'th', 'Percent').scope = 'row';
        for (const habit of score.habits) {
            append(total, 'td', habit.recorded ? fmtNumber(habit.points, 3) : '—');
            append(percent, 'td', fmtPercent(habit.completion));
        }
        if (this.options.gridKeys) scroller.addEventListener('keydown', event => {
            if (!event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            const selected = event.target as HTMLSelectElement;
            const key = selected.dataset.key;
            if (!key) return;
            const [row, column] = key.split(':').map(Number);
            const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
            const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
            const target = selects.filter(cell => {
                const [r, c] = cell.dataset.key!.split(':').map(Number);
                return horizontal ? r === row && (c - column) * direction > 0 : c === column && (r - row) * direction > 0;
            });
            if (target.length) {
                event.preventDefault();
                (direction > 0 ? target[0] : target.at(-1))?.focus();
            }
        });
        return root;
    }

    updateDOM(root: HTMLElement, view: EditorView, previous: TrackerWidget): boolean {
        if (previous.boundNote !== this.boundNote || previous.tracker.meta.id !== this.tracker.meta.id) return false;
        const { meta, table } = this.tracker;
        const last = previous.tracker;
        const sameColumns = JSON.stringify(meta.habits) === JSON.stringify(last.meta.habits);
        const sameShape = sameColumns && table.records.size === last.table.records.size && [...table.records].every(([day, row]) =>
            last.table.records.has(day) && row.every((status, column) => (status === 'off') === (last.table.records.get(day)![column] === 'off')));
        if (sameShape && this.options.gridKeys === previous.options.gridKeys) {
            const today = localToday();
            const score = scoreMonth(meta, table.records, today);
            root.querySelector<HTMLElement>('[data-summary]')!.textContent = this.summary(score);
            for (const select of root.querySelectorAll<HTMLSelectElement>('select[data-key]')) {
                const [day, column] = select.dataset.key!.split(':').map(Number);
                const status = table.records.get(day)![column];
                if (select.dataset.status !== status) this.status(select, day, column, status);
                select.disabled = view.state.readOnly;
            }
            const todayRow = this.options.highlight && monthKey(meta) === monthKey(today) ? dayLabel(today.day) : '';
            for (const row of root.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
                const heading = row.cells[0];
                const current = heading.textContent === todayRow;
                row.classList.toggle('pgt-editor-today', current);
                if (current) heading.setAttribute('aria-current', 'date');
                else heading.removeAttribute('aria-current');
            }
            const footer = root.querySelector<HTMLTableSectionElement>('tfoot')!;
            for (const [column, habit] of score.habits.entries()) {
                footer.rows[0].cells[column + 1].textContent = habit.recorded ? fmtNumber(habit.points, 3) : '—';
                footer.rows[1].cells[column + 1].textContent = fmtPercent(habit.completion);
            }
            return true;
        }
        const old = root.querySelector('.pgt-editor-scroll');
        const active = root.ownerDocument.activeElement as HTMLElement | null;
        const key = root.contains(active) ? active?.dataset.key : undefined;
        const next = this.toDOM(view);
        root.replaceChildren(...Array.from(next.childNodes));
        const newScroller = root.querySelector('.pgt-editor-scroll');
        if (old && newScroller) newScroller.scrollLeft = old.scrollLeft;
        if (key && /^\d+:\d+$/.test(key)) root.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
        return true;
    }
}

export default (context: { postMessage: (message: unknown) => Promise<unknown> }) => ({
    plugin(control: CodeMirrorControl) {
        if (!control.cm6 || !control.joplinExtensions?.noteIdFacet) return;
        const view = control.editor as EditorView;
        const facet = control.joplinExtensions.noteIdFacet as NoteFacet;
        const state = StateField.define<WidgetState>({
            create(editor) { return rebuild(editor.doc.toString(), editor.facet(facet), null, defaultEditorOptions); },
            update(value, transaction) {
                let raw = value.raw;
                let options = value.options;
                const current = transaction.state.facet(facet);
                const switched = transaction.startState.facet(facet) !== current;
                if (switched) raw = null;
                for (const effect of transaction.effects) {
                    if (effect.is(display)) raw = effect.value;
                    if (effect.is(preferences)) options = effect.value;
                }
                if (!transaction.docChanged && !switched && transaction.startState.readOnly === transaction.state.readOnly && raw === value.raw && options === value.options && !transaction.effects.some(effect => effect.is(refresh))) return value;
                return rebuild(transaction.state.doc.toString(), current, raw, options);
            },
            provide: field => [
                Prec.highest(EditorView.decorations.from(field, value => value.decorations)),
                EditorView.atomicRanges.of(editor => editor.state.field(field).decorations),
            ],
        });

        function rebuild(body: string, id: string, raw: string | null, options: EditorOptions): WidgetState {
            const output = { raw, options, decorations: Decoration.none };
            if (id === raw || !noteId(id) || !options.interactive) return output;
            try {
                const tracker = parseTracker(body);
                if (tracker) {
                    output.decorations = Decoration.set([Decoration.replace({
                        block: true, widget: new TrackerWidget(tracker, id, facet, options),
                    }).range(tracker.table.from, tracker.table.to)]);
                }
            } catch { /* Malformed Markdown stays available for repair. */ }
            return output;
        }

        const autoScore = ViewPlugin.fromClass(class {
            private timer: ReturnType<typeof setTimeout> | undefined;
            private lastDate = monthKey(localToday()) + dayLabel(localToday().day);
            private clock: ReturnType<typeof setInterval>;
            constructor(private editor: EditorView) {
                this.schedule();
                this.clock = setInterval(() => {
                    const today = localToday();
                    const day = monthKey(today) + dayLabel(today.day);
                    if (day === this.lastDate) return;
                    this.lastDate = day;
                    this.editor.dispatch({ effects: refresh.of(null) });
                    this.schedule();
                }, 60_000);
            }
            update(update: ViewUpdate) {
                if (update.docChanged || update.startState.facet(facet) !== update.state.facet(facet)) this.schedule();
            }
            schedule() {
                clearTimeout(this.timer);
                const id = this.editor.state.facet(facet);
                if (!noteId(id)) return;
                this.timer = setTimeout(() => {
                    const editorState = this.editor.state;
                    if (editorState.readOnly || editorState.facet(facet) !== id) return;
                    const body = editorState.doc.toString();
                    try {
                        const tracker = parseTracker(body);
                        const changes = tracker ? summaryEdits(body, tracker, localToday()) : [];
                        if (changes.length) this.editor.dispatch({ changes, annotations: Transaction.addToHistory.of(false) });
                    } catch { /* A partially edited table or score block is left as written. */ }
                }, 450);
            }
            destroy() { clearTimeout(this.timer); clearInterval(this.clock); }
        });

        control.addExtension([state, autoScore]);
        void context.postMessage({ type: 'preferences' }).then(options => {
            if (view.dom.isConnected && view.state.field(state, false) && validEditorOptions(options)) view.dispatch({ effects: preferences.of(options) });
        }).catch(() => undefined);

        control.registerCommand(configureEditor, (options: unknown) => {
            if (validEditorOptions(options)) view.dispatch({ effects: preferences.of(options) });
        });
        control.registerCommand(sourceToggle, () => {
            const id = view.state.facet(facet);
            if (!noteId(id) || !parseTracker(view.state.doc.toString())) return false;
            view.dispatch({ effects: display.of(view.state.field(state).raw === id ? null : id) });
            return true;
        });
        control.registerCommand(cursorToday, () => {
            const today = localToday();
            const tracker = parseTracker(view.state.doc.toString());
            if (!tracker || monthKey(tracker.meta) !== monthKey(today)) return false;
            const element = view.dom.querySelector<HTMLElement>('.pgt-editor-today select') ??
                view.dom.querySelector<HTMLElement>(`.pgt-editor select[data-key^="${today.day}:"]`);
            if (element) { element.focus(); element.scrollIntoView({ block: 'nearest' }); }
            else view.dispatch({ selection: { anchor: tracker.table.days.get(today.day)?.from ?? tracker.table.from }, scrollIntoView: true });
            return true;
        });
        control.registerCommand(liveRead, (id: unknown) =>
            noteId(id) && id === view.state.facet(facet) && !view.state.readOnly ? { noteId: id, body: view.state.doc.toString() } : null);
        control.registerCommand(liveEdit, (request: unknown) => {
            try {
                if (view.state.readOnly) throw new Error('Open the note in the editable Markdown pane.');
                const changes = resolveLiveEdits(view.state.doc.toString(), view.state.facet(facet), request, localToday());
                if (changes.length) view.dispatch({ changes, userEvent: 'input.pgt-note' });
                return { ok: true };
            } catch (error) { return { ok: false, error: errorText(error) }; }
        });
    },
    assets: () => [{ name: './ui/editor.css' }],
});
