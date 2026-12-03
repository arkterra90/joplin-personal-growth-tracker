import { Day, elapsedDays, Habit, Metadata, Month, monthKey, Records, validMonth } from './model';
import { addCounts, Counts, dayValues, emptyCounts, emptyStreak, extendStreak, rates, scoreMonth, Streak } from './score';

export interface TrackerRecord { noteId: string; title: string; conflict?: boolean; meta: Metadata; records: Records }
export interface MonthChoice extends Month { trackers: TrackerRecord[]; chosen: TrackerRecord | null }
export type MonthChoices = Map<string, MonthChoice>;

export function monthChoices(records: TrackerRecord[], choices: ReadonlyMap<string, string> = new Map()): MonthChoices {
    const groups: MonthChoices = new Map();
    for (const item of records) {
        const { year, month } = item.meta;
        const key = monthKey(item.meta);
        const group = groups.get(key) ?? { year, month, trackers: [], chosen: null };
        group.trackers.push(item);
        groups.set(key, group);
    }
    for (const [key, group] of groups) {
        group.trackers.sort((a, b) => a.title.localeCompare(b.title) || a.noteId.localeCompare(b.noteId));
        group.chosen = group.trackers.length === 1 && !group.trackers[0].conflict ? group.trackers[0] : group.trackers.find(item => item.noteId === choices.get(key)) ?? null;
    }
    return groups;
}

export function previousMonth(period: Month): Month {
    return period.month === 1 ? { year: period.year - 1, month: 12 } : { year: period.year, month: period.month - 1 };
}

interface AnnualHabit { habit: Habit; counts: Counts; streak: Streak; goalPoints: number }
export function annualScore(year: number, groups: MonthChoices, today: Day, library: Habit[] = []) {
    const months = Array.from({ length: 12 }, (_, index) => {
        const period = { year, month: index + 1 };
        const group = groups.get(monthKey(period));
        const item = group?.chosen ?? null;
        return { ...period, group, item, score: item ? scoreMonth(item.meta, item.records, today) : null };
    });
    const totals = emptyCounts();
    const perfectStreak = emptyStreak();
    const habits = new Map<string, AnnualHabit>();
    const catalog = new Map(library.map(habit => [habit.id, habit]));
    let perfect = 0;
    const carry: TrackerRecord[] = [];
    for (let period = previousMonth({ year, month: 1 }); validMonth(period); period = previousMonth(period)) {
        const previous = groups.get(monthKey(period))?.chosen;
        if (!previous || !elapsedDays(period, today)) break;
        carry.unshift(previous);
    }
    for (const item of carry) accumulateStreaks(item, false, elapsedDays(item.meta, today));
    perfectStreak.best = 0;
    for (const habit of habits.values()) habit.streak.best = 0;

    for (const { year, month, item, score } of months) {
        if (!elapsedDays({ year, month }, today)) continue;
        if (!item || !score) {
            perfectStreak.current = 0;
            for (const habit of habits.values()) habit.streak.current = 0;
            continue;
        }
        perfect += score.perfect;
        addCounts(totals, score.totals);
        accumulateStreaks(item, true, score.end);
        for (const stats of score.habits) {
            const target = habits.get(stats.id)!;
            addCounts(target.counts, stats);
            target.goalPoints += stats.goal * stats.recorded;
        }
    }

    function accumulateStreaks(item: TrackerRecord, insideYear: boolean, limit: number) {
        const stats = item.meta.habits.map(habit => {
            const target = habits.get(habit.id) ?? { habit, counts: emptyCounts(), streak: emptyStreak(), goalPoints: 0 };
            if (insideYear) target.habit = habit;
            habits.set(habit.id, target);
            return target;
        });
        for (let day = 1; day <= limit; day++) {
            const values = dayValues(item.meta, item.records, day);
            const relevant = values.filter(value => value !== null);
            extendStreak(perfectStreak, relevant.length ? relevant.every(value => value === 'completed') : null);
            for (const [index, value] of values.entries()) extendStreak(stats[index].streak, value === null ? null : value === 'completed');
        }
    }

    const yearHabits = new Map(months.flatMap(month => month.item?.meta.habits.map(habit => [habit.id, habit] as const) ?? []));
    const results = [...yearHabits].map(([id, fallback]) => {
        const data = habits.get(id);
        const habit = catalog.get(id) ?? data?.habit ?? fallback;
        const counts = data?.counts ?? emptyCounts();
        const goal = counts.recorded ? data!.goalPoints / counts.recorded : null;
        const performance = rates(counts);
        return { id, name: habit.name, state: habit.state, color: habit.color, ...counts, ...performance, goal,
            goalMet: goal !== null && performance.completion !== null && performance.completion + 1e-9 >= goal,
            streak: data?.streak ?? emptyStreak() };
    });
    const ranked = results.filter(habit => habit.completion !== null).sort((a, b) => b.completion! - a.completion! || a.name.localeCompare(b.name));
    const rankedMonths = months.filter(month => month.score?.completion != null).sort((a, b) => b.score!.completion! - a.score!.completion!);
    return { ...rates(totals), totals, months, habits: results, perfect, perfectStreak, goalsMet: results.filter(habit => habit.goalMet).length,
        eligibleGoals: ranked.length, strongestHabit: ranked[0] ?? null, weakestHabit: ranked.at(-1) ?? null,
        strongestMonth: rankedMonths[0] ?? null, trackedMonths: months.filter(month => month.item).length };
}
export type AnnualScore = ReturnType<typeof annualScore>;

export const delta = (before: number | null, after: number | null) => before === null || after === null ? null : after - before;
const sameSchedule = (a: Metadata['habits'][number], b: Metadata['habits'][number]) =>
    a.from === b.from && a.until === b.until && [...a.days].sort().join(',') === [...b.days].sort().join(',');

export function compareMonths(before: Month, after: Month, groups: MonthChoices, today: Day, comparable: boolean) {
    const left = groups.get(monthKey(before))?.chosen;
    const right = groups.get(monthKey(after))?.chosen;
    const leftElapsed = elapsedDays(before, today);
    const rightElapsed = elapsedDays(after, today);
    const shared = Math.min(leftElapsed, rightElapsed);
    const leftEnd = comparable ? shared : leftElapsed;
    const rightEnd = comparable ? shared : rightElapsed;
    const a = left ? scoreMonth(left.meta, left.records, today, leftEnd) : null;
    const b = right ? scoreMonth(right.meta, right.records, today, rightEnd) : null;
    const aHabits = new Map(a?.habits.map(habit => [habit.id, habit]));
    const bHabits = new Map(b?.habits.map(habit => [habit.id, habit]));
    const aMeta = new Map(left?.meta.habits.map(habit => [habit.id, habit]));
    const bMeta = new Map(right?.meta.habits.map(habit => [habit.id, habit]));
    const habits = [...new Set([...aHabits.keys(), ...bHabits.keys()])].map(id => {
        const old = aHabits.get(id);
        const recent = bHabits.get(id);
        const prior = aMeta.get(id);
        const next = bMeta.get(id);
        const notes: string[] = [];
        if (prior && next) {
            if (prior.name !== next.name) notes.push(`Previously ${prior.name}`);
            if (prior.goal !== next.goal) notes.push(`Goal ${prior.goal}% → ${next.goal}%`);
            if (prior.partial !== next.partial) notes.push('Partial credit changed');
            if (!sameSchedule(prior, next)) notes.push('Schedule changed');
        } else if (left && right) {
            notes.push(prior ? 'Absent from later tracker' : 'Introduced in later tracker');
        }
        return { id, name: (recent ?? old)!.name, before: old?.completion ?? null, after: recent?.completion ?? null,
            change: delta(old?.completion ?? null, recent?.completion ?? null), notes };
    });
    const changes = habits.filter(habit => habit.change !== null).sort((x, y) => y.change! - x.change!);
    return { a, b, leftEnd, rightEnd, habits,
        completion: delta(a?.completion ?? null, b?.completion ?? null),
        coverage: a?.recordedDays && b?.recordedDays ? delta(a.coverage, b.coverage) : null,
        perfect: delta(a?.perfectRate ?? null, b?.perfectRate ?? null),
        goals: delta(a?.goalRate ?? null, b?.goalRate ?? null),
        improved: changes.find(habit => habit.change! > 1e-9) ?? null,
        declined: [...changes].reverse().find(habit => habit.change! < -1e-9) ?? null,
    };
}

export function trend(grouped: AnnualScore, id: string) {
    const points = grouped.months.map(month => {
        const score = month.score?.habits.find(habit => habit.id === id);
        const habit = month.item?.meta.habits.find(habit => habit.id === id);
        return { month: month.month, completion: score?.completion ?? null, goal: habit?.goal ?? null };
    });
    const ranked = points.filter(point => point.completion !== null).sort((a, b) => b.completion! - a.completion!);
    return { points, best: ranked[0] ?? null, worst: ranked.at(-1) ?? null };
}
