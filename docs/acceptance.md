# Desktop acceptance

## Version 1.1.1

Verified December 3, 2026 in Joplin Desktop 3.7.24 on macOS. A Rich Text note displayed one **Log today’s habits** button above the Daily Habit Tracker table. Clicking it opened the panel without modifying the note. Logging a habit from the panel saved the status and returned to Rich Text. The launcher stayed out of the saved Markdown. TypeScript checking, all 33 automated tests, and the production build passed.

## Version 1.1.0

Verified December 3, 2026 in Joplin Desktop 3.7.24 on macOS with an isolated profile and synthetic tracker notes.

- The packaged archive opened **Today’s Habits** in both editor modes. All four statuses saved to the correct cell in Markdown. A stale selection after switching notes was rejected.
- With Rich Text open, a habit update immediately after editing a reflection saved both changes, updated the monthly scorecard, preserved the tracker metadata, and returned to Rich Text.
- Strict TypeScript checking, all 33 automated tests, and the production JPL build passed.

## Version 1.0.0

Tested December 3, 2026, with Joplin Desktop 3.7.24 on macOS and Node.js 24.22.0. The desktop checks ran against a disposable Joplin development profile containing synthetic notes. The release archive was accepted by Joplin’s Install from file service and loaded on restart. The primary profile was outside the test.

## Automated results

- `npm run check` passed strict TypeScript checking.
- `npm test` passed all 29 tests. Coverage includes date arithmetic, invalid and legacy Markdown, guarded editor writes, scheduling, changed historical snapshots, weighted scoring, missing data, duplicate and conflict selection, and streaks across calendar boundaries. The large-data test aggregates 32 habits across 24 months.
- `npm ci --offline` succeeded with the populated npm cache. The production build packaged the main entry point, the CodeMirror content script, local UI assets, manifest, and MIT license.

## Desktop checks

| Scenario | Result |
| --- | --- |
| Packaged plugin startup | Joplin’s file installer accepted the JPL, and Joplin extracted it and registered the plugin in the isolated profile |
| Monthly generator | Created December 2026 with the intended notebook, title, starter habits, and 31 date rows. The duplicate prompt opened the existing tracker |
| Interactive table | Rendered all dropdowns, applied all four statuses, highlighted today, and moved between rows with Alt+Down |
| Persistence and scorecard | Updated the Markdown cells and scorecard together. The saved statuses and custom snapshot reopened after restarting Joplin |
| Custom habits and historical snapshots | Added a scheduled habit, saved a custom template, and renamed a habit without rewriting the month. The explicit snapshot update kept all 31 daily rows intact |
| Annual dashboard and trends | Aggregated November and December notes and displayed monthly and per-habit results |
| Month comparison | Matched November 1–3 against December 1–3 and showed percentage-point changes |
| Migration | Converted a legacy February 2024 note, retained its HTML-wrapped entry and reflection, added leap day, and safely skipped a second conversion |
| Theme compatibility | Inspected the interactive control in Joplin’s light and dark themes |
| Markdown export | Joplin’s exporter retained tracker metadata, status rows, and reflections |
| Disabled plugin | Joplin reopened the note and rendered its standard habit table and reflections after disabling the plugin and restarting |

## Additional acceptance checks

Verify compatibility on Windows, Linux, later Joplin versions, and in a separate second profile synchronized via Joplin Server. In the second-profile test, edit the same tracker on both clients before syncing and review the conflicting versions and dashboard selection. Interactive mobile behavior is unverified. The manifest declares desktop support.

Repeat the same profile, startup, and disable checks through the Settings → Plugins screen on additional desktop platforms. Use the sample notes to exercise generation, conversion, and comparison.
