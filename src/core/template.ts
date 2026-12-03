import {
    applicable, CellStatus, Day, daysInMonth, Habit, Library, libraryMarker, Metadata, Records, Snapshot, snapshot,
    statuses, trackerMarker, validLibrary, validMetadata, weekdays,
} from './model';
import {
    applyEdits, Edit, escapeCell, lineEnding, managedBlock, managedEdit, mdRow, mdTable, metadataLine, parseLegacyTable,
    parseTracker, scoreMarkdown, TrackerError,
} from './markdown';
import { fmtNumber, fmtPercent, scoreMonth } from './score';

export const defaultTemplate = `# {{title}}

> Success is the product of small disciplines practiced consistently.

## 🎯 Monthly Direction

**Theme of the Month:**

**Who am I intentionally becoming this month?**

**What would make this month a success?**

**What is my greatest obstacle to consistency?**

---

## 📊 Monthly Scorecard

{{scorecard}}

---

## 📖 Habit Standards

{{standards}}

---

## 📅 Daily Habit Tracker

🟩 Completed | 🟥 Missed | 🟨 Partial | ⬜ Unrecorded | — Not scheduled

{{dailyTracker}}

---

## ✍️ One Sentence a Day

*If I could remember only one thing about today, what would it be?*

{{dailyReflections}}

---

## 🔄 Weekly Checkpoints

{{weeklyCheckpoints}}

---

## 💡 Other Thoughts & Reflections

*Ideas, convictions, discoveries, observations and lessons worth remembering.*

---

## 🏁 End-of-Month Review

### Celebrate

**What were my three greatest wins?**

### Evaluate

**Which habit was my strongest?**

**Which habit was my weakest?**

**What patterns did I discover?**

**Where did I grow as a person?**

### Adjust

**What do I need to START doing?**

**What do I need to STOP doing?**

**What do I need to CONTINUE doing?**

### Remember

**What was the most significant moment of this month?**

**What am I most grateful for?**

**What is my primary focus for next month?**

### Overall Monthly Assessment

**Personal Growth Score:** ___ / 10

**Discipline Score:** ___ / 10

**Month in One Sentence:**
`;

const dayLabel = (day: number) => String(day).padStart(2, '0');
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const symbolFor = (status: CellStatus) => status === 'off' ? '—' : statuses[status][0];
const allDayNumbers = (meta: Metadata) => Array.from({ length: daysInMonth(meta) }, (_, day) => day + 1);

export function standardsMarkdown(habits: Habit[]): string {
    return mdTable(['Habit', 'Description', 'Completion standard', 'Partial standard', 'Partial credit', 'Goal', 'Schedule'],
        habits.map(habit => [escapeCell(habit.name), escapeCell(habit.description) || '—', escapeCell(habit.standard) || '—',
            escapeCell(habit.partialStandard) || '—', fmtNumber(habit.partial, 3), fmtPercent(habit.goal),
            habit.days.length === 7 ? 'Every day' : dayNames.filter((_, day) => habit.days.includes(day)).join(', ')]));
}
function rowValues(meta: Metadata, records: Records, day: number): CellStatus[] {
    return meta.habits.map((habit, column) => records.get(day)?.[column] ?? (applicable(habit, meta, day) ? 'unrecorded' : 'off'));
}
function dailyMarkdown(meta: Metadata, records: Records, today: Day): string {
    const stats = scoreMonth(meta, records, today);
    return mdTable(['Day', ...meta.habits.map(habit => escapeCell(habit.column))], [
        ...allDayNumbers(meta).map(day => [dayLabel(day), ...rowValues(meta, records, day).map(symbolFor)]),
        ['Total', ...stats.habits.map(habit => habit.recorded ? fmtNumber(habit.points, 3) : '—')],
        ['Percent', ...stats.habits.map(habit => fmtPercent(habit.completion))],
    ]);
}
function checkpoints(meta: Metadata): string {
    return allDayNumbers(meta).filter(day => (day - 1) % 7 === 0).map(start => [
        `### Days ${dayLabel(start)}–${dayLabel(Math.min(start + 6, daysInMonth(meta)))}`, '', '**Biggest win:**',
        '', '**What disrupted my habits?**', '', '**One adjustment for next week:**',
    ].join('\n')).join('\n\n');
}
export function monthlyBody(meta: Metadata, title: string, template: string, today: Day, records: Records = new Map()): string {
    if (!validMetadata(meta)) throw new TrackerError('The month or habit snapshot is invalid.');
    const score = scoreMonth(meta, records, today);
    const replacements: Record<string, string> = {
        title: escapeCell(title), scorecard: managedBlock('score', scoreMarkdown(score, daysInMonth(meta) - score.end)),
        standards: managedBlock('standards', standardsMarkdown(meta.habits)), dailyTracker: dailyMarkdown(meta, records, today),
        dailyReflections: mdTable(['Day', 'One Sentence'], allDayNumbers(meta).map(day => [dayLabel(day), ''])),
        weeklyCheckpoints: checkpoints(meta),
    };
    if (template.length > 40_000 || /<!--\s*pgt-/i.test(template) ||
        ['title', 'scorecard', 'standards', 'dailyTracker'].some(key => template.split(`{{${key}}}`).length !== 2) ||
        ['scorecard', 'standards', 'dailyTracker'].some(key => !template.replace(/\r\n/g, '\n').split('\n').includes(`{{${key}}}`))) {
        throw new TrackerError('Keep one title, scorecard, standards, and dailyTracker placeholder. Put each managed section placeholder on its own line.');
    }
    const content = template.replace(/\r\n/g, '\n').replace(/\{\{([a-zA-Z]+)\}\}/g, (token, key: string) =>
        Object.hasOwn(replacements, key) ? replacements[key] : token);
    const body = `${metadataLine(trackerMarker, meta)}\n\n${content}`;
    const tracker = parseTracker(body);
    if (!tracker || !managedEdit(body, 'score', '') || !managedEdit(body, 'standards', '')) {
        throw new TrackerError('The template must place its managed sections outside fenced code and keep the tracker table under the Daily Habit Tracker heading.');
    }
    return body;
}

export function libraryBody(library: Library): string {
    if (!validLibrary(library)) throw new TrackerError('Use unique habit names and a valid template.');
    return [
        '# Personal Growth Tracker Settings', '',
        'Manage these synchronized habits and the monthly template through Joplin’s Personal Growth Tracker menu.', '',
        metadataLine(libraryMarker, library), '', managedBlock('library', librarySummary(library)), '',
    ].join('\n');
}
export function librarySummary(library: Library): string {
    const schedule = (days: number[]) => days.length === weekdays.length ? 'Every day' : days.map(day => dayNames[day]).join(', ');
    const table = mdTable(['Habit', 'Status', 'Goal', 'Schedule', 'Standard'], library.habits.map(habit =>
        [escapeCell(habit.name), habit.state, fmtPercent(habit.goal), schedule(habit.days), escapeCell(habit.standard) || '—']));
    return `${table}\n\n**Monthly template:** ${library.template === null ? 'Default' : 'Custom'}`;
}

export function migrationEdits(body: string, meta: Metadata, today: Day): Edit[] {
    if (parseTracker(body)) return [];
    if (!validMetadata(meta)) throw new TrackerError('Choose a valid month and distinct habits.');
    const table = parseLegacyTable(body);
    if (table.names.length !== meta.habits.length || table.names.some((name, index) => name !== meta.habits[index].column)) {
        throw new TrackerError('The conversion preview no longer matches the daily table.');
    }
    const nl = lineEnding(body);
    const missing = new Map<number, string[]>();
    const days = [...table.days.entries()];
    const append = table.totals?.from ?? table.percentages?.from;
    for (const day of allDayNumbers(meta)) {
        if (table.days.has(day)) continue;
        const next = days.find(([existing]) => existing > day)?.[1].from ?? append ?? table.to;
        const rows = missing.get(next) ?? [];
        rows.push(mdRow([dayLabel(day), ...rowValues(meta, table.records, day).map(symbolFor)]));
        missing.set(next, rows);
    }
    if (!table.totals) {
        const at = table.percentages?.from ?? table.to;
        const rows = missing.get(at) ?? [];
        rows.push(mdRow(['Total', ...meta.habits.map(() => '—')]));
        missing.set(at, rows);
    }
    if (!table.percentages) {
        const rows = missing.get(table.to) ?? [];
        rows.push(mdRow(['Percent', ...meta.habits.map(() => '—')]));
        missing.set(table.to, rows);
    }
    const values = scoreMonth(meta, table.records, today);
    const score = managedBlock('score', scoreMarkdown(values, daysInMonth(meta) - values.end)).replace(/\n/g, nl);
    const edits = [
        { from: 0, to: 0, insert: `${metadataLine(trackerMarker, meta)}${nl}${nl}` },
        { from: table.heading.from, to: table.heading.from, insert: `## 📊 Growth Tracker Scorecard${nl}${nl}${score}${nl}${nl}` },
        ...[...missing].map(([at, rows]) => ({ from: at, to: at, insert: at === table.to ? nl + rows.join(nl) : rows.join(nl) + nl })),
    ];
    const migrated = applyEdits(body, edits);
    const parsed = parseTracker(migrated);
    if (!parsed) throw new TrackerError('The converted note could not be read.');
    return edits;
}

export const migrateLegacy = (body: string, meta: Metadata, today: Day) => applyEdits(body, migrationEdits(body, meta, today));

export function snapshotEdits(body: string, current: Habit[], today: Day): Edit[] {
    const tracker = parseTracker(body);
    if (!tracker) throw new TrackerError('Open a monthly tracker in the Markdown editor first.');
    const { meta, table } = tracker;
    const score = scoreMonth(meta, table.records, today);
    const firstNewDay = Math.min(daysInMonth(meta), Math.max(1, score.end + 1));
    const catalog = new Map(current.map(habit => [habit.id, habit]));
    const active = current.filter(habit => habit.state === 'active');
    const existing = new Map(meta.habits.map((habit, index) => [habit.id, { habit, index }]));
    const saved: Snapshot[] = active.filter(habit => existing.has(habit.id) || score.end < daysInMonth(meta)).map(habit => {
        const previous = existing.get(habit.id)?.habit;
        return previous ? { ...snapshot(habit), from: previous.from, until: previous.until } : { ...snapshot(habit), from: firstNewDay };
    });
    for (const previous of meta.habits) {
        if (!saved.some(habit => habit.id === previous.id)) saved.push({ ...previous, state: catalog.get(previous.id)?.state ?? previous.state });
    }
    const updated = { ...meta, habits: saved };
    if (!validMetadata(updated)) throw new TrackerError('This snapshot would exceed 100 habits.');
    const records: Records = new Map();
    for (const day of allDayNumbers(meta)) {
        const row = table.records.get(day);
        records.set(day, saved.map(habit => {
            const previous = existing.get(habit.id);
            if (!previous) return applicable(habit, updated, day) ? 'unrecorded' : 'off';
            const status = row?.[previous.index] ?? 'unrecorded';
            if (day > score.end && habit.state !== 'active' && (status === 'off' || status === 'unrecorded')) return 'off';
            if (!applicable(habit, updated, day)) {
                if (status !== 'off' && status !== 'unrecorded') throw new TrackerError(`The new schedule excludes an existing ${habit.name} record on day ${day}.`);
                return 'off';
            }
            const resumed = day > score.end && previous.habit.state !== 'active' && habit.state === 'active';
            return status === 'off' && (resumed || !applicable(previous.habit, meta, day)) ? 'unrecorded' : status;
        }));
    }
    const summary = scoreMonth(updated, records, today);
    const nl = lineEnding(body);
    const standards = managedEdit(body, 'standards', standardsMarkdown(saved));
    const scoreEdit = managedEdit(body, 'score', scoreMarkdown(summary, daysInMonth(updated) - summary.end));
    const edits = [
        { ...tracker.metadata, insert: metadataLine(trackerMarker, updated) },
        { from: table.from, to: table.to, insert: dailyMarkdown(updated, records, today).replace(/\n/g, nl) },
        ...(scoreEdit ? [scoreEdit] : []), ...(standards ? [standards] : []),
    ];
    return edits.filter(edit => body.slice(edit.from, edit.to) !== edit.insert);
}

export const updateSnapshot = (body: string, current: Habit[], today: Day) => applyEdits(body, snapshotEdits(body, current, today));
