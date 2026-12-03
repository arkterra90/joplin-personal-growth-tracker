export const trackerMarker = 'pgt-tracker';
export const libraryMarker = 'pgt-library';
export const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
export const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
export const statuses = {
    unrecorded: ['⬜', 'Unrecorded'],
    completed: ['🟩', 'Completed'],
    missed: ['🟥', 'Missed'],
    partial: ['🟨', 'Partial'],
} as const;

export type Status = keyof typeof statuses;
export type CellStatus = Status | 'off';
export interface Month { year: number; month: number }
export interface Day extends Month { day: number }
export type HabitState = 'active' | 'paused' | 'archived';
export interface Habit {
    id: string;
    name: string;
    description: string;
    standard: string;
    partialStandard: string;
    goal: number;
    partial: number;
    days: number[];
    state: HabitState;
    color: string;
}
export interface Snapshot extends Habit {
    column: string;
    from?: number;
    until?: number;
}
export interface Metadata extends Month {
    v: 1;
    id: string;
    habits: Snapshot[];
}
export interface Library { v: 1; habits: Habit[]; template: string | null }
export type Records = Map<number, CellStatus[]>;

export const localToday = (now = new Date()): Day => ({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
export const validMonth = ({ year, month }: Month) => Number.isInteger(year) && year >= 1 && year <= 9999 && Number.isInteger(month) && month >= 1 && month <= 12;
export function calendarDate({ year, month }: Month, day: number): Date {
    const date = new Date(0);
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
}
export const daysInMonth = (period: Month) => calendarDate({ year: period.year, month: period.month + 1 }, 0).getUTCDate();
export const weekday = (period: Month, day: number) => calendarDate(period, day).getUTCDay();
export const monthKey = ({ year, month }: Month) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
export const monthName = ({ year, month }: Month) => `${months[month - 1]} ${year}`;
export const monthNumber = ({ year, month }: Month) => year * 12 + month - 1;
export function elapsedDays(period: Month, today: Day): number {
    const difference = monthNumber(period) - monthNumber(today);
    return difference < 0 ? daysInMonth(period) : difference > 0 ? 0 : today.day;
}
export const applicable = (habit: Snapshot, period: Month, day: number) =>
    day >= (habit.from ?? 1) && day <= (habit.until ?? daysInMonth(period)) && habit.days.includes(weekday(period, day));
export const trackerTitle = (period: Month) => `${monthName(period)} | Personal Growth Tracker`;

export function record(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
export const noteId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
export const isStatus = (value: unknown): value is Status => typeof value === 'string' && Object.hasOwn(statuses, value);
export const between = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
export const singleLine = (value: unknown, limit = 120): value is string =>
    typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value);
export const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').normalize('NFKC').toLowerCase();

export function validHabit(value: unknown): value is Habit {
    return record(value) && validId(value.id) && singleLine(value.name) && value.name.trim().length > 0
        && singleLine(value.description, 1000) && singleLine(value.standard, 1000) && singleLine(value.partialStandard, 1000)
        && between(value.goal, 0, 100) && between(value.partial, 0, 1)
        && Array.isArray(value.days) && value.days.length > 0 && value.days.length <= 7
        && new Set(value.days).size === value.days.length && value.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
        && (value.state === 'active' || value.state === 'paused' || value.state === 'archived')
        && typeof value.color === 'string' && /^#[a-f0-9]{6}$/i.test(value.color);
}
export function validHabitList(values: unknown, min = 0): values is Habit[] {
    return Array.isArray(values) && values.length >= min && values.length <= 100 && values.every(validHabit)
        && new Set(values.map(habit => habit.id)).size === values.length;
}
export function validMetadata(value: unknown): value is Metadata {
    if (!record(value) || value.v !== 1 || !validId(value.id) || !validMonth(value as unknown as Month) || !Array.isArray(value.habits)) return false;
    if (!validHabitList(value.habits, 1)) return false;
    const length = daysInMonth(value as unknown as Month);
    const dayNumber = (day: unknown) => typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= length;
    return value.habits.every((habit: Habit) => {
        const { column, from, until } = habit as Snapshot;
        return singleLine(column) && !!column.trim() && (from === undefined || dayNumber(from))
            && (until === undefined || dayNumber(until)) && (from === undefined || until === undefined || from <= until);
    });
}
export function validLibrary(value: unknown): value is Library {
    return record(value) && value.v === 1 && validHabitList(value.habits)
        && new Set(value.habits.map(habit => normalizeName(habit.name))).size === value.habits.length
        && (value.template === null || (typeof value.template === 'string' && value.template.length <= 40_000));
}

export function newHabit(id: string, name: string, goal = 90, partial = 0.5, days: number[] = [...weekdays]): Habit {
    return { id, name, description: '', standard: '', partialStandard: '', goal, partial, days: [...days], state: 'active', color: '#397da6' };
}
export function defaultLibrary(): Library {
    const starters = [
        ['quiet-time', 'Quiet Time', '20 minutes of Scripture and prayer', ''],
        ['up-by-5', 'Up by 5 AM', 'Out of bed by 5:00 AM', ''],
        ['sleep', 'Sleep', 'At least eight hours of sleep', 'More than seven and less than eight hours of sleep'],
        ['reading', 'Reading for Growth', 'At least 10 pages of intentional reading', ''],
        ['water', 'Water', 'At least 64 ounces of water', ''],
    ];
    return { v: 1, habits: starters.map(([id, name, standard, partialStandard]) => ({ ...newHabit(id, name), standard, partialStandard })), template: null };
}
export const snapshot = (habit: Habit): Snapshot => ({ ...habit, days: [...habit.days], column: habit.name });
