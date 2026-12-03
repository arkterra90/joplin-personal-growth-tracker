# 0001. Keep growth data in Markdown and write through CodeMirror 6

Accepted December 3, 2026.

The tracker needs native interaction and editable offline records. The plugin stores each month in a Markdown note with versioned JSON in an HTML comment and stable habit IDs captured in a monthly snapshot. Daily states are ordinary emoji cells. The synchronized settings note supplies defaults for future months. Reporting is reconstructed from note content.

The desktop CodeMirror 6 editor provides an interactive table widget using the current note ID facet and document transactions. A cell update is one undoable transaction with its derived score changes. Confirmation-driven edits compare the note ID and exact editor contents. Managed sections carry content signatures to detect manual edits. Reflections are free text outside the managed ranges.

A Markdown renderer extension could decorate the rendered table, but reliably securing viewer actions against autosave and note switches would still require a live editor transaction. The rendered viewer therefore displays the portable Markdown table and scorecard. A supported Joplin panel hosts annual reporting and comparison. This keeps both interactive surfaces free of hosted resources and dependencies on internal renderer code.

The release targets Desktop 3.7.24 and newer. Preferences are local. Habit identity, goals, templates, statuses, and reflections use synchronized notes. Competing versions remain separate until the user reviews them. [Joplin CodeMirror 6 guide](https://joplinapp.org/help/api/tutorials/cm6_plugin/) · [Joplin source repository](https://github.com/laurent22/joplin)
