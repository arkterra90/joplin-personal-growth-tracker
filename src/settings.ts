import joplin from 'api';
import { SettingItem, SettingItemType } from 'api/types';
import { between, noteId, weekdays } from './core/model';
import { EditorOptions } from './core/protocol';

const section = 'pgtSettings';
const item = (value: unknown, type: SettingItemType, label: string, description?: string): SettingItem =>
    ({ value, type, label, description, section, public: true });
const bool = (value: boolean, label: string) => item(value, SettingItemType.Bool, label);
const select = (value: string, label: string, options: Record<string, string>): SettingItem =>
    ({ ...item(value, SettingItemType.String, label), isEnum: true, options });
const settings = {
    notebook: { ...item('', SettingItemType.String, 'Default tracker notebook ID', 'Set from the generator with “Make this my default notebook”.') },
    dashboardYear: item(0, SettingItemType.Int, 'Default annual dashboard year', 'Use 0 to follow the current year.'),
    weekStart: select('monday', 'First day in weekday controls', { monday: 'Monday', sunday: 'Sunday', saturday: 'Saturday' }),
    dateStyle: select('friendly', 'Dashboard date formatting', { friendly: 'Month name', iso: 'ISO calendar dates' }),
    highlight: bool(true, 'Highlight the current day'),
    interactive: bool(true, 'Show interactive habit controls in the Markdown editor'),
    gridKeys: bool(true, 'Navigate between habit cells with Alt and arrow keys'),
    streaks: bool(true, 'Show streaks in the editor and dashboard'),
    coverage: bool(true, 'Show recording coverage in the editor and dashboard'),
    goal: item(90, SettingItemType.Int, 'Default goal for new habits (%)'),
    partial: item('0.5', SettingItemType.String, 'Default partial credit for new habits (0–1)'),
    days: select('daily', 'Default schedule for new habits', { daily: 'Every day', weekdays: 'Monday through Friday', weekends: 'Saturday and Sunday' }),
    comparison: select('auto', 'Default comparison period', { auto: 'Match elapsed dates for an incomplete month', elapsed: 'Always match elapsed dates', full: 'Use all elapsed days in each month' }),
    archived: bool(true, 'Show archived habits in dashboard tables'),
    charts: bool(true, 'Show annual charts'),
    annualGoal: select('blended', 'Annual goal column', { blended: 'Weighted monthly targets', attainment: 'Show goal attainment', off: 'Hide annual goal column' }),
    precision: select('1', 'Percentage display precision', { '0': 'Whole percentages', '1': 'One decimal place', '2': 'Two decimal places' }),
};
type SettingsKey = keyof typeof settings;
const keys = Object.keys(settings) as SettingsKey[];
const prefix = (key: SettingsKey) => `pgt.${key}`;
export async function registerSettings() {
    await joplin.settings.registerSection(section, { label: 'Personal Growth Tracker', iconName: 'fas fa-calendar-check' });
    await joplin.settings.registerSettings(Object.fromEntries(keys.map(key => [prefix(key), settings[key]])));
}
export async function getSettings() {
    const stored = await joplin.settings.values(keys.map(prefix));
    const read = (key: SettingsKey): unknown => stored[prefix(key)];
    const notebook = read('notebook');
    const year = read('dashboardYear');
    const goal = read('goal');
    const partial = Number(read('partial'));
    const dayGroup = read('days');
    const precision = Number(read('precision'));
    const comparison = read('comparison');
    const annualGoal = read('annualGoal');
    const weekStart = read('weekStart');
    const editor: EditorOptions = {
        highlight: read('highlight') !== false, gridKeys: read('gridKeys') !== false, interactive: read('interactive') !== false,
        coverage: read('coverage') !== false, streaks: read('streaks') !== false,
    };
    return {
        notebook: noteId(notebook) ? notebook : '', year: between(year, 1, 9999) && Number.isInteger(year) ? year : 0,
        goal: between(goal, 0, 100) ? goal : 90, partial: between(partial, 0, 1) ? partial : 0.5,
        days: dayGroup === 'weekdays' ? [1, 2, 3, 4, 5] : dayGroup === 'weekends' ? [0, 6] : [...weekdays],
        weekStart: weekStart === 'sunday' ? 0 : weekStart === 'saturday' ? 6 : 1, isoDates: read('dateStyle') === 'iso',
        comparison: comparison === 'elapsed' || comparison === 'full' ? comparison : 'auto',
        archived: read('archived') !== false, charts: read('charts') !== false,
        annualGoal: annualGoal === 'attainment' || annualGoal === 'off' ? annualGoal : 'blended',
        precision: between(precision, 0, 2) && Number.isInteger(precision) ? precision : 1, editor,
    } as const;
}
export type Settings = Awaited<ReturnType<typeof getSettings>>;
export const setNotebook = (id: string) => joplin.settings.setValue(prefix('notebook'), id);
