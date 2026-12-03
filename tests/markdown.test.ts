import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, changeStatus, escapeCell, legacyGoals, managedEdit, metadataLine, parseLegacyTable, parseLibrary, parseTracker, summaryEdits } from '../src/core/markdown';
import { defaultLibrary, newHabit, trackerMarker } from '../src/core/model';
import { defaultTemplate, libraryBody, migrateLegacy, monthlyBody, updateSnapshot } from '../src/core/template';
import { resolveLiveEdits } from '../src/core/protocol';
import { cycle, december, exercise, legacy } from './fixtures';

const monthBody = () => monthlyBody(cycle(2026, 12), 'December 2026', defaultTemplate, december);
const note = 'a'.repeat(32);
const otherNote = 'b'.repeat(32);
const request = { trackerId: 'tracker-2026-12', habitId: 'exercise', day: 3, expected: 'unrecorded', status: 'completed' } as const;

test('generates an ordinary Markdown month with all reflection sections', () => {
    const body = monthBody();
    const tracker = parseTracker(body)!;
    assert.equal(tracker.table.days.size, 31);
    assert.match(body, /Days 29–31/);
    assert.match(body, /One Sentence a Day/);
    assert.match(body, /End-of-Month Review/);
    assert.match(body, /\*\*Overall Completion:\*\* —/);
    assert.deepEqual(summaryEdits(body, tracker, december), []);
    assert.equal(managedEdit(body, 'standards', 'example')?.insert.includes('example'), true);
});

test('parses compatible legacy alignment, CRLF, spans, empty cells, and escaped names', () => {
    const table = parseLegacyTable(legacy.replace(/\n/g, '\r\n'));
    assert.deepEqual(table.names, ['Quiet | Time', 'Sleep']);
    assert.deepEqual([...table.records], [[1, ['completed', 'unrecorded']], [3, ['missed', 'partial']]]);
    assert.equal(table.totals?.cells[1].text.trim(), '1');
});
test('ignores fenced tracker examples and unrelated tables', () => {
    const ignored = ['```md', legacy, '```', ''].join('\n');
    assert.equal(parseLegacyTable(ignored + legacy).days.size, 2);
    assert.throws(() => parseLegacyTable(ignored), /Daily Habit Tracker heading/);
    assert.equal(parseTracker(['```', monthBody(), '```'].join('\n')), null);
    assert.equal(parseLegacyTable(['<!-- comment', legacy, '-->', legacy].join('\n')).days.size, 2);
});
test('rejects unknown status, duplicate rows, wrong column counts, invented days, and ambiguous targets', () => {
    assert.throws(() => parseLegacyTable(legacy.replace('🟥', 'unknown')), /unrecognized status/);
    assert.throws(() => parseLegacyTable(legacy.replace('| 03 |', '| 01 |')), /duplicate/);
    assert.throws(() => parseLegacyTable(legacy.replace('| 🟥 | 🟨 |', '| 🟥 |')), /wrong number/);
    assert.throws(() => parseLegacyTable(legacy + legacy), /one Daily Habit Tracker heading/);
    assert.throws(() => parseTracker(monthBody().replace('| 31 |', '| 32 |')), /Unexpected/);
    const february = monthlyBody(cycle(2026, 2), 'February', defaultTemplate, december);
    assert.throws(() => parseTracker(february.replace('| 28 | ⬜', '| 29 | ⬜')), /does not exist/);
});
test('extracts legacy historical goals and leaves ambiguous duplicates for review', () => {
    assert.deepEqual([...legacyGoals(legacy)], [['sleep', 90]]);
    const duplicates = legacy.replace('| Sleep | 90% |', '| Sleep | 90% |\n| Sleep | 75% |');
    assert.deepEqual([...legacyGoals(duplicates)], []);
});

test('detects reordered Markdown columns before writing to a stable habit', () => {
    const body = monthlyBody(cycle(2026, 12, [exercise, newHabit('read', 'Books')]), 'Tracker', defaultTemplate, december);
    const reordered = body.replace('| Day | Exercise | Books |', '| Day | Books | Exercise |');
    assert.throws(() => parseTracker(reordered), /columns differ/);
});
test('escapes Markdown and comment delimiters while preserving custom habit names', () => {
    const name = 'Read | \\ *new* `books` <x> &amp; -->';
    const meta = cycle(2026, 12, [{ ...exercise, name }]);
    const body = monthlyBody(meta, 'Custom [title]', defaultTemplate, december);
    assert.ok(body.includes(escapeCell(name)));
    assert.equal(body.split('\n')[0].match(/-->/g)?.length, 1);
    assert.equal(parseTracker(body)?.meta.habits[0].name, name);
    assert.equal(parseTracker(body)?.table.names[0], name);
});
test('rejects malformed and duplicated metadata', () => {
    const body = monthBody();
    assert.throws(() => parseTracker(body.replace('"v":1', '"v":2')), /unsupported version/);
    assert.throws(() => parseTracker(body.replace('"v":1', '"v":')), /invalid JSON/);
    assert.throws(() => parseTracker(metadataLine(trackerMarker, cycle(2026, 12)) + '\n' + body), /Multiple/);
});
test('supports all statuses with precise patches and immediate calculation', () => {
    const other = '\n## My reflections\n\nKeep this line and spacing.  \n';
    let body = monthBody() + other;
    for (const [expected, status] of [
        ['unrecorded', 'completed'], ['completed', 'missed'], ['missed', 'partial'], ['partial', 'unrecorded'],
    ] as const) {
        const edits = changeStatus(body, { ...request, expected, status }, december);
        assert.ok(edits.length >= 1 && edits.length <= 4);
        body = applyEdits(body, edits);
        assert.equal(parseTracker(body)?.table.records.get(3)?.[0], status);
        assert.ok(body.endsWith(other));
        assert.deepEqual(summaryEdits(body, parseTracker(body)!, december), []);
        if (status === 'partial') assert.match(body, /\*\*Overall Completion:\*\* 25%/);
    }
});
test('rapid repeated status changes reject a stale selection and recover from the latest Markdown after restart', () => {
    const updated = applyEdits(monthBody(), changeStatus(monthBody(), request, december));
    assert.throws(() => changeStatus(updated, { ...request, status: 'partial' }, december), /cell changed/);
    const next = applyEdits(updated, changeStatus(updated, { ...request, status: 'partial', expected: 'completed' }, december));
    assert.equal(parseTracker(next)?.table.records.get(3)?.[0], 'partial');
    const reopened = next.slice(0);
    assert.deepEqual(summaryEdits(reopened, parseTracker(reopened)!, december), []);
});
test('refuses note switches, invalid status, unavailable days, and stale concurrent body edits', () => {
    assert.throws(() => changeStatus(monthBody(), { ...request, trackerId: 'elsewhere' }, december), /tracker changed/);
    assert.throws(() => changeStatus(monthBody(), { ...request, day: 50 }, december), /cell is unavailable/);
    assert.throws(() => changeStatus(monthBody(), { ...request, status: 'off' } as never, december), /tracker changed/);
    assert.throws(() => resolveLiveEdits(legacy, otherNote, { noteId: note, expected: legacy }, december), /note or its text changed/);
    assert.throws(() => resolveLiveEdits(legacy + 'Unsaved thoughts.', note, { noteId: note, expected: legacy }, december), /text changed/);
});
test('preserves unsaved unrelated edits and refuses manually edited managed content', () => {
    const body = monthBody().replace('**Theme of the Month:**', '**Theme of the Month:** Unsaved reflection.');
    const updated = applyEdits(body, changeStatus(body, request, december));
    assert.match(updated, /Unsaved reflection/);
    const manuallyEdited = body.replace('**Perfect Days:** 0', '**Perfect Days:** journal text');
    assert.throws(() => changeStatus(manuallyEdited, request, december), /manual changes/);
    assert.throws(() => changeStatus(body.replace('<!-- pgt-score:end -->', ''), request, december), /boundaries are ambiguous/);
});
test('rebuilds a stale derived scorecard after an interrupted manual tracker edit', () => {
    const body = monthBody().replace('| 03 | ⬜ |', '| 03 | 🟨 |');
    const updated = applyEdits(body, summaryEdits(body, parseTracker(body)!, december));
    assert.match(updated, /\*\*Overall Completion:\*\* 25%/);
    assert.match(updated, /\| Total \| 0.25 \|/);
});
test('converts existing notes idempotently and keeps original spans and journal bytes', () => {
    const body = legacy.replace(/\n/g, '\r\n');
    const meta = cycle(2024, 2, [newHabit('quiet', 'Quiet | Time'), defaultLibrary().habits[2]]);
    const migrated = migrateLegacy(body, meta, december);
    assert.equal(parseTracker(migrated)?.table.days.size, 29);
    assert.ok(migrated.includes('<span class="green">🟩</span>'));
    assert.ok(migrated.endsWith(body.slice(body.indexOf('## ✍️'))));
    assert.ok(!/(?<!\r)\n/.test(migrated));
    assert.equal(migrateLegacy(migrated, meta, december), migrated);
});
test('migration fills a missing final day and both totals rows without disturbing external text', () => {
    const body = '## Daily Habit Tracker\n\n| Day | Exercise |\n| --- | --- |\n| 02 | 🟩 |\n\nUnrelated.\n';
    const converted = migrateLegacy(body, cycle(2026, 12), december);
    assert.match(converted, /\| 31 \| ⬜ \|\n\| Total/);
    assert.match(converted, /\| Percent \| — \|\n\nUnrelated/);
});
test('validates custom templates and protects their manually authored content', () => {
    const customized = defaultTemplate.replace('## 💡 Other Thoughts & Reflections', '## Journal Prompts');
    assert.match(monthlyBody(cycle(2026, 12), 'Custom', customized, december), /Journal Prompts/);
    assert.throws(() => monthlyBody(cycle(2026, 12), 'Custom', customized.replace('{{scorecard}}', ''), december), /placeholder/);
    assert.throws(() => monthlyBody(cycle(2026, 12), 'Custom', customized.replace('{{scorecard}}', '```md\n{{scorecard}}\n```'), december), /outside fenced code/);
});
test('synchronized library updates use current editor body and preserve notes', () => {
    const library = defaultLibrary();
    const body = libraryBody(library) + '\n## My personal notes\n';
    const value = { ...library, habits: [{ ...exercise, name: 'New Exercise' }] };
    const changes = resolveLiveEdits(body, note, { noteId: note, expected: body, kind: 'library', library: value }, december);
    const updated = applyEdits(body, changes);
    assert.deepEqual(parseLibrary(updated)?.value, value);
    assert.match(updated, /## My personal notes/);
});
test('editing the library preserves snapshots until explicit apply and keeps tracked cells by ID', () => {
    const original = applyEdits(monthBody(), changeStatus(monthBody(), request, december));
    const changedHabit = { ...exercise, name: 'Daily Movement', standard: '45 minutes', goal: 85 };
    const library = [newHabit('hydrate', 'Hydrate'), changedHabit];
    assert.equal(parseTracker(original)?.meta.habits[0].name, 'Exercise');
    const updated = parseTracker(updateSnapshot(original, library, december))!;
    assert.deepEqual(updated.meta.habits.map(habit => [habit.id, habit.goal]), [['hydrate', 90], ['exercise', 85]]);
    assert.deepEqual(updated.table.records.get(3), ['off', 'completed']);
    assert.deepEqual(updated.table.records.get(4), ['unrecorded', 'unrecorded']);
    const archived = parseTracker(updateSnapshot(original, [{ ...exercise, state: 'archived' }], december))!;
    assert.equal(archived.table.records.get(3)?.[0], 'completed');
    assert.equal(archived.table.records.get(4)?.[0], 'off');
    const paused = updateSnapshot(original, [{ ...exercise, state: 'paused' }], december);
    const resumed = parseTracker(updateSnapshot(paused, [exercise], { ...december, day: 6 }))!;
    assert.equal(resumed.table.records.get(5)?.[0], 'off');
    assert.equal(resumed.table.records.get(7)?.[0], 'unrecorded');
    assert.throws(() => updateSnapshot(original, [{ ...exercise, days: [0] }], december), /excludes an existing/);
});
