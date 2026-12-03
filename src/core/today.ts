import { changeStatus, parseTracker, TrackerError } from './markdown';
import { Day, isStatus, monthKey, noteId, record, Status, validId } from './model';

export interface TodayChange {
    noteId: string;
    trackerId: string;
    date: string;
    habitId: string;
    expected: Status;
    status: Status;
}

export const dateKey = (day: Day) => `${monthKey(day)}-${String(day.day).padStart(2, '0')}`;

export function readTodayChange(value: unknown, today: Day): TodayChange {
    if (!record(value) || !noteId(value.noteId) || !validId(value.trackerId) || !validId(value.habitId)
        || !isStatus(value.expected) || !isStatus(value.status)) {
        throw new TrackerError('The habit change is invalid. Refresh Today’s Habits and try again.');
    }
    if (value.date !== dateKey(today)) throw new TrackerError('The date changed. Refresh Today’s Habits and try again.');
    return {
        noteId: value.noteId, trackerId: value.trackerId, date: value.date,
        habitId: value.habitId, expected: value.expected, status: value.status,
    };
}

export function todayStatusEdits(body: string, request: TodayChange, today: Day) {
    const tracker = parseTracker(body);
    if (!tracker || monthKey(tracker.meta) !== monthKey(today)) {
        throw new TrackerError('Open this month’s tracker before logging today’s habits.');
    }
    return changeStatus(body, { ...request, day: today.day }, today);
}
