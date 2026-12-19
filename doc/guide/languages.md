# Languages

This page is written in English, which is the source language of every page of this documentation. A Spanish locale (`/es/`) carries a full translation of this guide: every guide page has a Spanish counterpart under `/es/guide/` (see its sidebar), and each translated page links back to its English source. The generated reference pages also have Spanish counterparts under `/es/reference/` (same generator, `npm run docs:reference`, with per-string fallback to the English source where no translation is mapped yet).

The extension follows VS Code's display language. Text in the preview chrome, in the panels and in the manifest is looked up in a catalogue keyed by the English text, and any string without a translation stays in English, one string at a time. Spanish, French, German and Brazilian Portuguese ship with translations of the viewer's menus, panels, tooltips and command titles. Long explanatory tooltips and technical identifiers (formats, variable names, formulas) stay in English where no translation exists, and any missing string falls back to English. Further languages are added by supplying a table in `src/parser/i18n/locales/` (and a `package.nls.<locale>.json` for the manifest).

No further complete documentation locales are planned for now: Spanish is the one full translation, machine-checked for translation status and English-source links on every guide and reference page. Additional UI locales can ship independently without advertising a translated guide, and corrections from native Spanish readers are welcome as ordinary documentation edits.

Machine-facing text is never translated: MCP tool and parameter names, recipe and sidecar formats, `.mdpa` keywords, and the headers and values of exported CSV and XLSX files. Numbers in exported files always use a decimal point.

To check how a layout copes with longer text, set the display language to the pseudo-locale `qps-ploc`, which brackets and lengthens every string.
