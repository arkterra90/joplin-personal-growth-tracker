# Architecture and development

The project uses the official Joplin generator 3.7.2. Webpack builds the plugin, content script, and assets and packages them as a Joplin archive. CodeMirror packages are externalized by the generator. Joplin provides their runtime instances. TypeScript and build packages are development dependencies. [Official Joplin plugin guide](https://joplinapp.org/help/api/get_started/plugins/) · [CodeMirror 6 tutorial](https://joplinapp.org/help/api/tutorials/cm6_plugin/) · [Plugin API reference](https://joplinapp.org/api/references/plugin_api/)

## Source and APIs

| Area | Responsibility |
| --- | --- |
| `src/core/model.ts` | Calendar dates, schemas, stable identities, starter library |
| `src/core/markdown.ts` | Markdown recognition, row offsets, validation, guarded patches |
| `src/core/score.ts`, `annual.ts` | Pure monthly scores, annual aggregation, streaks, and comparisons |
| `src/core/template.ts` | Generation, library serialization, migration, and applying snapshots |
| `src/editor.ts`, `core/protocol.ts` | CodeMirror widget, ID and body checks, editor transactions |
| `src/storage.ts` | Paginated note discovery and disposable in-memory index |
| `src/ui` | Native Joplin dialogs and panel, local scripts, and styles |
| `src/settings.ts`, `src/index.ts` | Settings, command registration, and lifecycle handlers |

Joplin’s commands and menus provide access to the plugin. The Markdown editor content script reads the note ID using the supported `noteIdFacet` and operates on the current editor document. It sends a small preferences request to the main plugin. Dropdowns apply a single CodeMirror transaction containing the cell and affected score changes. The content script also refreshes valid score blocks after manual source edits and after the local date changes. Migration, library changes, and explicit snapshot updates use editor commands carrying the expected note ID and exact editor text shown before confirmation. The database API is used to discover and create notes. Existing note bodies are edited through CodeMirror.

The annual panel derives results from note metadata and table records. Discovery uses the paginated Data API, including conflict notes. Only parsed tracker data and candidate settings note IDs are cached. Individual note events refresh that note. Sync completion and manual Refresh rebuild discovery. The panel waits for Joplin’s note events to reflect persisted editor changes. [Joplin Data API](https://joplinapp.org/help/api/references/rest_api/) · [Panels API](https://joplinapp.org/api/references/plugin_api/classes/joplinviews.panels.html)

The **Today’s Habits** panel validates the selected note ID, today’s date, the tracker ID, and the cell’s prior status. Markdown updates use the bound CodeMirror instance. In Rich Text, the panel waits for Joplin’s editor toggle to become available, then checks the live Markdown before applying a scoped editor transaction. It polls for the saved note before returning to Rich Text and stops the handoff if the note selection changes. A Markdown-It content script uses Joplin’s preserved-source blocks for the tracker metadata, daily table, scorecard, and standards so Rich Text saves can retain their original Markdown. The Rich Text renderer adds the panel launcher inside the preserved table wrapper and validates its tracker ID against the selected note. [Joplin content-script reference](https://joplinapp.org/api/references/plugin_api/enums/contentscripttype.html#supporting-the-rich-text-editor)

## Portable Markdown schema

Notes with the generated `<!-- pgt-tracker … -->` comment contain one JSON object. Version 1 fields are:

- `v` schema version, `id` tracker identity, `year`, and `month` using one-based months.
- `habits` ordered snapshots, with `id`, `name`, `column`, `description`, `standard`, `partialStandard`, `goal`, `partial`, `days`, `state`, and `color`.
- `days` contains weekday numbers Sunday 0 to Saturday 6. `goal` ranges from 0 to 100 and `partial` from 0 to 1. `column` must match the decoded Markdown table header. Optional one-based `from` and `until` set inclusive applicability bounds.
- The tracker table supplies the daily statuses. A blank cell represents an unrecorded entry. An em dash marks a date off schedule. Date rows are strictly increasing and may omit days. In an applicable missing row, the scorer treats entries as unrecorded.

The optional synchronized `<!-- pgt-library … -->` note contains `v`, a list of habits, and `template`. A null template selects the built-in default. If the profile has no settings note, the stable starter IDs are available immediately. Any template or habit edit creates the settings note. JSON escaping protects comment delimiters. Habit standards, goals, and recorded statuses are also represented in readable Markdown.

Managed content is bounded by comments such as `<!-- pgt-score:start SIGNATURE -->` and `<!-- pgt-score:end -->`. The signature guards against overwriting manual text inside a managed block. Reflections belong outside managed blocks. Tracker IDs identify records independently of note titles. Habit IDs survive renaming and archiving. Duplicate month notes and conflict copies are withheld from aggregate reporting pending an explicit selection.

## Templates

The default template source is defined in `src/core/template.ts` and supplied as a [copyable Markdown template](../examples/default-monthly-template.md).

| Placeholder | Content |
| --- | --- |
| `{{title}}` | Required note title |
| `{{scorecard}}` | Required managed scorecard |
| `{{standards}}` | Required managed habit standards |
| `{{dailyTracker}}` | Required day-by-habit table |
| `{{dailyReflections}}` | Optional generated One Sentence a Day rows |
| `{{weeklyCheckpoints}}` | Optional seven-day checkpoint periods, beginning on the first |

Place each required managed placeholder on its own line outside code fences. Keep `{{dailyTracker}}` within a Daily Habit Tracker heading, with an optional emoji prefix. The generator validates the completed note before creating it.

## Calculations

- Calendar dates use the local date for today. Month length and weekday arithmetic use civil year, month, and day components to avoid time-zone shifts.
- Completed entries contribute 1 point, partial entries contribute the stored weight, and missed entries contribute 0. Recorded entries include all three statuses. Future dates and dates outside a habit’s schedule are excluded from scoring.
- **Completion** = 100 × points / recorded entries. **Coverage** = 100 × recorded entries / elapsed scheduled entries. **All scheduled** = 100 × points / elapsed scheduled entries. A denominator of zero yields missing data. A scheduled month with no records can have 0% coverage with undefined completion and undefined all-scheduled performance.
- A habit meets its goal when its unrounded recorded completion reaches the saved goal. **Goal progress** is completion divided by the goal as a percentage. A zero goal gives 100% goal progress once there is a record. Attainment counts habits with recorded data.
- A perfect day has at least one applicable habit and all applicable habits completed. **Perfect-day rate** divides perfect days by elapsed days with at least one applicable habit, once the period has any records.
- Streaks advance on full completion and reset on an applicable blank, missed, or partial entry. Off-schedule days are skipped. Annual streaks carry across contiguous notes and year boundaries. A month with no reporting tracker breaks continuity. Annual longest streaks count runs that reach the selected year, including their continuous lead-in from the previous year.
- Annual completion combines points and recorded counts from all selected trackers. An annual habit goal weights each saved monthly target by that month’s recorded count for the habit. Trends show the saved monthly target even in a tracker with no recordings.
- Comparisons use signed differences in percentage points. Missing performance has no change. Matched elapsed periods use the smaller elapsed day count in both months and keep each month’s original weekdays, goals, and partial weights. Changes to those settings appear beside the corresponding habit.

## Data integrity and security

The plugin owns no personal-data database and performs no outbound requests. User-supplied strings are escaped before insertion into panel or dialog HTML. The editor constructs widgets with DOM APIs. Message handlers validate action types, note IDs, month bounds, habit IDs, status values, and Markdown state. The editor checks the bound note, expected status, and current snapshot before changing a cell. Code blocks and commented examples are skipped by the parser. The plugin avoids automatic writes when tables or guarded blocks are malformed.

Joplin’s synchronization and revision systems remain responsible for note history and competing device edits. The plugin presents distinct versions for review and keeps each note intact. A configuration conflict blocks writes to the library until it is resolved in Joplin.

## Build and release

1. Use Node.js 20 or newer, npm, and Joplin Desktop. Install locked dependencies with `npm ci`.
2. Run `npm run check` and `npm test`. Tests use Node’s built-in runner and exercise ordinary Markdown, malformed data, guarded writes, historical snapshots, calendar cases, and annual weighted calculations.
3. Run `npm run dist`. Inspect the archive with `tar -tf publish/com.jk.personalgrowthtracker.jpl` and confirm the manifest ID and version match the release.
4. Install the archive in a disposable Joplin development profile. Record acceptance results and outstanding checks in [acceptance.md](acceptance.md).
5. Update the changelog and attach the JPL and its SHA-256 digest to the release. Confirm the target Joplin version before lowering the manifest minimum or advertising another platform.

For generator updates, review changes to Webpack’s Node target, CodeMirror externals, and archive creation before replacing scaffold files. [Architecture decision](decisions/0001-markdown-editor-transactions.md) · [Joplin development mode](https://joplinapp.org/help/api/references/development_mode/)
