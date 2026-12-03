import assert from 'node:assert/strict';
import test from 'node:test';
import { annualScore, compareMonths, monthChoices, previousMonth, TrackerRecord, trend } from '../src/core/annual';
import { daysInMonth, elapsedDays, localToday, newHabit, Records, weekday } from '../src/core/model';
import { scoreMonth } from '../src/core/score';
import { cycle, december, exercise } from './fixtures';

const tracker = (year: number, month: number, records: Records, habits = [exercise]): TrackerRecord => ({
    noteId: `${year}-${month}`, title: 'Any note title', meta: cycle(year, month, habits), records,
});
const repeated = (days: number, value: 'completed' | 'missed'): Records =>
    new Map(Array.from({ length: days }, (_, index) => [index + 1, [value]]));
const close = (actual: number | null, expected: number) => assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);

test('local calendar dates handle short months, leap rules, small years, and year rollover', () => {
    assert.equal(daysInMonth({ year: 2023, month: 2 }), 28);
    assert.equal(daysInMonth({ year: 2024, month: 2 }), 29);
    assert.equal(daysInMonth({ year: 1900, month: 2 }), 28);
    assert.equal(daysInMonth({ year: 2000, month: 2 }), 29);
    assert.equal(daysInMonth({ year: 2026, month: 11 }), 30);
    assert.equal(daysInMonth({ year: 2026, month: 12 }), 31);
    assert.equal(weekday({ year: 1, month: 1 }, 1), 1);
    assert.deepEqual(previousMonth({ year: 2026, month: 1 }), { year: 2025, month: 12 });
    const local = new Date(2026, 11, 31, 23, 59);
    assert.deepEqual(localToday(local), { year: 2026, month: 12, day: 31 });
    assert.equal(elapsedDays({ year: 2027, month: 1 }, december), 0);
});
test('completed, missed, and partial entries produce weighted rates and goal progress', () => {
    const records: Records = new Map([[1, ['completed']], [2, ['missed']], [3, ['partial']]]);
    const score = scoreMonth(cycle(2026, 12), records, december);
    assert.deepEqual(score.totals, { applicable: 3, recorded: 3, completed: 1, partial: 1, missed: 1, unrecorded: 0, points: 1.25 });
    close(score.completion, 125 / 3);
    close(score.habits[0].goalProgress, (125 / 3) / 0.8);
    assert.equal(score.perfect, 1);
    assert.equal(score.goalsMet, 0);
});
test('unrecorded and not-scheduled entries have distinct denominators', () => {
    const scheduled = { ...exercise, days: [2, 3] };
    const records: Records = new Map([[1, ['completed']], [3, ['off']]]);
    const score = scoreMonth(cycle(2026, 12, [scheduled]), records, december);
    assert.equal(score.completion, 100);
    assert.equal(score.allDays, 50);
    assert.equal(score.coverage, 50);
    assert.equal(score.totals.unrecorded, 1);
    assert.equal(score.perfectStreak.current, 0);
    assert.equal(scoreMonth(cycle(2026, 12), new Map(), december).completion, null);
});
test('perfect days require full completion for every relevant habit and skip unscheduled dates', () => {
    const positions = cycle(2026, 12, [{ ...exercise, days: [2, 4, 5] }, { ...newHabit('read', 'Read'), days: [2, 4, 5] }]);
    const records: Records = new Map([[1, ['completed', 'completed']], [3, ['completed', 'completed']], [4, ['partial', 'completed']]]);
    const score = scoreMonth(positions, records, december);
    assert.equal(score.perfect, 2);
    assert.deepEqual(score.perfectStreak, { current: 2, best: 2 });
    assert.equal(score.habits[0].streak.current, 2);
    const later = scoreMonth(positions, records, { ...december, day: 4 });
    assert.equal(later.perfectStreak.current, 0);
    assert.equal(later.habits[1].streak.current, 3);
});
test('no-data, fully complete, and fully missed months report distinct outcomes', () => {
    const meta = cycle(2026, 11);
    assert.equal(scoreMonth(meta, repeated(30, 'completed'), december).completion, 100);
    assert.equal(scoreMonth(meta, repeated(30, 'missed'), december).completion, 0);
    assert.equal(scoreMonth(meta, repeated(30, 'missed'), december).eligibleGoals, 1);
    assert.equal(scoreMonth(meta, new Map(), december).goalRate, null);
    assert.equal(scoreMonth(cycle(2027, 1), repeated(31, 'completed'), december).completion, null);
});
test('annual scores weight recorded entries, retain historical goals, and identify missing months', () => {
    const current = { ...exercise, name: 'Move', goal: 90, state: 'archived' as const };
    const first = tracker(2026, 1, repeated(1, 'missed'));
    const next = tracker(2026, 2, repeated(10, 'completed'), [{ ...current, goal: 95 }]);
    const stats = annualScore(2026, monthChoices([first, next]), december, [current]);
    close(stats.completion, 1000 / 11);
    close(stats.habits[0].goal, (80 + 10 * 95) / 11);
    assert.equal(stats.habits[0].name, 'Move');
    assert.equal(stats.habits[0].state, 'archived');
    assert.equal(stats.trackedMonths, 2);
    assert.equal(stats.months[2].score, null);
    assert.equal(stats.strongestMonth?.month, 2);
    assert.equal(trend(stats, 'exercise').best?.month, 2);
    assert.equal(trend(stats, 'exercise').worst?.month, 1);
});
test('perfect and habit streaks carry across month and year boundaries but stop at unknown months', () => {
    const previous = tracker(2025, 12, new Map([[30, ['completed']], [31, ['completed']]]));
    const current = tracker(2026, 1, repeated(3, 'completed'));
    const today = { year: 2026, month: 1, day: 3 };
    const stats = annualScore(2026, monthChoices([previous, current]), today);
    assert.deepEqual(stats.perfectStreak, { current: 5, best: 5 });
    assert.equal(stats.habits[0].streak.current, 5);
    assert.equal(stats.perfect, 3);
    const ended = annualScore(2026, monthChoices([previous, current]), { ...today, month: 2, day: 1 });
    assert.equal(ended.perfectStreak.current, 0);
    const november = tracker(2026, 11, new Map([[29, ['completed']], [30, ['completed']]]));
    const next = tracker(2026, 12, repeated(3, 'completed'));
    assert.equal(annualScore(2026, monthChoices([november, next]), december).perfectStreak.current, 5);
});
test('duplicate trackers are withheld until explicitly selected', () => {
    const one = tracker(2026, 12, repeated(3, 'completed'));
    const two = { ...tracker(2026, 12, repeated(3, 'missed')), noteId: 'second' };
    assert.equal(annualScore(2026, monthChoices([one, two]), december).completion, null);
    assert.equal(annualScore(2026, monthChoices([{ ...one, conflict: true }]), december).completion, null);
    assert.equal(annualScore(2026, monthChoices([one, two], new Map([['2026-12', 'second']])), december).completion, 0);
});
test('compares matched elapsed dates, stable IDs, and changed targets, schedules, and partial credit', () => {
    const earlier = tracker(2026, 11, new Map([[1, ['missed', 'completed']], [4, ['completed', 'missed']]]), [exercise, newHabit('read', 'Read')]);
    const later = tracker(2026, 12, new Map([[1, ['completed', 'completed']], [2, ['partial', 'missed']]]), [
        { ...exercise, name: 'Move', goal: 85, partial: 0.75, days: [2, 3, 4] }, newHabit('water', 'Water'),
    ]);
    const groups = monthChoices([earlier, later]);
    const fair = compareMonths(earlier.meta, later.meta, groups, december, true);
    const full = compareMonths(earlier.meta, later.meta, groups, december, false);
    assert.deepEqual([fair.leftEnd, fair.rightEnd], [3, 3]);
    assert.deepEqual([full.leftEnd, full.rightEnd], [30, 3]);
    assert.equal(fair.habits[0].change, 87.5);
    assert.equal(full.habits[0].change, 37.5);
    assert.deepEqual(fair.habits[0].notes, ['Previously Exercise', 'Goal 80% → 85%', 'Partial credit changed', 'Schedule changed']);
    assert.equal(fair.habits[1].change, null);
    assert.equal(fair.habits[2].change, null);
    assert.equal(fair.improved?.id, 'exercise');
    assert.equal(fair.declined, null);
});
test('missing months or missing recording suppress comparisons and full periods handle different lengths', () => {
    const january = tracker(2026, 1, repeated(1, 'completed'));
    const february = tracker(2026, 2, repeated(1, 'missed'));
    const blankTracker = tracker(2026, 3, new Map());
    const groups = monthChoices([january, february, blankTracker]);
    const complete = compareMonths(january.meta, february.meta, groups, december, false);
    assert.deepEqual([complete.leftEnd, complete.rightEnd], [31, 28]);
    assert.equal(complete.completion, -100);
    assert.equal(complete.declined?.id, exercise.id);
    const missing = compareMonths(february.meta, { year: 2026, month: 4 }, groups, december, false);
    assert.equal(missing.completion, null);
    assert.equal(missing.coverage, null);
    const empty = compareMonths(january.meta, blankTracker.meta, groups, december, false);
    assert.equal(empty.habits[0].change, null);
    assert.equal(empty.coverage, null);
});
test('aggregates thousands of entries for 32 habits over two calendar years', () => {
    const habits = Array.from({ length: 32 }, (_, i) => newHabit(`h${i}`, `Habit ${i}`));
    const records = [2025, 2026].flatMap(year => Array.from({ length: 12 }, (_, i) => {
        const month = i + 1;
        const days = daysInMonth({ year, month });
        return tracker(year, month, new Map(Array.from({ length: days }, (_, j) => [j + 1, habits.map(() => 'completed')])), habits);
    }));
    const score = annualScore(2026, monthChoices(records), { year: 2026, month: 12, day: 31 });
    assert.equal(score.totals.recorded, 365 * 32);
    assert.equal(score.completion, 100);
    assert.equal(score.perfectStreak.best, 730);
});
