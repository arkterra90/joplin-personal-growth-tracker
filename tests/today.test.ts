import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, parseTracker } from '../src/core/markdown';
import { resolveLiveEdits } from '../src/core/protocol';
import { BlockToken, preserveTrackerSource, trackerSourceRanges } from '../src/core/richText';
import { defaultTemplate, monthlyBody } from '../src/core/template';
import { readTodayChange } from '../src/core/today';
import { cycle, december } from './fixtures';

const noteId = 'a'.repeat(32);
const tracker = cycle(2026, 12);
const body = monthlyBody(tracker, 'December', defaultTemplate, december);
const trailingReflection = '\nA reflection with <helpful> & important details.\n';
const change = { noteId, trackerId: tracker.id, date: '2026-12-03', habitId: 'exercise', expected: 'unrecorded', status: 'partial' };

test('Today panel edits use the live Markdown body and preserve unrelated draft text', () => {
    const live = body + trailingReflection;
    const request = { kind: 'today', noteId, expected: live, change };
    const edits = resolveLiveEdits(live, noteId, request, december);
    assert.equal(parseTracker(applyEdits(live, edits))?.table.records.get(3)?.[0], 'partial');
    assert.match(applyEdits(live, edits), /\*\*Overall Completion:\*\* 25%/);
    assert.ok(applyEdits(live, edits).endsWith(trailingReflection));
    assert.throws(() => resolveLiveEdits(live, noteId, { ...request, expected: body }, december), /text changed/);
    assert.throws(() => resolveLiveEdits(live, 'b'.repeat(32), request, december), /note or its text changed/);
    assert.throws(() => resolveLiveEdits(live, noteId, { ...request, change: { ...change, noteId: 'b'.repeat(32) } }, december), /selected note changed/);
});

test('Today panel rejects yesterday’s message, a different tracker, and a stale cell status', () => {
    const request = { noteId, expected: body, kind: 'today', change };
    assert.throws(() => readTodayChange(change, { ...december, day: 4 }), /date changed/);
    assert.throws(() => readTodayChange({ ...change, status: 'off' }, december), /invalid/);
    assert.throws(() => resolveLiveEdits(body, noteId, { ...request, change: { ...change, trackerId: 'different' } }, december), /tracker changed/);
    assert.throws(() => resolveLiveEdits(body, noteId, { ...request, change: { ...change, expected: 'completed' } }, december), /cell changed/);
    const lastMonth = monthlyBody(cycle(2026, 11), 'November', defaultTemplate, december);
    assert.throws(() => resolveLiveEdits(lastMonth, noteId, { ...request, expected: lastMonth }, december), /this month/);
});

test('Rich Text preservation wraps only the tracker metadata and generated sections', () => {
    const rich = body + trailingReflection;
    const parts = trackerSourceRanges(rich).map(range => rich.slice(range.from, range.to));
    assert.equal(parts.length, 4);
    assert.ok(parts[0].startsWith('<!-- pgt-tracker '));
    assert.ok(parts[1].startsWith('<!-- pgt-score:start '));
    assert.ok(parts[2].startsWith('<!-- pgt-standards:start '));
    assert.ok(parts[3].startsWith('| Day | Exercise |'));
    assert.ok(parts.every(part => !part.includes('reflection with')));
    assert.deepEqual(trackerSourceRanges('\x60\x60\x60md\n' + body + '\n\x60\x60\x60\n'), []);
    const manuallyEdited = rich.replace('**Perfect Days:** 0', '**Perfect Days:** personal note');
    assert.equal(trackerSourceRanges(manuallyEdited).length, 3);
});

test('Rich Text preservation escapes source markup and skips a token spanning a later block', () => {
    const rich = body + trailingReflection;
    const makeBlock = (content: string): BlockToken => ({ type: 'html_block', map: null, level: 0, nesting: 0, content });
    const tokens = rich.split('\n').map((content, line) => ({ ...makeBlock(content), map: [line, line + 1] as [number, number] }));
    const [metadata] = trackerSourceRanges(rich);
    const scoreLine = rich.split('\n').findIndex(line => line.startsWith('<!-- pgt-score:start'));
    const scoreEnd = rich.split('\n').findIndex(line => line.startsWith('<!-- pgt-score:end'));
    tokens[scoreLine].map = [scoreLine, scoreEnd + 3];
    preserveTrackerSource(rich, tokens, makeBlock, value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const wrappers = tokens.filter(token => token.content.startsWith('<div class="joplin-editable'));
    assert.equal(wrappers.length, 3);
    assert.ok(wrappers[0].content.includes(rich.slice(metadata.from, metadata.to).replace(/</g, '&lt;').replace(/>/g, '&gt;')));
    assert.ok(wrappers.every(token => !token.content.includes('pgt-score:start')));
    const launchers = wrappers.filter(token => token.content.includes('data-pgt-tracker='));
    assert.equal(launchers.length, 1);
    assert.ok(launchers[0].content.includes(`data-pgt-tracker="${tracker.id}"`));
    assert.ok(launchers[0].content.includes('| Day | Exercise |'));
});
