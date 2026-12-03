import joplin from 'api';
import { ContentScriptType, MenuItemLocation, ToastType } from 'api/types';
import { record } from './core/model';
import { configureEditor, cursorToday, editorContentId, sourceToggle } from './core/protocol';
import { TrackerIndex } from './storage';
import { getSettings, registerSettings } from './settings';
import { editorCommand, toast, TrackerDialogs } from './ui/commands';
import { Dashboard } from './ui/dashboard';

joplin.plugins.register({
    onStart: async () => {
        await registerSettings();
        const index = new TrackerIndex();
        const dialogs = new TrackerDialogs(index);
        const dashboard = new Dashboard(index, month => dialogs.exclusive(() => dialogs.generate(month)));
        await dialogs.init();
        await dashboard.init();

        await joplin.contentScripts.register(ContentScriptType.CodeMirrorPlugin, editorContentId, './editor.js');
        await joplin.contentScripts.onMessage(editorContentId, async (message: unknown) =>
            record(message) && message.type === 'preferences' ? (await getSettings()).editor : null);

        const safe = (run: () => Promise<void>) => async () => {
            try { await run(); }
            catch (error) { await toast(error instanceof Error ? error.message : 'The growth tracker command failed.', ToastType.Error); }
        };
        const interactive = (run: () => Promise<void>) => safe(() => dialogs.exclusive(run));
        const commands = [
            { name: 'pgtCreateMonth', label: 'Create Monthly Growth Tracker', execute: interactive(() => dialogs.generate()) },
            { name: 'pgtAnnual', label: 'Open Annual Growth Dashboard', execute: safe(() => dashboard.open()) },
            { name: 'pgtHabits', label: 'Manage Growth Habits', execute: interactive(() => dialogs.manageHabits()) },
            { name: 'pgtTemplate', label: 'Edit Monthly Growth Tracker Template', execute: interactive(() => dialogs.manageTemplate()) },
            { name: 'pgtApplySettings', label: 'Apply Habit Settings to This Month', execute: interactive(() => dialogs.applySnapshot()) },
            { name: 'pgtConvert', label: 'Convert Existing Note to Growth Tracker', execute: interactive(() => dialogs.migrate()) },
            { name: 'pgtToggleSource', label: 'Toggle Growth Tracker Markdown Table', execute: safe(async () => {
                if (!await editorCommand(sourceToggle)) await toast('Open a growth tracker in the Markdown editor.');
            }) },
            { name: 'pgtToday', label: 'Go to Today in Growth Tracker', execute: safe(async () => {
                if (!await editorCommand(cursorToday)) await toast('Open the current month’s growth tracker in the Markdown editor.');
            }) },
        ];
        for (const command of commands) await joplin.commands.register(command);
        await joplin.views.menus.create('pgtMenu', 'Personal Growth Tracker', commands.map(({ name }) => ({ commandName: name })), MenuItemLocation.Tools);

        await joplin.workspace.onNoteChange(({ id, event }) => {
            void index.change(id, event).then(changed => { if (changed) dashboard.schedule(); })
                .catch(error => console.error('Personal Growth Tracker note index:', error instanceof Error ? error.message : 'failed'));
        });
        await joplin.workspace.onNoteSelectionChange(({ value }) => {
            if (value.length !== 1) return;
            void index.change(value[0], 2).then(changed => { if (changed) dashboard.schedule(); })
                .catch(error => console.error('Personal Growth Tracker note selection:', error instanceof Error ? error.message : 'failed'));
        });
        await joplin.workspace.onSyncComplete(() => {
            index.invalidate();
            dashboard.schedule();
        });
        await joplin.settings.onChange(async () => {
            const data = await getSettings();
            await editorCommand(configureEditor, data.editor).catch(() => undefined);
            dashboard.schedule();
        });
    },
});
