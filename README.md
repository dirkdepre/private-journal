# Private Journal (`dirkdepre.net` Brandguide)

Static frontend dashboards hosted on GitHub Pages (`dirkdepre/private-journal`) and embedded as full-page embeds on Google Sites (`https://sites.google.com/view/privatejournals`):

- **`lopen.html`** — Running Journal (shared `SportJournal` engine: filters, KPIs, monthly/cumulative/speed/distribution charts, activity heatmap, personal records, sortable paginated logbook, min+sec session modal).
- **`roeien.html`** — Rowing Journal (identical `SportJournal` engine configured for Concept2 rowing: split `/500m`, SPM, Watts).
- **`music.html`** — Music Explorer (`Epic 100` & `Mighty 100` lists with movement badges & bump chart, Song profile & rank evolution chart, Ultimate 100 & bubble zone, Artist rankings, List comparison, Evergreens).

## Architecture & Privacy
- Frontend styling follows the `dirkdepre.net` Ecosystem Brand Guide (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#F7F6F3`, `#245B63`, `#D4B062`).
- No personal data or credentials are stored in this repository. Data is loaded at runtime from the Google Apps Script API (`js/api.js`), gated by a local device access code (`localStorage`).
