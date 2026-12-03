import joplin from 'api';
import { ViewHandle } from 'api/types';
import { annualScore, AnnualScore, compareMonths, monthChoices, previousMonth, trend } from '../core/annual';
import { calendarDate, daysInMonth, elapsedDays, Habit, localToday, Month, monthKey, monthName, months, noteId, record, validMonth } from '../core/model';
import { fmtNumber, fmtPercent } from '../core/score';
import { getSettings, Settings } from '../settings';
import { ImportIssue, openNote, TrackerIndex } from '../storage';
import { html, option, table } from './html';

type Tab = 'overview' | 'trends' | 'comparison';
type Mode = 'auto' | 'elapsed' | 'full';
const btn = (action: string, label: string, value = '', css = '') =>
    `<button type="button" data-action="${action}" data-value="${html(value)}"${css ? ` class="${css}"` : ''}>${html(label)}</button>`;
const subheading = (text: string, inner: string) => `<section><h2>${html(text)}</h2>${inner}</section>`;
const blank = (message: string) => `<p class="pgt-empty">${html(message)}</p>`;
const periodFrom = (key: unknown): Month | null => {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}$/.test(key)) return null;
    const [year, month] = key.split('-').map(Number);
    return validMonth({ year, month }) ? { year, month } : null;
};
const pointChange = (value: number | null, precision: number) => {
    if (value === null) return '—';
    if (Math.abs(value) < 0.5 * 10 ** -precision) return '<span class="pgt-same">0 pp</span>';
    return `<span class="${value > 0 ? 'pgt-up' : 'pgt-down'}">${value > 0 ? '↑ +' : '↓ −'}${fmtNumber(Math.abs(value), precision)} pp</span>`;
};

interface DashboardState { year: number; tab: Tab; before: Month; after: Month; mode: Mode; habit: string }

export class Dashboard {
    private handle: ViewHandle | null = null;
    private state: DashboardState | null = null;
    private selected = new Map<string, string>();
    private queued: ReturnType<typeof setTimeout> | undefined;
    private version = 0;
    constructor(private index: TrackerIndex, private generate: (month: Month) => Promise<void>) {}

    async init() {
        const panel = await joplin.views.panels.create('pgt-annual');
        this.handle = panel;
        await joplin.views.panels.addScript(panel, './ui/panel.css');
        await joplin.views.panels.addScript(panel, './ui/panel.js');
        await joplin.views.panels.onMessage(panel, async (message: unknown) => {
            try {
                await this.receive(message);
                return { ok: true };
            } catch (error) {
                return { ok: false, error: error instanceof Error ? error.message : 'The dashboard action failed.' };
            }
        });
        await joplin.views.panels.hide(panel);
    }

    async open() {
        const settings = await getSettings();
        this.index.invalidate();
        if (!this.state) {
            await this.index.ensure();
            this.reset(settings.year || localToday().year, settings.comparison);
        }
        await joplin.views.panels.show(this.handle!);
        await this.render();
    }

    schedule() {
        if (!this.state || !this.handle) return;
        clearTimeout(this.queued);
        this.queued = setTimeout(() => {
            void joplin.views.panels.visible(this.handle!).then(visible => visible ? this.render() : undefined)
                .catch(error => console.error('Personal Growth Tracker dashboard refresh:', error instanceof Error ? error.message : 'failed'));
        }, 250);
    }

    private reset(year: number, mode: Mode, tab: Tab = 'overview') {
        const today = localToday();
        const options = monthChoices(this.index.records(), this.selected);
        const available = [...options.values()].filter(item => item.year === year && item.chosen).map(item => item.month).sort((a, b) => a - b);
        const present = { year, month: today.month };
        const latest = available.at(-1);
        const useCurrentPair = year === today.year && !!options.get(monthKey(present))?.chosen && !!options.get(monthKey(previousMonth(present)))?.chosen;
        const after = { year, month: useCurrentPair ? today.month : latest ?? (year === today.year ? today.month : 12) };
        const before = useCurrentPair || available.length < 2 ? previousMonth(after) : { year, month: available.at(-2)! };
        this.state = { year, tab, before: validMonth(before) ? before : after, after, mode, habit: '' };
    }

    private async receive(message: unknown) {
        if (!record(message) || typeof message.action !== 'string' || typeof message.value !== 'string' || message.value.length > 64 || !this.state) return;
        const { action, value } = message;
        const state = this.state;
        if (action === 'close') { await joplin.views.panels.hide(this.handle!); return; }
        if (action === 'reload') { this.index.invalidate(); await this.render(); return; }
        if (action === 'open') {
            if (!noteId(value) || ![...this.index.records(), ...this.index.issues()].some(item => item.noteId === value)) return;
            await openNote(value);
            return;
        }
        if (action === 'generate') {
            const period = periodFrom(value);
            if (period?.year === state.year) await this.generate(period);
            await this.render();
            return;
        }
        if (action === 'choose') {
            if (!noteId(value)) return;
            const item = this.index.records().find(candidate => candidate.noteId === value);
            if (!item) return;
            this.selected.set(monthKey(item.meta), item.noteId);
        } else if (action === 'tab' && (value === 'overview' || value === 'trends' || value === 'comparison')) {
            state.tab = value;
        } else if (action === 'year' && /^\d{1,4}$/.test(value)) {
            const year = Number(value);
            if (year < 1 || year > 9999) return;
            this.reset(year, state.mode, state.tab);
        } else if ((action === 'before' || action === 'after')) {
            const period = periodFrom(value);
            if (!period) return;
            state[action] = period;
        } else if (action === 'mode' && (value === 'auto' || value === 'elapsed' || value === 'full')) {
            state.mode = value;
        } else if (action === 'habit' && this.index.records().some(item => item.meta.habits.some(habit => habit.id === value))) {
            state.habit = value;
        } else return;
        await this.render();
    }

    private async render() {
        if (!this.state) return;
        const state = { ...this.state };
        const version = ++this.version;
        const settings = await getSettings();
        await this.index.ensure();
        let library: Habit[] = [];
        let notice = '';
        try { library = (await this.index.library()).value.habits; }
        catch (error) { notice = error instanceof Error ? error.message : 'Could not read the habit library.'; }
        const issues = this.index.issues();
        const groups = monthChoices(this.index.records(), this.selected);
        for (const issue of issues) {
            if (!issue.meta) continue;
            const { year, month } = issue.meta;
            const key = monthKey(issue.meta);
            const existing = groups.get(key);
            if (!existing) groups.set(key, { year, month, trackers: [], chosen: null });
            else if (this.selected.get(key) !== existing.chosen?.noteId) existing.chosen = null;
        }
        const today = localToday();
        const annual = annualScore(state.year, groups, today, library);
        const content = state.tab === 'overview' ? overview(annual, settings, issues, state.year) :
            state.tab === 'trends' ? trends(annual, settings, state) : comparison(state, groups, settings);
        const tabs: [Tab, string][] = [['overview', 'Overview'], ['trends', 'Habit trends'], ['comparison', 'Compare']];
        const header = `<header class="pgt-header"><div class="pgt-title"><h1>Annual Growth Dashboard</h1>
            ${btn('close', 'Close', '', 'pgt-quiet')}</div>
            <div class="pgt-year">${state.year > 1 ? btn('year', '‹ Previous year', String(state.year - 1)) : ''}
            <form data-year-form><label><span class="pgt-sr">Dashboard year</span><input name="year" type="number" min="1" max="9999" value="${state.year}" required></label><button type="submit">Go</button></form>
            ${state.year < 9999 ? btn('year', 'Next year ›', String(state.year + 1)) : ''}
            ${btn('reload', 'Refresh', '', 'pgt-quiet')}</div>
            <nav aria-label="Dashboard views">${tabs.map(([id, name]) => `<button type="button" data-action="tab" data-value="${id}" aria-pressed="${id === state.tab}">${name}</button>`).join('')}</nav>
            </header>`;
        if (version === this.version) {
            await joplin.views.panels.setHtml(this.handle!, `<main class="pgt-dashboard">${header}<div role="status" class="pgt-message"></div>
                ${notice ? blank(notice) : ''}${content}</main>`);
        }
    }
}

function overview(annual: AnnualScore, settings: Settings, issues: ImportIssue[], year: number): string {
    const fmt = (value: number | null) => fmtPercent(value, settings.precision);
    const stats: [string, number | string][] = [
        ['YTD completion', fmt(annual.completion)], ['Perfect days', annual.perfect],
        ['Completed entries', annual.totals.completed], ['Partial entries', annual.totals.partial], ['Missed entries', annual.totals.missed],
        ['Strongest habit', annual.strongestHabit ? `${annual.strongestHabit.name} · ${fmt(annual.strongestHabit.completion)}` : '—'],
        ['Weakest habit', annual.weakestHabit ? `${annual.weakestHabit.name} · ${fmt(annual.weakestHabit.completion)}` : '—'],
        ['Strongest month', annual.strongestMonth ? months[annual.strongestMonth.month - 1] : '—'],
        ['Months tracked', annual.trackedMonths], ['Habits meeting goals', annual.eligibleGoals ? `${annual.goalsMet} / ${annual.eligibleGoals}` : '—'],
    ];
    if (settings.editor.coverage) stats.splice(1, 0, ['YTD recording coverage', fmt(annual.coverage)]);
    if (settings.editor.streaks) stats.splice(2, 0, ['Longest perfect streak', annual.perfectStreak.best]);
    const summary = `<dl class="pgt-metrics">${stats.map(([label, value]) => `<div><dt>${html(label)}</dt><dd>${html(value)}</dd></div>`).join('')}</dl>`;
    const issueList = issues.filter(issue => !issue.meta || issue.meta.year === year);
    const integrity = issueList.length ? subheading('Trackers needing review', `<ul class="pgt-issues">${issueList.map(issue =>
        `<li>${btn('open', issue.title, issue.noteId)}<p>${html(issue.message)}</p></li>`).join('')}</ul>`) : '';
    const monthRows = annual.months.map(month => {
        const key = monthKey(month);
        const name = months[month.month - 1];
        const coverage = month.score?.completion != null ? fmt(month.score.coverage) : '—';
        const hasScore = month.score?.completion != null;
        let note = btn('generate', 'Create tracker', key);
        if (month.group) {
            const needsChoice = month.group.trackers.length > 1 || month.group.trackers.some(item => item.conflict) || issueList.some(issue => issue.meta && monthKey(issue.meta) === key);
            const choices = needsChoice && month.group.trackers.length ? `<details><summary>Choose tracker</summary>
                ${month.group.trackers.map(item => `<div class="pgt-choice">${btn('open', item.conflict ? item.title + ' (sync conflict)' : item.title, item.noteId)}${btn('choose', 'Use for reporting', item.noteId)}</div>`).join('')}</details>` : '';
            note = month.item ? btn('open', 'Open note', month.item.noteId) + choices : choices || 'Needs review';
        }
        return [month.item ? btn('open', name, month.item.noteId, 'pgt-link') : html(name), fmt(month.score?.completion ?? null),
            ...(settings.editor.coverage ? [coverage] : []), hasScore ? String(month.score!.perfect) : '—',
            month.score?.eligibleGoals ? `${month.score.goalsMet}/${month.score.eligibleGoals}` : '—', note];
    });
    const goalHeader = settings.annualGoal === 'off' ? [] : [settings.annualGoal === 'attainment' ? 'Goal status' : 'Annual goal'];
    const habits = annual.habits.filter(habit => settings.archived || habit.state !== 'archived');
    const habitRows = habits.map(habit => [
        `${html(habit.name)}${habit.state !== 'active' ? ` <small>${html(habit.state)}</small>` : ''}`, ...goalHeader.map(() => settings.annualGoal === 'attainment' ?
            habit.goal === null ? '—' : habit.goalMet ? 'Met' : 'Below goal' : fmt(habit.goal)),
        fmt(habit.completion), String(habit.completed),
        ...(settings.editor.streaks ? [String(habit.streak.current), String(habit.streak.best)] : []),
    ]);
    const graph = settings.charts ? monthChart(annual, settings) : '';
    return `${summary}${integrity}${subheading('Monthly performance', graph + table(
        ['Month', 'Completion', ...(settings.editor.coverage ? ['Coverage'] : []), 'Perfect days', 'Goals met', 'Tracker'], monthRows, 'Monthly performance'))}
        ${subheading('Annual habit performance', habitRows.length ? table(['Habit', ...goalHeader, 'YTD completion', 'Completed entries',
            ...(settings.editor.streaks ? ['Current streak', 'Best streak'] : [])], habitRows, 'Annual habit performance') :
        blank('Create or convert a monthly tracker to see habit performance.'))}`;
}

function chartBar(value: number | null, label: string, css: string, precision: number, text?: string): string {
    const caption = `${label} ${text ?? fmtPercent(value, precision)}`;
    return value === null ? `<span class="pgt-no-bar" title="${html(caption)}" aria-label="${html(caption)}">—</span>` :
        `<span class="pgt-bar-track" role="img" aria-label="${html(caption)}" title="${html(caption)}"><i class="${css}" style="--value:${Math.max(0, Math.min(100, value))}%"></i></span>`;
}

function monthChart(annual: AnnualScore, settings: Settings): string {
    const bars = annual.months.map(month => {
        const label = months[month.month - 1];
        const complete = month.score?.completion ?? null;
        return `<div class="pgt-chart-month"><div class="pgt-bars">
            ${chartBar(complete, `${label} completion`, 'pgt-completion', settings.precision)}
            ${settings.editor.coverage ? chartBar(complete === null ? null : month.score?.coverage ?? null, `${label} coverage`, 'pgt-coverage', settings.precision) : ''}
            ${chartBar(complete === null ? null : 100 * month.score!.perfect / daysInMonth(month), `${label} perfect days`, 'pgt-perfect', settings.precision, complete === null ? undefined : String(month.score!.perfect))}
            ${chartBar(month.score?.goalRate ?? null, `${label} goals met`, 'pgt-goal', settings.precision)}
            </div><span aria-hidden="true">${label.slice(0, 3)}</span></div>`;
    }).join('');
    return `<div class="pgt-chart-caption"><span><i class="pgt-completion"></i> Completion</span>
        ${settings.editor.coverage ? '<span><i class="pgt-coverage"></i> Coverage</span>' : ''}
        <span><i class="pgt-perfect"></i> Perfect days</span><span><i class="pgt-goal"></i> Goals met</span>
        </div><div class="pgt-chart" aria-label="Monthly completion, coverage, perfect days and goal attainment">${bars}</div>`;
}

function trends(annual: AnnualScore, settings: Settings, state: DashboardState): string {
    const habits = annual.habits.filter(habit => settings.archived || habit.state !== 'archived');
    if (!habits.length) return blank('Create or convert a monthly tracker to see habit trends.');
    const habit = habits.find(candidate => candidate.id === state.habit) ?? habits[0];
    const result = trend(annual, habit.id);
    const fmt = (value: number | null) => fmtPercent(value, settings.precision);
    const month = (entry: (typeof result.points)[number] | null) => entry ? `${months[entry.month - 1]} · ${fmt(entry.completion)}` : '—';
    const heading = `<label class="pgt-field"><span>Habit</span><select data-action="habit">${habits.map(item => option(item.id, item.name, item.id === habit.id)).join('')}</select></label>
        <dl class="pgt-metrics"><div><dt>Best month</dt><dd>${html(month(result.best))}</dd></div><div><dt>Lowest month</dt><dd>${html(month(result.worst))}</dd></div></dl>`;
    const rows = result.points.map((point, index) => {
        const before = result.points[index - 1]?.completion ?? null;
        const change = before === null || point.completion === null ? null : point.completion - before;
        return [months[point.month - 1], fmt(point.completion), fmt(point.goal), pointChange(change, settings.precision)];
    });
    const graph = settings.charts ? `<div class="pgt-chart-caption"><span><i class="pgt-completion"></i> Completion</span><span><i class="pgt-goal"></i> Goal</span></div>
        <div class="pgt-chart" aria-label="Monthly completion and goal for ${html(habit.name)}">${result.points.map(point => {
            const label = months[point.month - 1];
            return `<div class="pgt-chart-month"><div class="pgt-bars">
                ${chartBar(point.completion, `${label} completion`, 'pgt-completion', settings.precision)}
                ${chartBar(point.goal, `${label} goal`, 'pgt-goal', settings.precision)}</div><span aria-hidden="true">${label.slice(0, 3)}</span></div>`;
        }).join('')}</div>` : '';
    return subheading('Habit trends', heading + graph + table(['Month', 'Completion', 'Goal', 'Change from previous month'], rows, `Monthly trend for ${habit.name}`));
}

function comparison(state: DashboardState, groups: ReturnType<typeof monthChoices>, settings: Settings): string {
    const today = localToday();
    const incomplete = (month: Month) => elapsedDays(month, today) > 0 && elapsedDays(month, today) < daysInMonth(month);
    const completed = (month: Month) => elapsedDays(month, today) === daysInMonth(month);
    const comparable = state.mode === 'elapsed' || (state.mode === 'auto' &&
        ((incomplete(state.before) && completed(state.after)) || (incomplete(state.after) && completed(state.before))));
    const result = compareMonths(state.before, state.after, groups, today, comparable);
    const periodValues = new Map<string, Month>([
        ...[...groups].map(([key, group]): [string, Month] => [key, group]),
        ...Array.from({ length: 12 }, (_, index): [string, Month] => {
            const value = { year: state.year, month: index + 1 };
            return [monthKey(value), value];
        }),
        [monthKey(state.before), state.before], [monthKey(state.after), state.after],
    ]);
    const options = (selected: Month) => [...periodValues].sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) =>
        option(key, settings.isoDates ? key : monthName(item), key === monthKey(selected))).join('');
    const controls = `<div class="pgt-fields"><label class="pgt-field"><span>Earlier month</span><select data-action="before">${options(state.before)}</select></label>
        <label class="pgt-field"><span>Later month</span><select data-action="after">${options(state.after)}</select></label>
        <label class="pgt-field"><span>Date ranges</span><select data-action="mode">${option('auto', 'Automatic', state.mode === 'auto')}
        ${option('elapsed', 'Match elapsed dates', state.mode === 'elapsed')}${option('full', 'Each month’s elapsed dates', state.mode === 'full')}</select></label></div>`;
    const range = (month: Month, end: number) => {
        if (!end) return `${monthName(month)} · no elapsed days`;
        if (settings.isoDates) return `${monthKey(month)}-01 to ${monthKey(month)}-${String(end).padStart(2, '0')}`;
        const label = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(calendarDate(month, 1));
        return `${label} 1${end === 1 ? '' : `–${end}`}, ${month.year}`;
    };
    const ranges = `<p class="pgt-note">${html(range(state.before, result.leftEnd))} → ${html(range(state.after, result.rightEnd))}
        · ${comparable ? 'Matched elapsed dates' : 'Each month’s elapsed dates'}</p>`;
    const fmt = (value: number | null) => fmtPercent(value, settings.precision);
    const changes = (value: number | null) => pointChange(value, settings.precision);
    const metrics = table(['Metric', 'Earlier', 'Later', 'Change'], [
        ['Completion', fmt(result.a?.completion ?? null), fmt(result.b?.completion ?? null), changes(result.completion)],
        ...(settings.editor.coverage ? [['Coverage', fmt(result.a?.coverage ?? null), fmt(result.b?.coverage ?? null), changes(result.coverage)]] : []),
        ['Perfect-day rate', fmt(result.a?.perfectRate ?? null), fmt(result.b?.perfectRate ?? null), changes(result.perfect)],
        ['Goal attainment', fmt(result.a?.goalRate ?? null), fmt(result.b?.goalRate ?? null), changes(result.goals)],
    ], 'Comparison summary');
    const highlights = `<dl class="pgt-metrics"><div><dt>Most improved</dt><dd>${result.improved ? `${html(result.improved.name)} · ${changes(result.improved.change)}` : '—'}</dd></div>
        <div><dt>Largest decline</dt><dd>${result.declined ? `${html(result.declined.name)} · ${changes(result.declined.change)}` : '—'}</dd></div></dl>`;
    const rows = result.habits.map(habit => [html(habit.name), fmt(habit.before), fmt(habit.after), changes(habit.change), html(habit.notes.join(' · ') || '—')]);
    const missing = !result.a || !result.b ? blank('Choose months with an available reporting tracker. Resolve duplicate trackers in Overview.') : '';
    return subheading('Month-over-month comparison', controls + ranges + missing + metrics + highlights +
        (rows.length ? table(['Habit', 'Earlier', 'Later', 'Change', 'Context'], rows, 'Habit comparison') : ''));
}
