import {
    applicable, CellStatus, Day, daysInMonth, isStatus, Library, libraryMarker, Metadata, normalizeName, Records, Status, statuses,
    trackerMarker, validLibrary, validMetadata,
} from './model';
import { fmtNumber, fmtPercent, MonthScore, scoreMonth } from './score';

export interface Range { from: number; to: number }
export interface Edit extends Range { insert: string }
interface Line extends Range { text: string; after: number; outside: boolean }
interface Cell extends Range { text: string }
interface Row extends Range { after: number; cells: Cell[] }
export interface Table extends Range {
    heading: Range;
    header: Row;
    names: string[];
    days: Map<number, Row>;
    records: Records;
    totals?: Row;
    percentages?: Row;
}
export interface Tracker { meta: Metadata; table: Table; metadata: Range }
export class TrackerError extends Error {}

function linesOf(body: string): Line[] {
    let fence: { char: string; length: number } | undefined;
    let comment = false;
    const lines: Line[] = [];
    let from = 0;
    while (from < body.length) {
        const newline = body.indexOf('\n', from);
        const after = newline < 0 ? body.length : newline + 1;
        const to = newline < 0 ? body.length : newline > from && body[newline - 1] === '\r' ? newline - 1 : newline;
        const text = body.slice(from, to);
        const sign = comment ? null : /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
        const outside = !fence && !sign && !comment;
        if (comment && text.includes('-->')) comment = false;
        else if (outside && /^ {0,3}<!--/.test(text) && !text.includes('-->')) comment = true;
        if (sign && !fence) fence = { char: sign[1][0], length: sign[1].length };
        else if (sign && fence && sign[1][0] === fence.char && sign[1].length >= fence.length && !sign[2].trim()) fence = undefined;
        lines.push({ from, to, text, after, outside });
        from = after;
    }
    return lines;
}

const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/u;
const trackerHeading = /^[^\p{L}\p{N}]*daily\s+habit\s+tracker$/iu;
const markerPrefix = (marker: string) => `<!-- ${marker} `;
function readMetadata<T>(lines: Line[], marker: string, validate: (value: unknown) => value is T): { value: T; range: Range } | null {
    const prefix = markerPrefix(marker);
    const matched = lines.filter(line => line.outside && line.text.startsWith(`<!-- ${marker}`) && !line.text.startsWith(`<!-- ${marker}:`));
    if (!matched.length) return null;
    if (matched.length !== 1) throw new TrackerError(`Multiple ${marker} metadata blocks require review.`);
    const line = matched[0];
    if (!line.text.startsWith(prefix) || !line.text.endsWith(' -->') || line.text.length > 2_500_000) {
        throw new TrackerError(`The ${marker} metadata is malformed.`);
    }
    let value: unknown;
    try { value = JSON.parse(line.text.slice(prefix.length, -4)); } catch { throw new TrackerError(`The ${marker} metadata is invalid JSON.`); }
    if (!validate(value)) throw new TrackerError(`The ${marker} metadata uses invalid fields or an unsupported version.`);
    return { value, range: line };
}
export function metadataLine(marker: string, value: Metadata | Library): string {
    const json = JSON.stringify(value).replace(/[<>&-]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return `${markerPrefix(marker)}${json} -->`;
}
export const parseTrackerMetadata = (body: string) => readMetadata(linesOf(body), trackerMarker, validMetadata);
export const readTrackerMetadata = (body: string) => parseTrackerMetadata(body)?.value ?? null;
export const parseLibrary = (body: string) => readMetadata(linesOf(body), libraryMarker, validLibrary);

export const lineEnding = (body: string) => body.includes('\r\n') ? '\r\n' : '\n';
const escapedCharacter = /[\\|`*_\[\]~!{}]/g;
export const escapeCell = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(escapedCharacter, '\\$&');
const unescapeCell = (value: string) => value.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^`_{|}~])/g, '$1')
    .replace(/&(amp|lt|gt);/g, (_, key: string) => ({ amp: '&', lt: '<', gt: '>' })[key] ?? '');

function rowOf(line: Line): Row | null {
    if (!line.outside || !line.text.includes('|') || /^(?: {4}|\t)/.test(line.text)) return null;
    const separators: number[] = [];
    let escaped = false;
    for (let index = 0; index < line.text.length; index++) {
        const char = line.text[index];
        if (char === '|' && !escaped) separators.push(index);
        escaped = char === '\\' && !escaped;
    }
    if (!separators.length) return null;
    const first = separators[0];
    const last = separators.at(-1)!;
    if (line.text.slice(0, first).trim()) separators.unshift(-1);
    if (line.text.slice(last + 1).trim()) separators.push(line.text.length);
    const cells = separators.slice(1).map((end, index) => {
        const start = separators[index] + 1;
        return { from: line.from + start, to: line.from + end, text: line.text.slice(start, end) };
    });
    return { ...line, cells };
}

const symbols = new Map<string, Status>(Object.entries(statuses).map(([status, [symbol]]) => [symbol, status as Status]));
function parseCell(text: string): CellStatus | undefined {
    const value = text.trim().replace(/^<span(?:\s[^<>]*)?>\s*(.*?)\s*<\/span>$/iu, '$1').replace(/\uFE0F/g, '').trim();
    if (!value) return 'unrecorded';
    if (value === '—' || value === '–' || value === 'N/A') return 'off';
    return symbols.get(value);
}

function tableFrom(lines: Line[]): Table {
    const matching = lines.flatMap((line, index) => {
        const title = line.outside && heading.exec(line.text);
        return title && trackerHeading.test(title[2]) ? [index] : [];
    });
    if (matching.length !== 1) throw new TrackerError('The note must contain one Daily Habit Tracker heading.');
    const start = matching[0];
    const candidates: number[] = [];
    for (let index = start + 1; index < lines.length && !heading.test(lines[index].outside ? lines[index].text : ''); index++) {
        const row = rowOf(lines[index]);
        if (row?.cells[0]?.text.trim().toLowerCase() === 'day') candidates.push(index);
    }
    if (candidates.length !== 1) throw new TrackerError('The Daily Habit Tracker section must contain one table beginning with a Day column.');
    const index = candidates[0];
    const header = rowOf(lines[index])!;
    const names = header.cells.slice(1).map(cell => unescapeCell(cell.text.trim()));
    const alignment = lines[index + 1] && rowOf(lines[index + 1]);
    if (!names.length || names.length > 100 || names.some(name => !name || name.length > 120) || !alignment ||
        alignment.cells.length !== header.cells.length || !alignment.cells.every(cell => /^:?-{3,}:?$/.test(cell.text.trim()))) {
        throw new TrackerError('The tracker table header or alignment row is invalid.');
    }
    const table: Table = { from: header.from, to: alignment.to, heading: lines[start], header, names, days: new Map(), records: new Map() };
    let previous = 0;
    for (let rowIndex = index + 2; rowIndex < lines.length; rowIndex++) {
        const row = rowOf(lines[rowIndex]);
        if (!row) break;
        const label = row.cells[0]?.text.trim().replace(/^\*\*(.+)\*\*$/, '$1') ?? '';
        if (row.cells.length !== names.length + 1) throw new TrackerError(`The tracker row "${label}" has the wrong number of columns.`);
        if (/^total$/i.test(label) && !table.totals && !table.percentages) table.totals = row;
        else if (/^percent(?:age)?$/i.test(label) && !table.percentages) table.percentages = row;
        else if (/^\d{1,2}$/.test(label) && Number(label) > previous && Number(label) <= 31 && !table.totals && !table.percentages) {
            const values = row.cells.slice(1).map(cell => parseCell(cell.text));
            if (values.some(value => value === undefined)) throw new TrackerError(`Day ${label} contains an unrecognized status.`);
            previous = Number(label);
            table.days.set(previous, row);
            table.records.set(previous, values as CellStatus[]);
        } else throw new TrackerError(`Unexpected, duplicate, or out-of-order tracker row "${label}".`);
        table.to = row.to;
    }
    if (!table.days.size) throw new TrackerError('The tracker table contains no daily entries.');
    return table;
}

export const parseLegacyTable = (body: string) => tableFrom(linesOf(body));

export function legacyGoals(body: string): Map<string, number> {
    const lines = linesOf(body);
    const found = new Map<string, number>();
    const ambiguous = new Set<string>();
    let scorecard = false;
    let goalColumn = -1;
    for (const line of lines) {
        const title = line.outside && heading.exec(line.text);
        if (title) {
            scorecard = /^[^\p{L}\p{N}]*monthly\s+scorecard$/iu.test(title[2]);
            goalColumn = -1;
        }
        if (!scorecard) continue;
        const row = rowOf(line);
        if (!row) { goalColumn = -1; continue; }
        const first = row.cells[0]?.text.trim() ?? '';
        if (/^habit$/i.test(first)) {
            goalColumn = row.cells.findIndex(cell => /^goal$/i.test(cell.text.trim()));
            continue;
        }
        if (goalColumn < 1) continue;
        const rate = /^(\d{1,3}(?:\.\d+)?)\s*%$/.exec(row.cells[goalColumn]?.text.trim() ?? '');
        if (!rate || Number(rate[1]) > 100) continue;
        const key = normalizeName(unescapeCell(first.replace(/^\*\*(.+)\*\*$/, '$1')));
        if (!key) continue;
        if (found.has(key)) ambiguous.add(key);
        found.set(key, Number(rate[1]));
    }
    for (const key of ambiguous) found.delete(key);
    return found;
}

export function parseTracker(body: string): Tracker | null {
    if (!body.includes(markerPrefix(trackerMarker).trimEnd())) return null;
    const lines = linesOf(body);
    const data = readMetadata(lines, trackerMarker, validMetadata);
    if (!data) return null;
    const table = tableFrom(lines);
    const meta = data.value;
    if (table.names.length !== meta.habits.length || table.names.some((name, index) => name !== meta.habits[index].column)) {
        throw new TrackerError('Tracker columns differ from the saved habit snapshot. Restore the header or use the habit management command.');
    }
    for (const [day, values] of table.records) {
        if (day > daysInMonth(meta)) throw new TrackerError(`Day ${day} does not exist in this month.`);
        if (values.some((value, index) => value !== 'off' && value !== 'unrecorded' && !applicable(meta.habits[index], meta, day))) {
            throw new TrackerError(`Day ${day} contains a recorded value outside the habit schedule. Review the snapshot and table.`);
        }
    }
    return { meta, metadata: data.range, table };
}

export function applyEdits(body: string, edits: Edit[]): string {
    let result = '';
    let previous = 0;
    for (const edit of [...edits].sort((a, b) => a.from - b.from || a.to - b.to)) {
        if (edit.from < previous || edit.to < edit.from || edit.to > body.length) throw new TrackerError('Overlapping or invalid Markdown changes.');
        result += body.slice(previous, edit.from) + edit.insert;
        previous = edit.to;
    }
    return result + body.slice(previous);
}

export const mdRow = (values: (string | number)[]) => `| ${values.join(' | ')} |`;
export function mdTable(headers: string[], rows: (string | number)[][]): string {
    return [mdRow(headers), mdRow(headers.map(() => '---')), ...rows.map(mdRow)].join('\n');
}

function signature(content: string): string {
    let hash = 2166136261;
    for (let index = 0; index < content.length; index++) hash = Math.imul(hash ^ content.charCodeAt(index), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
}
export function managedBlock(kind: 'score' | 'standards' | 'library', content: string): string {
    return `<!-- pgt-${kind}:start ${signature(content)} -->\n${content}\n<!-- pgt-${kind}:end -->`;
}
export function managedRange(body: string, kind: 'score' | 'standards' | 'library'): Range | null {
    const lines = linesOf(body);
    const starts = lines.filter(line => line.outside && line.text.startsWith(`<!-- pgt-${kind}:start`));
    const ends = lines.filter(line => line.outside && line.text.startsWith(`<!-- pgt-${kind}:end`));
    if (!starts.length && !ends.length) return null;
    const start = starts[0], end = ends[0];
    if (starts.length !== 1 || ends.length !== 1 || start.to >= end.from) {
        throw new TrackerError(`The managed ${kind} boundaries are ambiguous. Review the note in Markdown mode.`);
    }
    const previous = body.slice(start.after, end.from).replace(/\r\n/g, '\n').replace(/\n$/, '');
    if (start.text !== `<!-- pgt-${kind}:start ${signature(previous)} -->` || end.text !== `<!-- pgt-${kind}:end -->`) {
        throw new TrackerError(`The managed ${kind} block contains manual changes. Move those changes outside the marked block or undo them first.`);
    }
    return { from: start.from, to: end.to };
}

export function managedEdit(body: string, kind: 'score' | 'standards' | 'library', content: string): Edit | null {
    const range = managedRange(body, kind);
    return range ? { ...range, insert: managedBlock(kind, content).replace(/\n/g, lineEnding(body)) } : null;
}

export function scoreMarkdown(score: MonthScore, remaining: number): string {
    return [
        mdTable(['Habit', 'Goal', 'Actual', 'Completion', 'Coverage', 'All scheduled', 'Done / Partial / Missed / Blank', 'Goal progress', 'Streak now / best'],
            score.habits.map(habit => [escapeCell(habit.name), fmtPercent(habit.goal), habit.recorded ? `${fmtNumber(habit.points, 3)}/${habit.recorded}` : '—',
                fmtPercent(habit.completion), fmtPercent(habit.coverage), fmtPercent(habit.allDays),
                `${habit.completed} / ${habit.partial} / ${habit.missed} / ${habit.unrecorded}`,
                fmtPercent(habit.goalProgress), `${habit.streak.current} / ${habit.streak.best}`])),
        '', `**Overall Completion:** ${fmtPercent(score.completion)}`,
        `**Recording Coverage:** ${fmtPercent(score.coverage)}`,
        `**Performance Across Scheduled Days:** ${fmtPercent(score.allDays)}`,
        `**Recorded Days:** ${score.recordedDays} / ${score.activeDays}`,
        `**Perfect Days:** ${score.perfect}`, `**Longest Perfect Day Streak:** ${score.perfectStreak.best}`,
        `**Current Perfect Day Streak:** ${score.perfectStreak.current}`, `**Remaining Calendar Days:** ${remaining}`,
        `**Habits Meeting Their Goal:** ${score.eligibleGoals ? `${score.goalsMet} / ${score.eligibleGoals}` : '—'}`,
    ].join('\n');
}

function cellEdit(cell: Cell, value: string): Edit {
    const trimmed = cell.text.trim();
    const from = trimmed ? cell.from + cell.text.indexOf(trimmed) : cell.to;
    const to = trimmed ? from + trimmed.length : cell.to;
    return { from, to, insert: trimmed ? value : ` ${value} ` };
}

export function summaryEdits(body: string, tracker: Tracker, today: Day, rows = tracker.table.records): Edit[] {
    const { meta, table } = tracker;
    const score = scoreMonth(meta, rows, today);
    const changes: Edit[] = [];
    const valuesFor = (row: Row, values: string[]) => {
        for (const [index, value] of values.entries()) changes.push(cellEdit(row.cells[index + 1], value));
    };
    if (table.totals) valuesFor(table.totals, score.habits.map(habit => habit.recorded ? fmtNumber(habit.points, 3) : '—'));
    if (table.percentages) valuesFor(table.percentages, score.habits.map(habit => fmtPercent(habit.completion)));
    const managed = managedEdit(body, 'score', scoreMarkdown(score, daysInMonth(meta) - score.end));
    if (managed) changes.push(managed);
    return changes.filter(edit => body.slice(edit.from, edit.to) !== edit.insert);
}

export function changeStatus(body: string, request: { trackerId: string; day: number; habitId: string; status: Status; expected: CellStatus }, today: Day): Edit[] {
    const tracker = parseTracker(body);
    if (!tracker || tracker.meta.id !== request.trackerId || !Number.isInteger(request.day) || !isStatus(request.status)) {
        throw new TrackerError('The tracker changed before this status could be updated.');
    }
    const { meta, table } = tracker;
    const column = meta.habits.findIndex(habit => habit.id === request.habitId);
    const row = table.days.get(request.day);
    const existing = table.records.get(request.day);
    if (column < 0 || !row || !existing || !applicable(meta.habits[column], meta, request.day) || existing[column] === 'off') {
        throw new TrackerError('This cell is unavailable for tracking.');
    }
    if (existing[column] !== request.expected) throw new TrackerError('This cell changed. Review the latest value and try again.');
    if (existing[column] === request.status) return [];
    const records = new Map(table.records);
    const updated = [...existing];
    updated[column] = request.status;
    records.set(request.day, updated);
    return [cellEdit(row.cells[column + 1], statuses[request.status][0]), ...summaryEdits(body, tracker, today, records)]
        .sort((first, second) => first.from - second.from);
}
