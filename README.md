# Private Journal (`dirkdepre.net` Brandguide)

Static frontend dashboards hosted on GitHub Pages (`dirkdepre/private-journal`) and embedded as full-page embeds on Google Sites (`https://sites.google.com/view/privatejournals`):

- **`lopen.html`** — Running Journal (shared `SportJournal` engine: filters, KPIs, monthly/cumulative/speed/distribution charts, activity heatmap, personal records, sortable paginated logbook, min+sec session modal).
- **`roeien.html`** — Rowing Journal (identical `SportJournal` engine configured for Concept2 rowing: split `/500m`, SPM, Watts).
- **`music.html`** — Music Explorer (`Epic 100` & `Mighty 100` lists with movement badges & bump chart, Song profile & rank evolution chart, Ultimate 100 & bubble zone, Artist rankings, List comparison, Evergreens) + **`Lijst maken`** (List Creator met live zoekfunctie in alle 5.735 nummers, directe `#`-positietoekenning, omhoog/omlaag, Kandidaten-backlog, vorige-editie vergelijking en auto-draft) + **`Beheer & Sync`** (Apple Music `.xml`/`.txt` & Spotify/YouTube URL import, iTunes `Album & Jaar aanvullen`, veilige `Duplicaten samenvoegen`, `Koppelingen`) + 1-klik **Spotify** & **YouTube Music** playlist-export.
- **`gerechten.html`** — Gerechten Journal (live uit Google Doc `Gerechten Journal`: **Mijn eigen 2-sterren menu** met side-by-side Tekening ↔ Foto vergelijking & Lightbox, **À la carte** met zoek- en gangfilters, **Menukaart**, **Alle gerechten**, afvinkbare ingrediënten & mise en place en A4-afdrukweergave).

## Architecture & Privacy
- Frontend styling follows the `dirkdepre.net` Ecosystem Brand Guide (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#F7F6F3`, `#245B63`, `#D4B062`).
- No personal data or credentials are stored in this repository. Data is loaded at runtime from the Google Apps Script API (`js/api.js`), gated by a local device access code (`localStorage`).
