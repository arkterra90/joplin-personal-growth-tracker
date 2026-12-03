import { Habit, Metadata, newHabit, snapshot } from '../src/core/model';

export const exercise: Habit = {
    ...newHabit('exercise', 'Exercise'), goal: 80, partial: 0.25, standard: '30 minutes', partialStandard: '15–29 minutes',
};
export const december = { year: 2026, month: 12, day: 3 };
export const cycle = (year: number, month: number, habits: Habit[] = [exercise], id = `tracker-${year}-${month}`): Metadata =>
    ({ year, month, v: 1, id, habits: habits.map(snapshot) });

export const legacy = [
    '# February 2024 | Personal Growth Tracker', '', '## 📊 Monthly Scorecard', '', '| Habit | Goal |', '| --- | --- |',
    '| Sleep | 90% |', '', '## 📅 Daily Habit Tracker', '', '| Day | Quiet \\| Time | Sleep |', '| :--- | :---: | ---: |',
    '| 01 | <span class="green">🟩</span> |  |', '| 03 | 🟥 | 🟨 |', '| Total | 1 | — |', '| Percent | 50% | — |',
    '', '## ✍️ One Sentence a Day', '', '| Day | Reflection |', '| --- | --- |', '| 01 | Made time to reflect. |',
    '', 'Leave this exactly as typed.', '',
].join('\n');
