# Personal Growth Tracker development

Build a production-quality Joplin Desktop plugin that keeps habit records, standards, goals, templates, and reflections in ordinary, portable Markdown notes. Follow `project.md` for product requirements.

- Use the official Joplin scaffold and supported APIs. Keep the CodeMirror 6 integration compatible with the declared minimum desktop version and verify changes in an isolated profile.
- Keep scoring and parsing independent of Joplin. Reuse stable habit IDs, preserve monthly snapshots, and treat caches as disposable.
- Edit existing note bodies through live editor transactions. Validate the active note ID and current state. Scope patches to the selected cell, tracker data, or explicitly managed Markdown. Refuse ambiguous or malformed content and surface sync conflicts for review.
- Keep the runtime offline. Escape untrusted Markdown and fields before rendering them in webviews. Use accessible, theme-aware UI with local assets.
- Use strict TypeScript, readable names, and small modules with clear responsibilities. Add targeted regression tests for changes to parsing, calculations, and data safety.
- Run `npm run check`, `npm test`, and `npm run dist`. Verify the archive contents and record the actual isolated-profile acceptance results. Update the changelog and manifest consistently and deliver the installable `publish/com.jk.personalgrowthtracker.jpl`.
