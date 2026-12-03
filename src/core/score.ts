import { applicable, Day, elapsedDays, Metadata, Records } from './model';

export interface Counts { applicable: number; recorded: number; completed: number; partial: number; missed: number; unrecorded: number; points: number }
export interface Rates { completion: number | null; coverage: number | null; allDays: number | null }
export interface Streak { current: number; best: number }
export interface HabitScore extends Counts, Rates {
    id: string; name: string; goal: number; goalMet: boolean | null; goalProgress: number | null; streak: Streak;
}
export const emptyCounts = (): Counts => ({ applicable: 0, recorded: 0, completed: 0, partial: 0, missed: 0, unrecorded: 0, points: 0 });
export const emptyStreak = (): Streak => ({ current: 0, best: 0 });
export const percent = (numerator: number, denominator: number) => denominator ? 100 * numerator / denominator : null;
export const rates = (counts: Counts): Rates => ({
    completion: percent(counts.points, counts.recorded), coverage: percent(counts.recorded, counts.applicable),
    allDays: counts.recorded ? percent(counts.points, counts.applicable) : null,
});
export function addCounts(target: Counts, value: Counts): void {
    for (const key of Object.keys(target) as (keyof Counts)[]) target[key] += value[key];
}
export function extendStreak(streak: Streak, complete: boolean | null): void {
    if (complete === null) return;
    streak.current = complete ? streak.current + 1 : 0;
    streak.best = Math.max(streak.best, streak.current);
}
export function dayValues(meta: Metadata, rows: Records, day: number) {
    return meta.habits.map((habit, column) => {
        const status = rows.get(day)?.[column] ?? 'unrecorded';
        return applicable(habit, meta, day) && status !== 'off' ? status : null;
    });
}
export type MonthScore = ReturnType<typeof scoreMonth>;
export function scoreMonth(meta: Metadata, rows: Records, today: Day, limit = elapsedDays(meta, today)) {
    const end = Math.max(0, Math.min(limit, elapsedDays(meta, today)));
    const habits = meta.habits.map(habit => ({ ...emptyCounts(), id: habit.id, name: habit.name, goal: habit.goal, streak: emptyStreak() }));
    let perfect = 0;
    let activeDays = 0;
    let recordedDays = 0;
    const perfectStreak = emptyStreak();
    for (let day = 1; day <= end; day++) {
        const values = dayValues(meta, rows, day);
        const active = values.filter(value => value !== null);
        const allCompleted = active.length ? active.every(value => value === 'completed') : null;
        if (active.length) activeDays++;
        if (active.some(value => value !== 'unrecorded')) recordedDays++;
        if (allCompleted) perfect++;
        extendStreak(perfectStreak, allCompleted);
        for (const [column, value] of values.entries()) {
            if (value === null) continue;
            const stats = habits[column];
            stats.applicable++;
            stats[value]++;
            if (value !== 'unrecorded') stats.recorded++;
            if (value === 'completed') stats.points++;
            if (value === 'partial') stats.points += meta.habits[column].partial;
            extendStreak(stats.streak, value === 'completed');
        }
    }
    const totals = emptyCounts();
    const results: HabitScore[] = habits.map(habit => {
        addCounts(totals, habit);
        const values = rates(habit);
        return {
            ...habit, ...values, goalMet: values.completion === null ? null : values.completion + 1e-9 >= habit.goal,
            goalProgress: values.completion === null ? null : habit.goal === 0 ? 100 : percent(values.completion, habit.goal),
        };
    });
    const eligibleGoals = results.filter(habit => habit.goalMet !== null).length;
    const goalsMet = results.filter(habit => habit.goalMet).length;
    return {
        habits: results, totals, ...rates(totals), activeDays, recordedDays, end, perfect, perfectStreak,
        perfectRate: recordedDays ? percent(perfect, activeDays) : null,
        goalsMet, eligibleGoals, goalRate: percent(goalsMet, eligibleGoals),
    };
}

export const fmtNumber = (value: number, precision = 1) => String(Number(value.toFixed(precision)));
export const fmtPercent = (value: number | null, precision = 1) => value === null ? '—' : `${fmtNumber(value, precision)}%`;
