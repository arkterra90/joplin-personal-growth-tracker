# Project: Personal Growth Tracker for Joplin

## 1. Project Mission

Build a production-quality, open-source Joplin plugin called **Personal Growth Tracker**.

The plugin should transform Joplin into a comprehensive personal growth, habit tracking, reflection, and accountability system while maintaining Joplin's core philosophy of portable, locally owned Markdown notes.

The plugin should feel like a native extension of Joplin, not an external application embedded inside it.

Develop this as a complete version 1.0 release, not merely a proof of concept.

## 2. Project Information

- **Name:** Personal Growth Tracker
- **Plugin ID:** com.jk.personalgrowthtracker
- **Version:** 1.0.0
- **License:** MIT
- **Language:** TypeScript
- **Primary platform:** Joplin Desktop
- **Primary development environment:** macOS
- **Editor:** CodeMirror 6
- **Distribution:** Installable .jpl package

Use the official Joplin plugin generator and supported Joplin Plugin APIs.

Consult current official documentation before making architectural decisions:

- https://joplinapp.org/help/api/get_started/plugins/
- https://joplinapp.org/help/api/tutorials/cm6_plugin/
- https://joplinapp.org/api/references/plugin_api/
- https://github.com/laurent22/joplin

Do not assume that older Joplin API examples are compatible with current releases.

## 3. Non-Negotiable Architecture Principles

### Markdown First

Markdown must be the single source of truth for all personal growth data.

All habit records, monthly reflections, goals, and historical information must remain accessible as ordinary Markdown notes.

If the plugin is disabled or uninstalled, the user's notes must remain fully readable and manually editable.

### Local First

- No external server requirements.
- No cloud service dependencies.
- No external accounts.
- No subscriptions.
- No telemetry.
- No external analytics.
- No transmission of personal information.

The plugin must work offline.

### Joplin Sync Compatibility

All user data must synchronize using Joplin's existing synchronization system, including self-hosted Joplin Server.

Avoid storing essential user data exclusively in:

- Plugin-local databases.
- Browser local storage.
- Temporary files.
- Unsynchronized plugin settings.

Temporary caches are acceptable if they can be reconstructed entirely from Markdown notes.

### Data Safety

Never overwrite unrelated note content.

Use supported editor transactions whenever possible.

Account for:

- Unsaved editor changes.
- Switching between notes.
- Multiple tracker notes.
- Concurrent edits.
- Synchronization conflicts.
- Unexpected Markdown formatting.
- Invalid or incomplete tracker data.

Prevent race conditions and accidental note truncation.

Do not silently resolve conflicting historical habit records.

### Compatibility

Provide full functionality for supported Joplin Desktop versions using CodeMirror 6.

Maintain readable Markdown fallback behavior on mobile, CLI, older editors, and installations without the plugin.

Investigate mobile plugin support, but do not claim interactive mobile compatibility unless verified.

## 4. Version 1.0 Launch Essentials

All six features below are required for the initial release.

1. Interactive daily habit tracking.
2. Automatic monthly scorecards and statistics.
3. Monthly growth tracker generation.
4. Customizable habits, standards, and goals.
5. Annual growth dashboard.
6. Month-over-month performance comparisons.

Do not postpone any of these six features to a future release.

## 5. Default Habit Configuration

Provide the following starter habits:

| Habit | Standard | Goal |
|---|---|---|
| Quiet Time | 20 minutes of Scripture and prayer | 90% |
| Up by 5 AM | Out of bed by 5:00 AM | 90% |
| Sleep | At least eight hours of sleep | 90% |
| Reading for Growth | At least 10 pages of intentional reading | 90% |
| Water | At least 64 ounces of water | 90% |

For the default Sleep habit, more than seven but less than eight hours qualifies as partial completion.

These are starter habits, not hardcoded requirements.

Users must be able to customize every habit.

## 6. Interactive Daily Habit Tracker

Recognize Markdown habit tracker tables associated with the Personal Growth Tracker plugin.

Support importing existing tables located beneath a heading named "Daily Habit Tracker", including headings with emoji prefixes.

Example:

| Day | Quiet Time | 5 AM | Sleep | Reading | Water |
|---|---|---|---|---|---|
| 01 | 🟩 | 🟩 | 🟥 | 🟩 | 🟩 |
| 02 | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| 03 | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Total | — | — | — | — | — |
| Percent | — | — | — | — | — |

The table must support any valid month and year and a configurable number of habits.

### Habit Statuses

Every habit entry must support four states:

| Symbol | Status | Score |
|---|---|---|
| ⬜ | Unrecorded | Excluded |
| 🟩 | Completed | 1.0 |
| 🟥 | Missed | 0.0 |
| 🟨 | Partial | 0.5 |

### Interactive Behavior

Each habit cell should become an interactive control.

Clicking a cell opens a compact dropdown containing:

- ⬜ Unrecorded
- 🟩 Completed
- 🟥 Missed
- 🟨 Partial

Selecting an option must:

1. Immediately update the displayed status.
2. Persist the corresponding Markdown change.
3. Recalculate dependent statistics.
4. Update the monthly scorecard.
5. Refresh any relevant dashboard data.

Investigate the supported implementation options for Markdown renderer content scripts and CodeMirror 6 extensions.

Prioritize reliable persistence and editor safety over cosmetic implementation details.

Additional usability requirements:

- Highlight the current day.
- Support keyboard navigation.
- Provide accessible text labels.
- Support light and dark themes.
- Keep rows compact.
- Support horizontal scrolling when many habits are configured.
- Make interactive controls visually consistent with Joplin.
- Preserve plain Markdown rendering when the plugin is unavailable.

Support importing legacy emoji cells wrapped in HTML span tags, as well as blank habit cells. Interpret blank cells as unrecorded.

## 7. Automatic Monthly Scorecard

Automatically maintain a monthly scorecard.

Example:

| Habit | Goal | Actual | Completion |
|---|---|---|---|
| Quiet Time | 90% | 18/20 | 90% |
| Up by 5 AM | 90% | 16/20 | 80% |
| Sleep | 90% | 17/20 | 85% |
| Reading for Growth | 90% | 19/20 | 95% |
| Water | 90% | 20/20 | 100% |

Calculate:

- Recorded days.
- Completed days.
- Partially completed days.
- Missed days.
- Unrecorded days.
- Weighted habit totals.
- Individual habit completion percentages.
- Overall completion percentage.
- Progress toward goals.
- Perfect days.
- Longest perfect-day streak.
- Current perfect-day streak.
- Individual habit streaks.
- Remaining days in the month.
- Number of habits meeting their goals.

### Calculation Rules

Completed entries earn one point.

Partial entries earn one-half point by default.

Missed entries earn zero points.

Unrecorded entries are excluded from the recorded completion calculation.

Individual habit completion:

Weighted points divided by recorded entries, multiplied by 100.

Overall completion:

Total weighted points across all applicable recorded entries divided by the total number of applicable recorded entries, multiplied by 100.

A perfect day requires every active habit for that day to be fully completed.

Partial, missed, and unrecorded entries cannot count toward a perfect day.

An applicable unrecorded or missed day interrupts a perfect-day streak. Future dates must not interrupt a current streak.

Show a separate recording coverage metric so users cannot confuse high completion percentages with consistent tracking.

For example:

- Completion: 90%
- Recording coverage: 80%

Support configurable partial-credit weighting.

Document every calculation and ensure calculations are consistent throughout the application.

Distinguish between performance against recorded days and performance against all applicable days.

For months with no recorded data, display an em dash or "No data" rather than misleading zero-percent results.

## 8. Customizable Habits and Goals

Create a habit management interface.

Allow users to:

- Add habits.
- Rename habits.
- Reorder habits.
- Archive habits.
- Set habit descriptions.
- Define completion standards.
- Define partial completion standards.
- Set individual completion goals.
- Configure partial-credit weighting.
- Select habit colors where appropriate.
- Configure applicable days of the week.
- Temporarily deactivate habits.

Example custom habit:

- Name: Exercise
- Standard: At least 30 minutes of intentional exercise.
- Partial standard: 15–29 minutes.
- Goal: 80%.
- Partial credit: 0.5.
- Schedule: Monday through Friday.

Non-applicable days must be visually distinguishable from unrecorded days and excluded from all applicable calculations.

### Habit Identity and History

Give each habit a stable identifier that persists independently of its display name.

Renaming a habit must not destroy its historical reporting continuity.

Archiving a habit must preserve previous records.

Adding a habit must not retroactively penalize previous months.

Changing a goal must not silently rewrite historical monthly goals.

Each monthly tracker should retain a snapshot of the habit configuration and goals applicable to that month.

Allow users to apply updated settings to future trackers or explicitly update an existing month.

Store synchronized habit configuration in Markdown-compatible data, such as a dedicated settings note or portable tracker metadata.

Document the chosen storage format.

## 9. Monthly Tracker Generator

Add a command named:

**Create Monthly Growth Tracker**

Expose it through appropriate Joplin menus and the command palette.

The generator should allow users to select:

- Year.
- Month.
- Destination notebook.
- Tracker title.
- Active habits.
- Individual habit goals.
- Template preferences.

Default note title:

December 2026 | Personal Growth Tracker

Generate the correct number of days for the selected month.

Support leap years.

Prevent accidental creation of duplicate trackers for the same month. If a matching tracker exists, allow the user to open it or intentionally create another tracker.

### Monthly Note Template

Generate the following structure:

# Month Year | Personal Growth Tracker

> Success is the product of small disciplines practiced consistently.

## 🎯 Monthly Direction

**Theme of the Month:**

**Who am I intentionally becoming this month?**

**What would make this month a success?**

**What is my greatest obstacle to consistency?**

---

## 📊 Monthly Scorecard

Automatically generated habit scorecard.

**Overall Completion:**

**Recording Coverage:**

**Perfect Days:**

**Longest Perfect Day Streak:**

**Current Perfect Day Streak:**

---

## 📖 Habit Standards

Automatically generate the standards for all active habits, including partial-completion standards where configured.

---

## 📅 Daily Habit Tracker

🟩 Completed | 🟥 Missed | 🟨 Partial | ⬜ Unrecorded

Generate an interactive daily habit table with the correct dates and active habits.

Include Total and Percent rows.

---

## ✍️ One Sentence a Day

*If I could remember only one thing about today, what would it be?*

Generate a Markdown table containing one reflection field for each day of the month.

---

## 🔄 Weekly Checkpoints

Generate seven-day review periods covering the entire month.

Each checkpoint should contain:

- **Biggest win:**
- **What disrupted my habits?**
- **One adjustment for next week:**

Include a final partial-week checkpoint when required to cover every day.

---

## 💡 Other Thoughts & Reflections

*Ideas, convictions, discoveries, observations and lessons worth remembering.*

---

## 🏁 End-of-Month Review

### Celebrate

**What were my three greatest wins?**

### Evaluate

**Which habit was my strongest?**

**Which habit was my weakest?**

**What patterns did I discover?**

**Where did I grow as a person?**

### Adjust

**What do I need to START doing?**

**What do I need to STOP doing?**

**What do I need to CONTINUE doing?**

### Remember

**What was the most significant moment of this month?**

**What am I most grateful for?**

**What is my primary focus for next month?**

### Overall Monthly Assessment

**Personal Growth Score:** ___ / 10

**Discipline Score:** ___ / 10

**Month in One Sentence:**

### Template Management

Allow users to customize the monthly note template without modifying plugin source code.

Separate automatically managed sections from manually authored reflection sections.

Never regenerate or overwrite existing reflections when recalculating statistics.

Support restoring the default template.

## 10. Annual Growth Dashboard

Add a command named:

**Open Annual Growth Dashboard**

Create a dashboard aggregating monthly tracker notes for a selected calendar year.

The dashboard must automatically discover compatible monthly tracker notes through the supported Joplin data APIs.

Use stable tracker metadata and habit identifiers rather than relying solely on note titles.

Allow users to navigate between years.

### Annual Summary

Display:

- Year-to-date overall completion.
- Year-to-date recording coverage.
- Total perfect days.
- Longest perfect-day streak.
- Total completed habit entries.
- Total partial habit entries.
- Total missed habit entries.
- Strongest habit.
- Weakest habit.
- Strongest month.
- Number of months tracked.
- Number of habits meeting their annual goals.

### Annual Habit Performance

Display a table containing:

| Habit | Goal | YTD Completion | Perfect Entries | Current Streak | Best Streak |
|---|---|---|---|---|---|

Include an annual summary for both active and archived habits.

### Monthly Performance

Display a January-through-December performance chart.

Include:

- Monthly completion.
- Monthly recording coverage.
- Monthly perfect-day count.
- Goal attainment.
- Missing months.

Months without trackers or recorded data must appear as missing data, not zero-percent performance.

### Annual Habit Trends

Allow users to select an individual habit and view its performance across the year.

Show:

- Monthly completion percentages.
- Monthly goal targets.
- Changes in performance.
- Best-performing month.
- Lowest-performing month.

### Navigation

Make individual months clickable so the user can open the corresponding monthly note.

Where practical, allow the user to generate missing monthly trackers directly from the dashboard.

### Annual Dashboard Architecture

The dashboard may be implemented using a supported Joplin panel, dialog, or another officially supported interface.

It must derive its statistics from the underlying Markdown notes.

Do not create a separate authoritative database of annual results.

Any caching must be disposable and reconstructable.

Consider providing a command to generate a portable annual Markdown summary.

## 11. Month-over-Month Comparisons

Create a dedicated comparison interface within the annual dashboard.

Allow users to select two months.

Default to the current month and the previous month when both exist.

Example:

| Habit | Previous Month | Current Month | Change |
|---|---|---|---|
| Quiet Time | 85% | 92% | +7 pp |
| Up by 5 AM | 78% | 86% | +8 pp |
| Sleep | 91% | 82% | -9 pp |
| Reading | 70% | 90% | +20 pp |
| Water | 88% | 94% | +6 pp |

Express differences between completion rates in percentage points.

Use appropriate visual indicators:

- Green for improvement.
- Red for decline.
- Neutral for no change.

Do not rely exclusively on color to communicate meaning.

Calculate:

- Overall performance change.
- Individual habit performance change.
- Recording coverage change.
- Perfect-day rate change.
- Goal attainment change.
- Most improved habit.
- Largest decline.

### Comparison Integrity

Match habits using stable identifiers.

Handle:

- Renamed habits.
- Archived habits.
- Newly introduced habits.
- Different numbers of days in each month.
- Changed habit goals.
- Changed habit schedules.
- Missing data.
- Incomplete months.

Provide a comparable-period option.

For example, compare December 1–12 against November 1–12 rather than comparing an incomplete December with the entirety of November.

Default to comparable elapsed periods when comparing an incomplete month with a completed month.

Clearly label the selected date ranges.

Do not present changes involving missing data as improvements or declines.

## 12. Plugin Settings

Expose appropriate configuration through Joplin's supported settings interface and a dedicated habit management interface.

Settings should include:

### General

- Default tracker notebook.
- Default monthly template.
- Default annual dashboard year.
- Week start preference.
- Date formatting.
- Show current-day highlighting.

### Habit Tracking

- Default habit completion goal.
- Default partial-credit weighting.
- Default applicable days.
- Dropdown interaction preferences.
- Show or hide streak information.
- Show or hide recording coverage.

### Dashboard

- Default comparison mode.
- Show archived habits.
- Show annual charts.
- Default annual goal display.
- Display precision.

Distinguish local UI preferences from essential synchronized user data.

## 13. Existing Note Import and Migration

Support existing Personal Growth Tracker notes that were created without the plugin.

Recognize headings including:

- Monthly Scorecard
- Habit Standards
- Daily Habit Tracker
- One Sentence a Day

Recognize common variants containing emoji prefixes.

Parse existing habit tracker tables and preserve recorded values.

Handle:

- Markdown alignment markers.
- Extra whitespace.
- HTML span wrappers.
- Blank cells.
- Existing totals.
- Existing percentages.
- Missing scorecard entries.
- Different habit names.
- Different table sizes.
- CRLF and LF line endings.

Add a command named:

**Convert Existing Note to Growth Tracker**

Before migration, provide a preview or summary of the proposed changes.

Preserve the original note content and reflections.

If stable habit identifiers cannot be matched confidently across historical notes, allow the user to map the habits explicitly.

Do not silently merge ambiguous habits.

Migration must be idempotent.

Running it twice must not duplicate metadata, tables, or note sections.

## 14. User Interface and Design

The plugin should have a professional, minimal interface that feels consistent with Joplin.

Design principles:

- Compact.
- Functional.
- Readable.
- Responsive.
- Accessible.
- Light and dark mode compatible.
- No unnecessary decoration.
- No excessive animations.
- No externally hosted fonts or assets.

Use familiar interface patterns.

The daily tracker should prioritize rapid interaction.

The annual dashboard should prioritize understanding trends and identifying areas for improvement.

Use accessible labels, keyboard navigation, sufficient contrast, and clear empty states.

Charts must resize correctly within Joplin panels.

Avoid unnecessary dependencies and large JavaScript bundles.

## 15. Suggested Project Structure

Use the official plugin generator and adapt this structure where appropriate:

    joplin-personal-growth-tracker/
    ├── src/
    │   ├── index.ts
    │   ├── manifest.json
    │   ├── commands/
    │   ├── models/
    │   ├── parser/
    │   ├── storage/
    │   ├── calculations/
    │   ├── editor/
    │   ├── renderer/
    │   ├── dashboard/
    │   ├── migration/
    │   ├── settings/
    │   ├── templates/
    │   ├── styles/
    │   └── utils/
    ├── tests/
    │   ├── unit/
    │   ├── integration/
    │   └── fixtures/
    ├── docs/
    ├── package.json
    ├── README.md
    ├── CHANGELOG.md
    ├── LICENSE
    └── AGENTS.md

Do not force this exact structure if the official generator or current Joplin APIs require a different organization.

Keep calculation logic independent of the interface and Joplin APIs so it can be thoroughly unit tested.

## 16. Testing Requirements

Write automated tests covering all core functionality.

### Markdown Parsing

- Valid habit tables.
- Invalid habit tables.
- HTML-wrapped emoji.
- Blank habit cells.
- Custom habit names.
- Escaped Markdown characters.
- Multiple tables in one note.
- Preservation of unrelated content.
- Stable metadata.
- Import idempotency.

### Date Handling

- 28-day February.
- Leap-year February.
- 30-day months.
- 31-day months.
- Year transitions.
- Future dates.
- Missing days.
- Non-applicable days.
- Local calendar dates without UTC conversion errors.

### Calculations

- Fully completed habits.
- Fully missed habits.
- Partial completion.
- Custom partial-credit weighting.
- Unrecorded entries.
- Recording coverage.
- Perfect days.
- Current streaks.
- Longest streaks.
- Streaks across month and year boundaries.
- Individual habit goals.
- Weighted annual completion.
- Missing months.

Annual completion must be calculated from the underlying applicable recorded entries, not a simple average of monthly percentages.

### Habit Management

- Adding habits.
- Renaming habits.
- Archiving habits.
- Reordering habits.
- Changing goals.
- Changing schedules.
- Historical configuration snapshots.
- Stable identity across months.

### Comparisons

- Complete month versus complete month.
- Partial month versus complete month.
- Comparable elapsed periods.
- Missing months.
- Missing habits.
- Renamed habits.
- Archived habits.
- Changed goals.
- Changed schedules.

### Data Safety

- Rapid repeated status changes.
- Switching notes during an update.
- Unsaved editor changes.
- Sync conflicts.
- Unexpected note formatting.
- Malformed tracker metadata.
- Duplicate monthly trackers.
- Plugin restart.
- Recovery from an interrupted update.

### Manual Acceptance Testing

Test the compiled plugin inside an isolated Joplin development profile.

Verify:

1. Plugin installation.
2. Monthly tracker creation.
3. Interactive dropdown rendering.
4. All four habit statuses.
5. Persistence after reopening a note.
6. Persistence after restarting Joplin.
7. Automatic scorecard recalculation.
8. Custom habit creation.
9. Historical habit configuration preservation.
10. Annual dashboard aggregation.
11. Month-over-month comparisons.
12. Existing note migration.
13. Light and dark themes.
14. Markdown export compatibility.
15. Behavior when the plugin is disabled.

Do not claim manual tests passed unless they were actually performed.

If a Joplin runtime is unavailable, document the blocker and provide a precise manual test checklist.

## 17. Security and Reliability

Treat Markdown content as untrusted input.

Sanitize generated HTML.

Do not execute arbitrary JavaScript embedded in notes.

Avoid unsafe dynamic code execution.

Validate all messages between content scripts, dashboard interfaces, and the main plugin process.

Validate note identifiers, habit identifiers, dates, and requested status changes.

Restrict updates to the intended tracker note and table cell.

Re-read or validate the latest note state before applying updates.

Use minimal dependencies.

Document security considerations.

## 18. Performance Requirements

The plugin should remain responsive when the user has:

- Multiple years of tracker notes.
- More than 20 habits.
- Thousands of historical habit entries.
- Large personal notebooks.

Avoid scanning the entire Joplin database every time a habit cell changes.

Use appropriate pagination and caching.

Invalidate cached statistics when relevant notes change.

Rebuild caches when necessary.

Avoid unnecessary writes to notes.

Do not recalculate unrelated monthly notes after an individual habit update.

## 19. Development Workflow

Work autonomously through the following milestones.

### Milestone 1: Architecture and Scaffolding

- Inspect the development environment.
- Review current official Joplin documentation.
- Initialize the official plugin scaffold.
- Confirm supported APIs and editor compatibility.
- Establish the Markdown metadata format.
- Establish the testing framework.
- Write an architectural decision record.

### Milestone 2: Data Model and Calculation Engine

- Implement stable habit identifiers.
- Implement monthly tracker metadata.
- Implement Markdown parsing.
- Implement score calculations.
- Implement streak calculations.
- Implement automated tests.

### Milestone 3: Interactive Habit Tracking

- Implement dropdown controls.
- Implement safe Markdown updates.
- Implement automatic scorecard updates.
- Implement current-day highlighting.
- Verify persistence.

### Milestone 4: Habit Management and Templates

- Implement customizable habits.
- Implement individual goals.
- Implement habit schedules.
- Implement historical snapshots.
- Implement monthly tracker generation.
- Implement template customization.
- Implement legacy note migration.

### Milestone 5: Annual Dashboard and Comparisons

- Implement tracker discovery.
- Implement annual aggregation.
- Implement annual charts.
- Implement individual habit trends.
- Implement month-over-month comparisons.
- Implement comparable-period reporting.
- Implement note navigation.

### Milestone 6: Quality Assurance

- Run automated tests.
- Review the source code for data-loss risks.
- Verify calculation accuracy.
- Review accessibility.
- Review performance.
- Test inside Joplin where possible.
- Fix identified defects.

### Milestone 7: Release

- Build the production plugin.
- Generate the installable .jpl package.
- Write installation instructions.
- Write user documentation.
- Write developer documentation.
- Document verified compatibility and limitations.
- Finalize the changelog.
- Prepare the version 1.0.0 release.

Do not stop after generating a project plan.

Proceed with implementation, testing, and packaging within the available environment.

Make reasonable technical decisions independently and document them.

Ask for clarification only when a decision genuinely cannot be made safely or would require authorization.

## 20. Required Documentation

### README.md

Include:

- Project overview.
- Features.
- Installation.
- Quick start.
- Habit customization.
- Monthly tracker creation.
- Annual dashboard.
- Month-over-month comparisons.
- Existing note migration.
- Scoring rules.
- Compatibility.
- Troubleshooting.
- Screenshots where actually available.
- Known limitations.

### Developer Documentation

Document:

- Architecture.
- Data model.
- Markdown metadata format.
- Joplin API usage.
- Editor integration.
- Dashboard architecture.
- Calculation formulas.
- Testing.
- Build process.
- Release process.

### AGENTS.md

Create persistent development instructions for future Codex sessions.

Include:

- Project mission.
- Architectural constraints.
- Markdown-first philosophy.
- Data safety requirements.
- Coding standards.
- Testing commands.
- Build commands.
- Release requirements.

### CHANGELOG.md

Maintain a clear record of changes.

### LICENSE

Include the MIT license.

## 21. Final Deliverables

Provide:

- Complete plugin source code.
- Working version 1.0.0.
- Installable .jpl package.
- Automated test suite.
- Default monthly tracker template.
- Sample monthly tracker notes.
- Sample historical data for dashboard testing.
- User documentation.
- Developer documentation.
- Architecture decision records.
- AGENTS.md.
- README.md.
- CHANGELOG.md.
- MIT license.

The release package must be installable through Joplin's standard "Install from file" plugin functionality.

## 22. Definition of Done

Version 1.0 is complete only when:

- All six launch essentials are implemented.
- Habit dropdowns persist their values in Markdown.
- Scorecards calculate correctly.
- Users can customize habits and goals.
- Monthly trackers can be generated.
- Historical habit data is preserved.
- Annual dashboards aggregate monthly notes.
- Month-over-month comparisons work.
- Existing tracker notes can be migrated.
- Automated tests pass.
- A production build succeeds.
- An installable .jpl package is generated.
- Documentation is complete.
- Verified behavior and unverified compatibility are clearly distinguished.

## 23. Final Implementation Report

When implementation is complete, report:

1. Features implemented.
2. Architectural decisions.
3. Tests executed.
4. Test results.
5. Build results.
6. Known limitations.
7. Remaining risks.
8. Installation instructions.
9. Exact path to the generated .jpl package.
10. Recommended next development steps.

Do not fabricate test results or claim functionality that has not been implemented.

Begin by examining the available development environment and initializing the project. Then proceed through the implementation milestones.