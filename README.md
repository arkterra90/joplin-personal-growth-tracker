# Personal Growth Tracker for Joplin

Personal Growth Tracker turns Joplin’s Markdown editor into a daily habit tracker and links it to monthly reflections and an annual growth dashboard. The plugin runs offline. Your tracker and settings notes sync through Joplin, and their Markdown stays readable when you export them or disable the plugin.

![Daily Habit Tracker in Joplin’s Markdown editor](docs/screenshots/tracker-light.png)

[Dark theme screenshot](docs/screenshots/tracker-dark.png)

## Install

1. Download `com.jk.personalgrowthtracker.jpl` from this project’s release or build it with `npm ci` and `npm run dist`. The build writes the archive to `publish/`.
2. In Joplin Desktop, open **Settings → Plugins**, use the gear menu’s **Install from file** option, and select the archive.
3. Restart Joplin. Open a note in the **Markdown editor** and find the commands under **Tools → Personal Growth Tracker** or in Joplin’s command palette.

The manifest targets Joplin Desktop 3.7.24 and newer. See the [acceptance record](docs/acceptance.md) for the exact desktop build and workflows tested. On mobile, CLI, other editors, and installations without the plugin, the notes retain their ordinary Markdown tables and reflections.

## Daily and monthly tracking

1. Run **Create Monthly Growth Tracker**. Choose the month, year, notebook, habits, and goals. The title defaults to the chosen month and year. The generator offers to open an existing tracker if it finds one for that month.
2. In the Markdown editor’s **Daily Habit Tracker** section, choose a status for each entry. The cell, totals, percentages, and scorecard update together. Joplin’s editor saves the Markdown.
3. Use Tab to reach controls and the native dropdown to choose a status. When enabled, Alt plus the arrow keys moves between cells. **Go to Today in Growth Tracker** jumps to the current date. To work directly on the source table, use **Edit table in Joplin** and **Toggle Growth Tracker Markdown Table**.
4. Write in Monthly Direction, One Sentence a Day, Weekly Checkpoints, Other Thoughts & Reflections, and the End-of-Month Review as the month progresses.

| Symbol | Status | Points |
| --- | --- | --- |
| ⬜ | Unrecorded | Excluded from recorded completion |
| 🟩 | Completed | 1 |
| 🟨 | Partial | 0.5 by default, configurable per habit |
| 🟥 | Missed | 0 |
| — | Outside the habit schedule | Excluded from calculations |

## Log from either editor

In Rich Text, open this month’s tracker and click **Log today’s habits** above the daily table. You can also run **Open Today’s Habits** from **Tools → Personal Growth Tracker** or the command palette in either editor. Choose a status beside each habit in the panel. Joplin updates the daily table and monthly scorecard in the same note. The panel labels off-schedule habits and can open or create the tracker for the current month.

In Rich Text, the panel briefly switches through the Markdown editor after Joplin saves pending edits. It returns to Rich Text after saving the habit. You can keep writing reflections in Rich Text and use the panel to log habits. The Markdown editor also offers inline dropdowns in the daily table.

## Habits and templates

**Manage Growth Habits** edits the synchronized habit library. Add or rename habits, move them up or down, and choose active, paused, or archived status. Set a description, completion and partial standards, goal, partial credit, applicable weekdays, and accent color. The starter habits are Quiet Time, Up by 5 AM, Sleep, Reading for Growth, and Water, each with a 90% goal.

Monthly notes save their own configurations. Library edits take effect on future trackers. To apply a library change to a selected tracker, run **Apply Habit Settings to This Month** and review the preview. New habits start after the elapsed portion of a month. Applying a pause or archive marks future blank entries off schedule and preserves recorded entries. A schedule that would exclude an existing record requires review.

**Edit Monthly Growth Tracker Template** saves or restores the synchronized template. You can rearrange or customize reflection prompts and use the provided [default template](examples/default-monthly-template.md) as a starting point. Keep the Daily Habit Tracker heading and the managed placeholders listed in [the template guide](docs/development.md#templates). Joplin’s plugin settings control the local defaults and presentation of the editor and dashboard.

## Annual dashboard and comparisons

**Open Annual Growth Dashboard** shows weighted completion, coverage, perfect days, streaks, monthly results, and habit trends. Use the year controls to browse your history. Click a tracked month to open its note, or choose **Create tracker** for an untracked month. If several notes represent the same month, review them and choose the one to use for reporting. The choice lasts for the current Joplin session.

The **Compare** view reports percentage-point changes between two months. In automatic mode, a current partial month and a completed month use the same number of elapsed days. Select another period mode to compare each month’s elapsed days. Renamed habits follow their stable IDs. The view calls out changes in goals, schedules, and partial credit, and rates without a recorded basis appear as an em dash.

## Convert older notes

Open the legacy note in the Markdown editor and run **Convert Existing Note to Growth Tracker**. Its daily table needs a Day column under a Daily Habit Tracker heading. Emoji heading prefixes, alignment markers, HTML-wrapped status emoji, and blank cells are supported. Review the inferred month, assign each column a historical habit ID or a new identity, and verify the historical goals. Conversion adds metadata, missing dates, and a managed scorecard while keeping the original reflections and recorded status cells.

## How scores work

Completion is points divided by recorded entries. Coverage is recorded entries divided by scheduled entries through today. The separate all-scheduled rate divides points by all scheduled entries through today. A perfect day requires every scheduled habit to be fully completed. An unrecorded, missed, or partial scheduled entry breaks the corresponding streak. Off-schedule days and future dates are skipped. Annual completion and annual goal targets are weighted by recorded entries. [Calculation details](docs/development.md#calculations)

## Troubleshooting

- **Controls are missing.** Use the Markdown editor and check the interactive-controls preference. If raw mode is active, toggle it. Inspect edited tables for renamed or reordered headers, unknown emoji, duplicate rows, or damaged metadata.
- **A managed block contains manual changes.** Move your writing outside its start and end comments, then restore the original block through Undo or Joplin Note History. Try the update again after reviewing the Markdown.
- **A month needs review.** Open the notes listed in the annual dashboard and resolve the versions in Joplin. You can choose a reporting note for the current session. The plugin leaves history in each note.
- **Habit settings have a conflict.** Review the copies of the settings note in Joplin. Keep a backup of each while choosing the library to retain.
- **A month you imported is missing.** Use **Refresh** on the dashboard. Legacy notes enter the dashboard after conversion.

Two devices can edit the same tracker while offline. Joplin handles concurrent synchronization at the note level, and the plugin reports duplicate or conflicting months for review. Avoid editing the same month simultaneously when practical. Supported tables have up to 100 habits and use a single line per Markdown row. Interactive mobile support and server-to-server sync tests are outside the verified compatibility listed in the acceptance record.

## Develop

Run `npm ci`, `npm run check`, `npm test`, and `npm run dist`. Sample notes for import and dashboard testing are in [examples](examples/). See the [architecture and development guide](docs/development.md) and [MIT license](LICENSE).
