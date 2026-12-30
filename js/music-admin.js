/* Private Journal · Music Beheer & Sync (Apple Music, Metadata, Merge, Spotify & YouTube Music) */
(function () {
  const { esc } = Fmt;
  const $ = (id) => document.getElementById(id);
  const APPS_SCRIPT_EDITOR_URL = 'https://script.google.com/home/projects/1t2XHALcnE1-N1gIcjI_a_7alSkjtRPBdyBsAMgLhk17o2IRbYPAtpQVU/edit';

  const ST = {
    sub: 'import',
    src: 'apple',
    impFilter: 'all',
    impName: '',
    impSrcLabel: '',
    impRows: [],
    impBusy: false,
    extBusy: false,
    extLog: '',
    extTzTopOnly: false,
    extTzAddNew: true,
    extTzSyncTab: true,
    extTzScope: 'missing',
    extPresetAddNew: true,
    metaScope: 'top100',
    metaSource: 'tijdloze',
    metaRows: [],
    metaLoaded: false,
    metaBusy: false,
    metaProgress: '',
    dupDismissed: new Set(),
    conns: null,
    toastTimer: null
  };

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(ST.toastTimer);
    ST.toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
  }

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isLiveVersion(title) {
    if (window.Tijdloze && window.Tijdloze.isLiveVersion) return window.Tijdloze.isLiveVersion(title);
    return /(\([^)]*\blive\b[^)]*\)|\[[^\]]*\blive\b[^\]]*\]|\s-\s*[^-]*\blive\b|\blive\s+(?:at|in|from|op|uit|on|version)\b|\bunplugged\b)/i.test(String(title || ''));
  }

  function fuzzyCore(s) {
    // Live-versies ((live), [live], - live, unplugged) worden NOOIT gestript zodat ze apart blijven van studio-albums.
    return norm(String(s || '')
      .replace(/^the\s+/i, '')
      .replace(/\s*[\(\[][^)\]]*(remaster|edit|version|mono|stereo|deluxe|bonus|anniversary|feat\.?|ft\.?)[^)\]]*[\)\]]/ig, '')
      .replace(/\s*-\s*\d{4}\s*remaster.*$/i, '')
      .replace(/\s*-\s*(remastered|radio edit|single version).*$/i, '')
    );
  }

  function buildCatalogIndex() {
    const songs = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.songs) || [];
    const exactMap = new Map();
    const fuzzyMap = new Map();
    songs.forEach(s => {
      const tag = isLiveVersion(s.s) ? '||LIVE' : '||STUDIO';
      const ek = norm(s.a) + '||' + norm(s.s) + tag;
      if (!exactMap.has(ek)) exactMap.set(ek, s);
      const fk = fuzzyCore(s.a) + '||' + fuzzyCore(s.s) + tag;
      if (fk !== '||' + tag && !fuzzyMap.has(fk)) fuzzyMap.set(fk, s);
    });
    return { songs, exactMap, fuzzyMap };
  }

  /* ---------- Apple Music .xml / .txt decoder & parser ---------- */
  async function decodeTextFile(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let encoding = 'utf-8';
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) encoding = 'utf-16le';
    else if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) encoding = 'utf-16be';
    let text = new TextDecoder(encoding).decode(buf);
    if (encoding === 'utf-8' && text.includes('\u0000')) {
      text = new TextDecoder('utf-16le').decode(buf);
    }
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return text;
  }

  function cleanCell(v) {
    let s = String(v == null ? '' : v).trim();
    if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
      s = s.slice(1, -1).replace(/""/g, '"').trim();
    }
    return s;
  }

  function parsePlistDict(dictEl) {
    const kids = Array.from(dictEl.children);
    const obj = {};
    for (let i = 0; i < kids.length - 1; i++) {
      if (kids[i].tagName === 'key') obj[kids[i].textContent] = kids[i + 1];
    }
    return obj;
  }

  function parseAppleMusicFile(fileName, text) {
    const raw = (text && text.charCodeAt(0) === 0xFEFF) ? text.slice(1) : String(text || '');
    const parsed = [];
    if (fileName.toLowerCase().endsWith('.xml') || raw.trim().startsWith('<?xml')) {
      const xml = new DOMParser().parseFromString(raw, 'application/xml');
      const dicts = xml.querySelectorAll('plist > dict > dict > dict');
      const byId = new Map();
      const ordered = [];
      dicts.forEach(d => {
        const obj = parsePlistDict(d);
        const name = obj.Name ? obj.Name.textContent.trim() : '';
        const artist = obj.Artist ? obj.Artist.textContent.trim() : '';
        if (!name || !artist) return;
        const track = {
          artist,
          song: name,
          album: obj.Album ? obj.Album.textContent.trim() : '',
          year: obj.Year ? obj.Year.textContent.trim() : ''
        };
        ordered.push(track);
        const tid = obj['Track ID'] ? obj['Track ID'].textContent.trim() : '';
        if (tid) byId.set(tid, track);
      });

      const rootDict = xml.querySelector('plist > dict');
      const rootMap = rootDict ? parsePlistDict(rootDict) : {};
      const playlistsEl = rootMap.Playlists;
      let usedPlaylistOrder = false;
      if (playlistsEl && playlistsEl.tagName === 'array') {
        const plDicts = Array.from(playlistsEl.children).filter(el => el.tagName === 'dict');
        for (const pl of plDicts) {
          const plMap = parsePlistDict(pl);
          const itemsEl = plMap['Playlist Items'];
          if (!itemsEl || itemsEl.tagName !== 'array') continue;
          const itemDicts = Array.from(itemsEl.children).filter(el => el.tagName === 'dict');
          if (!itemDicts.length) continue;
          itemDicts.forEach(it => {
            const itMap = parsePlistDict(it);
            const tid = itMap['Track ID'] ? itMap['Track ID'].textContent.trim() : '';
            const tr = tid ? byId.get(tid) : null;
            if (tr) parsed.push({ pos: parsed.length + 1, ...tr });
          });
          if (parsed.length) {
            usedPlaylistOrder = true;
            break;
          }
        }
      }
      if (!usedPlaylistOrder) {
        ordered.forEach(tr => parsed.push({ pos: parsed.length + 1, ...tr }));
      }
    } else {
      const lines = raw.split(/\r\n|\r|\n/).filter(l => l.trim());
      if (lines.length > 1) {
        const hdr = lines[0].split('\t').map(h => cleanCell(h).toLowerCase());
        const iName = hdr.findIndex(h => h === 'name' || h === 'naam' || h === 'titel' || h === 'title');
        const iArt = hdr.findIndex(h => h === 'artist' || h === 'artiest');
        const iAlb = hdr.findIndex(h => h === 'album');
        const iYr = hdr.findIndex(h => h === 'year' || h === 'jaar');
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split('\t');
          const song = iName >= 0 ? cleanCell(cols[iName]) : '';
          const artist = iArt >= 0 ? cleanCell(cols[iArt]) : '';
          if (song && artist) {
            parsed.push({
              pos: parsed.length + 1,
              artist,
              song,
              album: iAlb >= 0 ? cleanCell(cols[iAlb]) : '',
              year: iYr >= 0 ? cleanCell(cols[iYr]) : ''
            });
          }
        }
      }
    }
    return parsed;
  }

  async function readAndParseAppleMusicFile(file) {
    const text = await decodeTextFile(file);
    return parseAppleMusicFile(file.name, text);
  }

  function matchTrackInCatalog(track, index) {
    const { exactMap, fuzzyMap } = index || buildCatalogIndex();
    const tLive = isLiveVersion(track.song);
    const tag = tLive ? '||LIVE' : '||STUDIO';
    const ek = norm(track.artist) + '||' + norm(track.song) + tag;
    const exact = exactMap.get(ek);
    if (exact && isLiveVersion(exact.s) === tLive) return { type: 'exact', match: exact };
    const fk = fuzzyCore(track.artist) + '||' + fuzzyCore(track.song) + tag;
    const near = fuzzyMap.get(fk);
    if (near && isLiveVersion(near.s) === tLive) return { type: 'near', match: near };
    return { type: 'new', match: null };
  }

  function matchIncomingTracks(tracks, label, suggestedName) {
    const index = buildCatalogIndex();
    ST.impSrcLabel = label;
    ST.impName = suggestedName || label;
    ST.impFilter = 'all';
    ST.impRows = tracks.map((t, i) => {
      const m = matchTrackInCatalog(t, index);
      return {
        ...t,
        pos: t.pos || i + 1,
        type: m.type,
        match: m.match,
        choice: m.match ? 'link' : 'new'
      };
    });
    renderBeheer(ST.sub);
  }

  /* ---------- Duplicate detection ---------- */
  function detectDuplicates() {
    const songs = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.songs) || [];
    const groups = new Map();
    songs.forEach(s => {
      if (!s.row) return;
      const liveTag = isLiveVersion(s.s) ? '||LIVE' : '||STUDIO';
      const baseKey = fuzzyCore(s.a) + '||' + fuzzyCore(s.s);
      if (baseKey === '||') return;
      const key = baseKey + liveTag;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    });
    const pairs = [];
    groups.forEach(arr => {
      if (arr.length < 2) return;
      const sorted = [...arr].sort((x, y) => {
        const cx = Object.keys(x.x || {}).length;
        const cy = Object.keys(y.x || {}).length;
        if (cy !== cx) return cy - cx;
        const ax = x.al ? 1 : 0;
        const ay = y.al ? 1 : 0;
        if (ay !== ax) return ay - ax;
        return (x.row || 999999) - (y.row || 999999);
      });
      const keep = sorted[0];
      for (let i = 1; i < sorted.length; i++) {
        const drop = sorted[i];
        // Harde regel: merge NOOIT een (live)-versie met een studio/album-versie!
        if (isLiveVersion(keep.s) !== isLiveVersion(drop.s)) continue;
        const pid = `${keep.row}_${drop.row}`;
        if (ST.dupDismissed.has(pid)) continue;
        pairs.push({ id: pid, keep, drop });
      }
    });
    pairs.sort((a, b) => (Object.keys(b.keep.x || {}).length + Object.keys(b.drop.x || {}).length) - (Object.keys(a.keep.x || {}).length + Object.keys(a.drop.x || {}).length));
    return pairs;
  }

  function songChartsSummary(s) {
    const lists = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.lists) || [];
    return Object.entries(s.x || {})
      .map(([li, rk]) => ({ label: lists[li] ? lists[li].label : `Lijst ${li}`, rk, sort: lists[li] ? lists[li].sort : 0 }))
      .sort((a, b) => b.sort - a.sort)
      .slice(0, 6);
  }

  const EXT_TIJDLOZE_YEARS = [
    1987, 1988, 1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999,
    2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009,
    2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019,
    2020, 2021, 2022, 2023, 2024, 2025, 2026
  ].map(String);

  const EXT_PRESETS = [
    {
      id: 'willy1000',
      provider: 'hitdossier',
      batchSize: 1,
      title: 'Willy 1000',
      source: 'hitdossier-online.nl',
      series: 'Willy 1000',
      years: ['2022', '2023', '2024', '2025', '2026'],
      note: '1.000 nummers per jaar · telt mee in Ultimate Points, niet in Epic Points.'
    },
    {
      id: 'kink1500',
      provider: 'hitdossier',
      batchSize: 1,
      title: 'KINK 1500',
      source: 'hitdossier-online.nl',
      series: 'KINK 1500',
      years: ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'],
      note: '1.500 nummers per jaar (2012–2018 bestaan niet: Kink FM stopte in 2011 en herstartte in 2019).'
    },
    {
      id: 'rollingstone500',
      provider: 'hitdossier',
      batchSize: 1,
      title: 'Rolling Stone Top 500',
      source: 'hitdossier-online.nl',
      series: 'Rolling Stone 500',
      years: ['2004', '2010', '2021'],
      note: '500 nummers per editie (2024 staat nog niet op hitdossier-online.nl).'
    },
    {
      id: '100-op-1',
      provider: 'hitnoteringen',
      batchSize: 5,
      title: '100 op 1 (Radio 1)',
      source: 'hitnoteringen.be',
      series: '100 op 1',
      years: ['2002', '2003', '2004', '2005', '2006', '2007', '2008', '2009', '2010', '2011', '2012', '2013', '2014', '2015'],
      note: '14 edities · 100 nummers per jaar.'
    },
    {
      id: 'eigen-kweek',
      provider: 'hitnoteringen',
      batchSize: 6,
      title: 'Eigen Kweek',
      source: 'hitnoteringen.be',
      series: 'Eigen Kweek',
      years: ['2012', '2013', '2014', '2015', '2016', '2018'],
      note: '6 edities · 100 nummers per jaar.'
    },
    {
      id: 'belpop-100',
      provider: 'hitnoteringen',
      batchSize: 5,
      title: 'Belpop 100',
      source: 'hitnoteringen.be',
      series: 'Belpop 100',
      years: ['2002', '2003', '2004', '2005', '2006', '2007', '2008', '2009', '2010', '2011', '2012', '2013', '2014', '2015', '2016', '2017', '2018', '2019', '2021', '2022', '2023', '2024', '2025', '2026'],
      note: '24 edities (2020 niet op hitnoteringen.be) · 100 nummers per jaar.'
    },
    {
      id: 'classics-100-1000',
      provider: 'hitnoteringen',
      batchSize: 2,
      title: 'Classics 100 / 1000',
      source: 'hitnoteringen.be',
      series: 'Classics 100 / 1000',
      years: ['2012', '2013', '2014', '2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'],
      note: '15 edities · 100 tot 1.000 nummers per jaar.'
    },
    {
      id: 'de-lage-landenlijst',
      provider: 'hitnoteringen',
      batchSize: 5,
      title: 'De Lage Landenlijst',
      source: 'hitnoteringen.be',
      series: 'De Lage Landenlijst',
      years: ['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'],
      note: '11 edities · 100 nummers per jaar.'
    }
  ];

  function getExistingSeriesYears(seriesName) {
    const lists = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.lists) || [];
    const set = new Set();
    lists.forEach(l => {
      if (l.series === seriesName && l.edition) set.add(String(l.edition));
    });
    return set;
  }

  function renderExternalListsHtml() {
    const tzHave = getExistingSeriesYears('Tijdloze');
    const tzMissing = EXT_TIJDLOZE_YEARS.filter(y => !tzHave.has(y));
    const latestTz = EXT_TIJDLOZE_YEARS[EXT_TIJDLOZE_YEARS.length - 1];

    const presetCards = EXT_PRESETS.map(p => {
      const have = getExistingSeriesYears(p.series);
      const missing = p.years.filter(y => !have.has(y));
      return `
        <div class="ext-card">
          <div class="ext-card-head">
            <div>
              <h3>${esc(p.title)}</h3>
              <span class="mono" style="font-size:10px;">${esc(p.source)}</span>
            </div>
            <span class="badge ${missing.length === 0 ? 'ok' : 'up'}">${have.size} / ${p.years.length} in Sheet</span>
          </div>
          <p class="muted" style="margin:6px 0 10px;font-size:12.5px;">${esc(p.note)}</p>
          <div class="ext-year-pills">
            ${p.years.map(y => `<span class="badge ${have.has(y) ? 'ok' : ''}" style="font-size:10px;">${have.has(y) ? '✓ ' : ''}${y}</span>`).join('')}
          </div>
          <div class="ext-card-actions">
            <select class="select" data-ext-sel="${esc(p.id)}" style="font-size:12.5px;padding:6px 10px;">
              <option value="missing">Alle ontbrekende (${missing.length})</option>
              ${p.years.slice().reverse().map(y => `<option value="${y}">${y}${have.has(y) ? ' (bijwerken)' : ''}</option>`).join('')}
            </select>
            <button class="btn btn-sm" type="button" data-ext-run="${esc(p.id)}" ${ST.extBusy ? 'disabled' : ''}>Toevoegen</button>
          </div>
        </div>`;
    }).join('');

    return `
      <div class="ext-stack">
        <div class="ext-card">
          <div class="ext-card-head">
            <div>
              <h3>De Tijdloze (StuBru · 1987–2026)</h3>
              <span class="mono" style="font-size:10px;">tijdloze.rocks/data/tijdloze.tsv</span>
            </div>
            <span class="badge ${tzMissing.length === 0 ? 'ok' : 'up'}">${tzHave.size} / ${EXT_TIJDLOZE_YEARS.length} in Sheet</span>
          </div>
          <p class="muted" style="margin:6px 0 10px;font-size:13px;">Voegt elk Tijdloze-jaar toe als aparte kolom in <strong>Epic 100</strong> (bv. <span class="inline-code">2026 Tijdloze</span> — telt <strong>niet</strong> mee voor Epic Points). Live-versies blijven strikt apart van studio-albums.</p>
          <div class="ext-checks">
            <label><input type="checkbox" id="ext-tz-full" ${!ST.extTzTopOnly ? 'checked' : ''} /> Volledige Countdown (#1–#2026)</label>
            <label><input type="checkbox" id="ext-tz-new" ${ST.extTzAddNew ? 'checked' : ''} /> Ontbrekende nummers als nieuwe rijen toevoegen</label>
            <label><input type="checkbox" id="ext-tz-tab" ${ST.extTzSyncTab ? 'checked' : ''} /> Ook tabblad <em>Tijdloze StuBru</em> bijwerken t/m ${latestTz}</label>
          </div>
          <div class="ext-card-actions" style="margin-top:12px;">
            <select class="select" id="ext-tz-scope">
              <option value="missing" ${ST.extTzScope === 'missing' ? 'selected' : ''}>Alle ontbrekende jaren (${tzMissing.length})</option>
              <option value="all" ${ST.extTzScope === 'all' ? 'selected' : ''}>Alle 39 jaren (verversen)</option>
              ${EXT_TIJDLOZE_YEARS.slice().reverse().map(y => `<option value="${y}" ${ST.extTzScope === y ? 'selected' : ''}>Alleen ${y}${tzHave.has(y) ? ' (bijwerken)' : ''}</option>`).join('')}
            </select>
            <button class="btn" type="button" id="btn-ext-tz" ${ST.extBusy ? 'disabled' : ''}>${ST.extBusy ? 'Importeren…' : 'Importeer Tijdloze naar Sheet'}</button>
          </div>
        </div>

        <div class="ext-grid">
          ${presetCards}
        </div>

        <div class="ext-card">
          <div class="ext-card-head">
            <div>
              <h3>Vrije lijst-URL</h3>
              <span class="mono" style="font-size:10px;">hitdossier-online.nl of hitnoteringen.be (bv. toekomstige edities)</span>
            </div>
            <label style="font-size:12.5px;color:var(--muted);display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="ext-preset-new" ${ST.extPresetAddNew ? 'checked' : ''} style="accent-color:var(--dirk);" /> Nieuwe nummers toevoegen
            </label>
          </div>
          <div class="filters" style="width:100%;margin-top:8px;">
            <input class="input" id="in-hd-url" style="flex:2;min-width:220px;" type="url" placeholder="https://www.hitnoteringen.be/hitlijsten/... of https://www.hitdossier-online.nl/..." />
            <input class="input" id="in-hd-name" style="flex:1;min-width:160px;" type="text" placeholder="Kolomnaam (bv. 2027 Belpop 100)" />
            <button class="btn btn-ghost btn-sm" type="button" id="btn-hd-preview" ${ST.extBusy ? 'disabled' : ''}>Preview</button>
            <button class="btn btn-sm" type="button" id="btn-hd-commit" ${ST.extBusy ? 'disabled' : ''}>Direct toevoegen</button>
          </div>
        </div>

        ${ST.extLog ? `<div class="note-strip" id="ext-log">${esc(ST.extLog)}</div>` : ''}
      </div>
    `;
  }

  /* ---------- Render Subtabs ---------- */
  function renderImportHtml() {
    const exactN = ST.impRows.filter(r => r.type === 'exact').length;
    const nearN = ST.impRows.filter(r => r.type === 'near' && r.choice === 'link').length;
    const newN = ST.impRows.filter(r => r.type === 'new' || (r.type === 'near' && r.choice === 'new')).length;

    const visible = ST.impRows.filter(r => {
      if (ST.impFilter === 'all') return true;
      if (ST.impFilter === 'near') return r.type === 'near' && r.choice === 'link';
      if (ST.impFilter === 'new') return r.type === 'new' || (r.type === 'near' && r.choice === 'new');
      if (ST.impFilter === 'exact') return r.type === 'exact';
      return true;
    });

    return `
      <div class="card">
        <div class="sec-head" style="margin-bottom:12px;">
          <div>
            <h2>Nieuwe lijst importeren in Epic 100</h2>
            <p class="sec-lead">Sleep een Apple Music-export binnen, plak een playlist-URL, of voeg externe hitlijsten toe.</p>
          </div>
          <div class="pill-row">
            <button class="pill ${ST.src === 'apple' ? 'active' : ''}" type="button" data-src="apple">Apple Music (.xml / .txt)</button>
            <button class="pill ${ST.src === 'spotify' ? 'active' : ''}" type="button" data-src="spotify">Spotify URL</button>
            <button class="pill ${ST.src === 'youtube' ? 'active' : ''}" type="button" data-src="youtube">YouTube Music URL</button>
            <button class="pill ${ST.src === 'external' ? 'active' : ''}" type="button" data-src="external">Externe lijsten</button>
          </div>
        </div>

        <div id="src-apple" ${ST.src !== 'apple' ? 'hidden' : ''}>
          <div class="dropzone" id="dropzone" role="button" tabindex="0">
            <p class="dropzone-title">Sleep je Apple Music <span class="inline-code">.xml</span> of <span class="inline-code">.txt</span> export hierheen</p>
            <p class="dropzone-sub">Archief → Bibliotheek → Afspeellijst exporteren. Alles wordt direct in je browser geanalyseerd vóór opslaan.</p>
            <div class="dropzone-actions">
              <label class="btn btn-sm" style="cursor:pointer;">Kies bestand<input type="file" id="file-input" accept=".xml,.txt,.tsv" hidden /></label>
            </div>
          </div>
        </div>

        <div id="src-spotify" ${ST.src !== 'spotify' ? 'hidden' : ''}>
          <div class="filters" style="width:100%;">
            <input class="input" id="in-sp-url" style="flex:1;min-width:220px;" type="url" placeholder="https://open.spotify.com/playlist/..." />
            <button class="btn btn-spotify" type="button" id="btn-fetch-sp">Ophalen</button>
          </div>
          <p class="muted" style="margin:8px 0 0;">Zorg dat Spotify ingesteld staat onder <strong>Koppelingen</strong> (voor openbare lijsten volstaan Client ID &amp; Secret).</p>
        </div>

        <div id="src-youtube" ${ST.src !== 'youtube' ? 'hidden' : ''}>
          <div class="filters" style="width:100%;">
            <input class="input" id="in-yt-url" style="flex:1;min-width:220px;" type="url" placeholder="https://music.youtube.com/playlist?list=..." />
            <button class="btn btn-yt" type="button" id="btn-fetch-yt">Ophalen</button>
          </div>
          <p class="muted" style="margin:8px 0 0;">Gebruikt YouTube Data API v3 onder jouw Google-account.</p>
        </div>

        <div id="src-external" ${ST.src !== 'external' ? 'hidden' : ''}>
          ${renderExternalListsHtml()}
        </div>

        ${ST.impRows.length ? `
          <div class="target-bar">
            <div class="filters" style="gap:16px;">
              <div class="field-inline">
                <label for="target-col">Doelkolom in Epic 100</label>
                <input class="input" id="target-col" type="text" value="${esc(ST.impName)}" style="min-width:230px;" />
              </div>
              <span class="muted" style="max-width:290px;">Kolommen eindigend op <strong>Epic 100</strong> of <strong>Mighty 100</strong> tellen automatisch mee voor Epic Points.</span>
            </div>
            <button class="btn" type="button" id="btn-write-sheet" ${ST.impBusy ? 'disabled' : ''}>${ST.impBusy ? 'Schrijven naar Sheet…' : 'Schrijf naar Google Sheet (Epic 100)'}</button>
          </div>` : ''}
      </div>

      <div id="imp-banner" class="banner" hidden style="margin-top:16px;"></div>

      ${ST.impRows.length ? `
        <section class="sec grid-4" style="margin-top:18px;">
          <div class="kpi"><div class="kpi-label">Totaal nummers</div><div class="kpi-val accent">${ST.impRows.length}</div><div class="kpi-sub">${esc(ST.impSrcLabel)}</div></div>
          <div class="kpi"><div class="kpi-label">Exact gematcht</div><div class="kpi-val">${exactN}</div><div class="kpi-sub">Bestaande rij invullen</div></div>
          <div class="kpi"><div class="kpi-label">Bijna-matches</div><div class="kpi-val" style="color:#7A5C17;">${nearN}</div><div class="kpi-sub">Check gewenst</div></div>
          <div class="kpi"><div class="kpi-label">Nieuwe rijen</div><div class="kpi-val">${newN}</div><div class="kpi-sub">Met formules E–H</div></div>
        </section>

        <section class="sec">
          <div class="sec-head">
            <div><h2>Match-preview vóór opslaan</h2><p class="sec-lead">Controleer eventuele bijna-matches voordat we naar Google Sheets schrijven.</p></div>
            <div class="pill-row">
              <button class="pill ${ST.impFilter === 'all' ? 'active' : ''}" type="button" data-if="all">Alle (${ST.impRows.length})</button>
              <button class="pill ${ST.impFilter === 'near' ? 'active' : ''}" type="button" data-if="near">Check nodig (${nearN})</button>
              <button class="pill ${ST.impFilter === 'new' ? 'active' : ''}" type="button" data-if="new">Nieuw (${newN})</button>
              <button class="pill ${ST.impFilter === 'exact' ? 'active' : ''}" type="button" data-if="exact">Exact (${exactN})</button>
            </div>
          </div>
          <div class="card card-flush"><div class="table-wrap"><table class="clean">
            <thead><tr><th class="num">#</th><th>Ingelezen nummer</th><th>Match in Sheet</th><th>Album / Jaar</th><th class="num">Actie</th></tr></thead>
            <tbody>${visible.slice(0, 500).map(r => {
              const ri = ST.impRows.indexOf(r);
              let badge = '<span class="badge ok">Exact</span>';
              let info = r.match ? `Rij ${r.match.row} · ${esc(r.match.a)} — ${esc(r.match.s)}` : '';
              let act = '<span class="muted">Auto</span>';
              if (r.type === 'near') {
                badge = r.choice === 'link' ? '<span class="badge warn">Bijna-match</span>' : '<span class="badge up">Als nieuw</span>';
                info = r.choice === 'link' ? `Koppel aan: <strong>${esc(r.match.a)} — ${esc(r.match.s)}</strong> (rij ${r.match.row})` : 'Toevoegen als nieuwe rij';
                act = `<button class="btn btn-ghost btn-sm" type="button" data-tog-match="${ri}">${r.choice === 'link' ? 'Als nieuw' : 'Koppel'}</button>`;
              } else if (r.type === 'new') {
                badge = '<span class="badge up">Nieuw</span>';
                info = 'Wordt onderaan toegevoegd';
                act = '<span class="muted">Nieuwe rij</span>';
              }
              return `<tr class="${r.type === 'near' && r.choice === 'link' ? 'row-warn' : ''}">
                <td class="num"><span class="rank">${r.pos}</span></td>
                <td><strong>${esc(r.song)}</strong><div class="muted">${esc(r.artist)}</div></td>
                <td><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">${badge}<span>${info}</span></div></td>
                <td>${esc(r.album || '—')}<div class="muted">${esc(r.year || '—')}</div></td>
                <td class="num">${act}</td>
              </tr>`;
            }).join('') || '<tr><td colspan="5" class="empty">Geen rijen in dit filter.</td></tr>'}${visible.length > 500 ? `<tr><td colspan="5" class="muted" style="text-align:center;padding:12px;">+ ${visible.length - 500} extra nummers worden ook meegenomen bij het opslaan.</td></tr>` : ''}</tbody>
          </table></div></div>
        </section>` : ''}
    `;
  }

  function renderMetadataHtml() {
    const songs = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.songs) || [];
    const missAlb = songs.filter(s => !s.al).length;
    const missYr = songs.filter(s => !s.y).length;
    const tzReady = (window.Tijdloze && window.Tijdloze.findMissingMetadata)
      ? window.Tijdloze.findMissingMetadata(songs, 'all').length
      : 0;
    const selCount = ST.metaRows.filter(r => r.checked && !r.done).length;
    const visibleMeta = ST.metaRows.slice(0, 200);
    const allChecked = ST.metaRows.length > 0 && ST.metaRows.every(r => r.done || r.checked);

    return `
      <section class="grid-4" style="margin-bottom:18px;">
        <div class="kpi"><div class="kpi-label">Catalogus</div><div class="kpi-val accent">${Fmt.int(songs.length)}</div><div class="kpi-sub">Nummers in Epic 100</div></div>
        <div class="kpi"><div class="kpi-label">Zonder Album</div><div class="kpi-val" style="color:#7A5C17;">${Fmt.int(missAlb)}</div><div class="kpi-sub">Lege Album-cel</div></div>
        <div class="kpi"><div class="kpi-label">Zonder Jaar</div><div class="kpi-val" style="color:#7A5C17;">${Fmt.int(missYr)}</div><div class="kpi-sub">Lege Jaar-cel</div></div>
        <div class="kpi"><div class="kpi-label">Direct via Tijdloze</div><div class="kpi-val accent">${Fmt.int(tzReady)}</div><div class="kpi-sub">Rijen direct aanvulbaar</div></div>
      </section>

      <div class="card" style="margin-bottom:16px;">
        <div class="toolbar">
          <div class="filters">
            <span class="mono">Scope</span>
            <select class="select" id="meta-scope">
              <option value="top100" ${ST.metaScope === 'top100' ? 'selected' : ''}>Top 100 / hoogste Epic Rank</option>
              <option value="charted" ${ST.metaScope === 'charted' ? 'selected' : ''}>Alle genoteerde nummers</option>
              <option value="all" ${ST.metaScope === 'all' ? 'selected' : ''}>Alle rijen (${Fmt.int(songs.length)})</option>
            </select>
            <button class="btn" type="button" id="btn-meta-tz" ${ST.metaBusy || !tzReady ? 'disabled' : ''}>Vul aan vanuit Tijdloze.rocks</button>
            <button class="btn btn-ghost" type="button" id="btn-meta-scan" ${ST.metaBusy ? 'disabled' : ''}>${ST.metaBusy && ST.metaSource === 'itunes' ? 'Zoeken…' : 'Zoek overige via iTunes (batch 20)'}</button>
          </div>
          <button class="btn" type="button" id="btn-meta-apply" ${selCount === 0 || ST.metaBusy ? 'disabled' : ''}>${ST.metaBusy && ST.metaProgress ? esc(ST.metaProgress) : `Pas geselecteerde updates toe (${Fmt.int(selCount)})`}</button>
        </div>
      </div>

      <div id="meta-banner" class="banner" hidden></div>

      ${ST.metaRows.length ? `
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr>
            <th style="width:36px;"><input type="checkbox" id="meta-check-all" ${allChecked ? 'checked' : ''} style="accent-color:var(--dirk);" /></th>
            <th>Artiest &amp; nummer</th>
            <th>Voorgesteld Album (bewerkbaar)</th>
            <th class="num" style="width:90px;">Jaar</th>
            <th>Bron / zekerheid</th>
          </tr></thead>
          <tbody>${visibleMeta.map((r, i) => `
            <tr class="${r.done ? 'row-done' : (r.warn ? 'row-warn' : '')}">
              <td>${r.done ? '✓' : `<input type="checkbox" data-mchk="${i}" ${r.checked ? 'checked' : ''} style="accent-color:var(--dirk);width:16px;height:16px;" />`}</td>
              <td><strong>${esc(r.song)}</strong><div class="muted">${esc(r.artist)} · rij ${r.row}</div></td>
              <td>${r.done ? esc(r.album) : `<input class="input compact" style="width:100%;min-width:160px;" data-malb="${i}" value="${esc(r.album)}" />`}</td>
              <td class="num">${r.done ? esc(r.year) : `<input class="input compact" style="width:68px;text-align:right;" data-myr="${i}" value="${esc(r.year)}" />`}</td>
              <td>${r.done ? '<span class="badge ok">✓ Bijgewerkt</span>' : `<span class="badge ${r.warn ? 'warn' : 'up'}">${esc(r.confidence)}</span>`}</td>
            </tr>`).join('')}${ST.metaRows.length > 200 ? `<tr><td colspan="5" class="muted" style="text-align:center;padding:12px;">+ ${Fmt.int(ST.metaRows.length - 200)} extra geselecteerde rijen worden automatisch in batches van 500 meegenomen bij het toepassen (bestaande cellen blijven ongemoeid).</td></tr>` : ''}</tbody>
        </table></div></div>` : `
        <div class="note-strip">Klik op <strong>Vul aan vanuit Tijdloze.rocks</strong> om in één keer alle ontbrekende studioalbums en jaartallen uit de open data van Studio Brussel klaar te zetten (alleen lege cellen, live-versies blijven apart). Voor overige nummers kun je <strong>Zoek overige via iTunes (batch 20)</strong> gebruiken.</div>`}
    `;
  }

  function renderDuplicatesHtml() {
    const pairs = detectDuplicates();
    return `
      <div class="note-strip" style="margin-bottom:16px;">
        <strong>${pairs.length} mogelijke dubbel${pairs.length === 1 ? '' : 's'} gevonden</strong> · <strong>Veilige merge (0 noteringen verloren):</strong> alle lijstnoteringen van de dubbele rij worden eerst overgezet naar de hoofdrij; pas daarna wordt de dubbele rij verwijderd.<br />
        <strong>Live-regel actief:</strong> live-versies (<span class="inline-code">(live)</span>, <span class="inline-code">unplugged</span>, …) blijven altijd een aparte regel (o.a. voor <em>Live 'n' Loud</em>) en worden nooit gemerged met studio-albums.
      </div>
      ${pairs.length ? `<div style="display:flex;flex-direction:column;gap:14px;">${pairs.slice(0, 30).map(p => {
        const kc = songChartsSummary(p.keep);
        const dc = songChartsSummary(p.drop);
        return `
          <div class="merge-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="badge warn">Mogelijke dubbel</span>
              <span class="mono" style="font-size:10px;">Rij ${p.keep.row} ↔ Rij ${p.drop.row}</span>
            </div>
            <div class="merge-grid">
              <div class="merge-box keep">
                <div class="mono" style="color:var(--dirk);font-size:10px;">Behouden (hoofdrij · #${p.keep.row})</div>
                <div class="merge-song">${esc(p.keep.a)} — ${esc(p.keep.s)}</div>
                <div class="merge-meta">${esc(p.keep.al || 'Album leeg')} · ${esc(p.keep.y || 'Jaar leeg')} · ${Object.keys(p.keep.x || {}).length} noteringen</div>
                <div class="merge-charts">${kc.map(c => `<span class="badge up">${esc(c.label)} (#${c.rk})</span>`).join('')}</div>
              </div>
              <div class="merge-box drop">
                <div class="mono" style="color:#7A5C17;font-size:10px;">Samenvoegen &amp; verwijderen (#${p.drop.row})</div>
                <div class="merge-song">${esc(p.drop.a)} — ${esc(p.drop.s)}</div>
                <div class="merge-meta">${esc(p.drop.al || 'Album leeg')} · ${esc(p.drop.y || 'Jaar leeg')} · ${Object.keys(p.drop.x || {}).length} noteringen</div>
                <div class="merge-charts">${dc.map(c => `<span class="badge warn">→ ${esc(c.label)} (#${c.rk})</span>`).join('')}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-sm" type="button" data-merge="${esc(p.id)}">Voeg veilig samen</button>
              <button class="btn btn-ghost btn-sm" type="button" data-skip="${esc(p.id)}">Geen dubbel</button>
            </div>
          </div>`;
      }).join('')}</div>` : `<div class="banner"><span><strong>✓ Geen mogelijke dubbels gevonden</strong> in Epic 100.</span></div>`}
    `;
  }

  function renderConnectionsHtml() {
    const c = ST.conns;
    const sp = (c && c.spotify) || {};
    const yt = (c && c.youtube) || {};
    const used = yt.dailyUnitsUsed || 0;
    const limit = yt.dailyUnitsLimit || 10000;
    const pct = Math.min(100, Math.round((used / limit) * 100));
    const redirectUri = (c && c.redirectUri) || '';

    return `
      <div class="grid-3">
        <div class="conn-card">
          <div class="conn-head">
            <div><h3>Spotify</h3><span class="mono" style="font-size:10px;">Tweerichtingsverkeer</span></div>
            <span class="badge ${sp.connected ? 'ok' : (sp.hasClient ? 'warn' : 'down')}">${sp.connected ? '✓ Verbonden' : (sp.hasClient ? 'Nog autoriseren' : 'Instellen')}</span>
          </div>
          ${sp.connected ? `<p class="conn-body">Verbonden als <strong>${esc(sp.user || 'Spotify')}</strong>. Lijsten exporteren en importeren werkt direct.</p>` : `
            <p class="conn-body">Vul eenmalig je Client ID &amp; Secret uit je Spotify Developer-app (<span class="inline-code">MusicaApp</span>) in. Ze worden veilig opgeslagen in Apps Script <span class="inline-code">ScriptProperties</span>.</p>
            ${redirectUri ? `<div class="muted" style="font-size:11.5px;word-break:break-all;">Redirect URI: <span class="inline-code">${esc(redirectUri)}</span></div>` : ''}
            <div class="field-inline"><label for="sp-cid">Client ID</label><input class="input compact" id="sp-cid" type="text" placeholder="Spotify Client ID" /></div>
            <div class="field-inline"><label for="sp-csec">Client Secret</label><input class="input compact" id="sp-csec" type="password" placeholder="Spotify Client Secret" /></div>`}
          <div class="conn-foot">
            ${sp.connected
              ? `<button class="btn btn-ghost btn-sm" type="button" id="btn-sp-disc">Ontkoppelen</button>`
              : `<button class="btn btn-ghost btn-sm" type="button" id="btn-sp-save">Opslaan</button><button class="btn btn-spotify btn-sm" type="button" id="btn-sp-auth">Koppel Spotify ↗</button>`}
          </div>
        </div>

        <div class="conn-card">
          <div class="conn-head">
            <div><h3>YouTube Music</h3><span class="mono" style="font-size:10px;">YouTube Data API v3</span></div>
            <span class="badge ${yt.scopeReady ? 'ok' : 'warn'}">${yt.scopeReady ? '✓ Gekoppeld' : 'Autorisatie nodig'}</span>
          </div>
          <p class="conn-body">Loopt rechtstreeks onder jouw Google-account in Apps Script. YouTube-playlists verschijnen automatisch 1-op-1 in YouTube Music.</p>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:5px;">
              <span>Dagquotum (gratis)</span>
              <span class="mono" style="color:var(--ink);">${Fmt.int(used)} / ${Fmt.int(limit)} units</span>
            </div>
            <div class="quota-bar"><div class="quota-fill" style="width:${Math.max(2, pct)}%;"></div></div>
          </div>
          <div class="conn-foot">
            ${yt.scopeReady
              ? `<span class="muted">Klaar voor sync</span>`
              : `<a class="btn btn-yt btn-sm" href="${esc(APPS_SCRIPT_EDITOR_URL)}" target="_blank" rel="noopener">Open Apps Script ↗</a><span class="muted" style="font-size:11.5px;">Draai TEST_YOUTUBE_KOPPELING</span>`}
          </div>
        </div>

        <div class="conn-card">
          <div class="conn-head">
            <div><h3>Apple Music</h3><span class="mono" style="font-size:10px;">Bestandsimport</span></div>
            <span class="badge ok">Geen login nodig</span>
          </div>
          <p class="conn-body">
            <strong>Stap 1:</strong> Apple Music → <em>Archief → Bibliotheek → Afspeellijst exporteren</em> (<span class="inline-code">.xml</span> of <span class="inline-code">.txt</span>).<br />
            <strong>Stap 2:</strong> Sleep het bestand in <em>Beheer &amp; Sync → Importeren</em>.
          </p>
          <div class="conn-foot">
            <span class="muted">100% in de browser</span>
            <button class="btn btn-ghost btn-sm" type="button" data-sub="import">Naar Importeren →</button>
          </div>
        </div>
      </div>
    `;
  }

  async function renderBeheer(arg) {
    if (['import', 'metadata', 'duplicaten', 'koppelingen'].includes(arg)) ST.sub = arg;
    const sheetUrl = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.sheetUrl) || '#';

    let body = '';
    if (ST.sub === 'metadata') body = renderMetadataHtml();
    else if (ST.sub === 'duplicaten') body = renderDuplicatesHtml();
    else if (ST.sub === 'koppelingen') body = renderConnectionsHtml();
    else body = renderImportHtml();

    $('view').innerHTML = `
      <div class="toolbar" style="margin-bottom:18px;">
        <div class="seg" role="tablist" aria-label="Beheer-onderdelen">
          <button class="${ST.sub === 'import' ? 'active' : ''}" type="button" data-sub="import">Importeren</button>
          <button class="${ST.sub === 'metadata' ? 'active' : ''}" type="button" data-sub="metadata">Album &amp; Jaar aanvullen</button>
          <button class="${ST.sub === 'duplicaten' ? 'active' : ''}" type="button" data-sub="duplicaten">Duplicaten samenvoegen</button>
          <button class="${ST.sub === 'koppelingen' ? 'active' : ''}" type="button" data-sub="koppelingen">Koppelingen</button>
        </div>
        <a class="btn btn-ghost btn-sm" href="${esc(sheetUrl)}" target="_blank" rel="noopener">Open Epic 100 Sheet ↗</a>
      </div>
      ${body}
    `;

    wireBeheerEvents();

    if (ST.sub === 'koppelingen' && !ST.conns) {
      try {
        ST.conns = await Api.get('musicConnections', { fresh: true });
        if (ST.sub === 'koppelingen') renderBeheer('koppelingen');
      } catch (e) {
        toast('Kon verbindingsstatus niet laden: ' + e.message);
      }
    }
  }

  function wireBeheerEvents() {
    document.querySelectorAll('[data-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        ST.sub = btn.dataset.sub;
        if (ST.sub === 'koppelingen') ST.conns = null;
        renderBeheer(ST.sub);
      });
    });

    // Import events
    document.querySelectorAll('[data-src]').forEach(btn => {
      btn.addEventListener('click', () => { ST.src = btn.dataset.src; renderBeheer('import'); });
    });
    const dz = $('dropzone');
    const fi = $('file-input');
    if (fi) fi.addEventListener('change', e => {
      const f = e.target.files[0];
      e.target.value = '';
      handleImportFile(f);
    });
    if (dz) {
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
      dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); handleImportFile(e.dataTransfer.files[0]); });
    }
    if ($('btn-fetch-sp')) $('btn-fetch-sp').addEventListener('click', () => fetchRemotePlaylist('spotify', $('in-sp-url').value));
    if ($('btn-fetch-yt')) $('btn-fetch-yt').addEventListener('click', () => fetchRemotePlaylist('youtube', $('in-yt-url').value));

    // External lists events
    if ($('ext-tz-full')) $('ext-tz-full').addEventListener('change', e => { ST.extTzTopOnly = !e.target.checked; });
    if ($('ext-tz-new')) $('ext-tz-new').addEventListener('change', e => { ST.extTzAddNew = e.target.checked; });
    if ($('ext-tz-tab')) $('ext-tz-tab').addEventListener('change', e => { ST.extTzSyncTab = e.target.checked; });
    if ($('ext-tz-scope')) $('ext-tz-scope').addEventListener('change', e => { ST.extTzScope = e.target.value; });
    if ($('ext-preset-new')) $('ext-preset-new').addEventListener('change', e => { ST.extPresetAddNew = e.target.checked; });
    if ($('btn-ext-tz')) $('btn-ext-tz').addEventListener('click', importTijdlozeExternal);
    document.querySelectorAll('[data-ext-run]').forEach(btn => {
      btn.addEventListener('click', () => importHitDossierPreset(btn.dataset.extRun));
    });
    if ($('btn-hd-preview')) $('btn-hd-preview').addEventListener('click', () => fetchCustomHitDossier(false));
    if ($('btn-hd-commit')) $('btn-hd-commit').addEventListener('click', () => fetchCustomHitDossier(true));
    document.querySelectorAll('[data-if]').forEach(b => b.addEventListener('click', () => { ST.impFilter = b.dataset.if; renderBeheer('import'); }));
    document.querySelectorAll('[data-tog-match]').forEach(b => b.addEventListener('click', () => {
      const r = ST.impRows[Number(b.dataset.togMatch)];
      r.choice = r.choice === 'link' ? 'new' : 'link';
      renderBeheer('import');
    }));
    if ($('target-col')) $('target-col').addEventListener('input', e => { ST.impName = e.target.value; });
    if ($('btn-write-sheet')) $('btn-write-sheet').addEventListener('click', writeImportToSheet);

    // Metadata events
    if ($('meta-scope')) $('meta-scope').addEventListener('change', e => { ST.metaScope = e.target.value; });
    if ($('btn-meta-tz')) $('btn-meta-tz').addEventListener('click', scanTijdlozeMetadata);
    if ($('btn-meta-scan')) $('btn-meta-scan').addEventListener('click', scanMissingMetadata);
    if ($('btn-meta-apply')) $('btn-meta-apply').addEventListener('click', applyMetadataUpdates);
    if ($('meta-check-all')) $('meta-check-all').addEventListener('change', e => {
      ST.metaRows.forEach(r => { if (!r.done) r.checked = e.target.checked; });
      renderBeheer('metadata');
    });
    document.querySelectorAll('[data-mchk]').forEach(cb => cb.addEventListener('change', () => {
      ST.metaRows[Number(cb.dataset.mchk)].checked = cb.checked;
      renderBeheer('metadata');
    }));
    document.querySelectorAll('[data-malb]').forEach(inp => inp.addEventListener('input', () => {
      ST.metaRows[Number(inp.dataset.malb)].album = inp.value;
    }));
    document.querySelectorAll('[data-myr]').forEach(inp => inp.addEventListener('input', () => {
      ST.metaRows[Number(inp.dataset.myr)].year = inp.value;
    }));

    // Duplicate events
    const pairs = ST.sub === 'duplicaten' ? detectDuplicates() : [];
    document.querySelectorAll('[data-merge]').forEach(btn => btn.addEventListener('click', async () => {
      const pair = pairs.find(p => p.id === btn.dataset.merge);
      if (!pair) return;
      btn.disabled = true; btn.textContent = 'Samenvoegen…';
      try {
        const res = await Api.post({
          action: 'musicMergeDuplicate',
          keepRow: pair.keep.row, keepArtist: pair.keep.a, keepSong: pair.keep.s,
          dropRow: pair.drop.row, dropArtist: pair.drop.a, dropSong: pair.drop.s
        });
        if (!res.success) throw new Error(res.error || 'Merge mislukt');
        toast(`Samengevoegd: rij ${pair.drop.row} → rij ${pair.keep.row} (${res.mergedCols} noteringen overgezet)`);
        await window.MusicApp.reload();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Voeg veilig samen';
        toast('Merge fout: ' + err.message);
      }
    }));
    document.querySelectorAll('[data-skip]').forEach(btn => btn.addEventListener('click', () => {
      ST.dupDismissed.add(btn.dataset.skip);
      renderBeheer('duplicaten');
    }));

    // Connections events
    if ($('btn-sp-save')) $('btn-sp-save').addEventListener('click', async () => {
      try {
        const res = await Api.post({ action: 'spotifySaveConfig', clientId: $('sp-cid').value, clientSecret: $('sp-csec').value });
        if (!res.success) throw new Error(res.error || 'Opslaan mislukt');
        ST.conns = null;
        toast('Spotify Client ID & Secret opgeslagen in Apps Script.');
        renderBeheer('koppelingen');
      } catch (e) { toast('Fout: ' + e.message); }
    });
    if ($('btn-sp-auth')) $('btn-sp-auth').addEventListener('click', async () => {
      try {
        const res = await Api.get('spotifyAuthUrl', { fresh: true });
        if (res.url) {
          window.open(res.url, '_blank', 'noopener');
          toast('Autorisatie geopend in nieuw tabblad — keer daarna terug en klik Koppelingen.');
        }
      } catch (e) { toast('Fout: ' + e.message); }
    });
    if ($('btn-sp-disc')) $('btn-sp-disc').addEventListener('click', async () => {
      await Api.post({ action: 'spotifyDisconnect' });
      ST.conns = null;
      toast('Spotify ontkoppeld.');
      renderBeheer('koppelingen');
    });
  }

  async function importTijdlozeExternal() {
    const have = getExistingSeriesYears('Tijdloze');
    let years = [];
    if (ST.extTzScope === 'missing') years = EXT_TIJDLOZE_YEARS.filter(y => !have.has(y));
    else if (ST.extTzScope === 'all') years = EXT_TIJDLOZE_YEARS.slice();
    else years = [ST.extTzScope];

    if (!years.length) {
      toast('Alle Tijdloze-jaren staan al in Epic 100!');
      return;
    }

    ST.extBusy = true;
    const chunkSize = 10;
    let totalLists = 0;
    let totalAdded = 0;
    let totalMatched = 0;
    try {
      for (let i = 0; i < years.length; i += chunkSize) {
        const chunk = years.slice(i, i + chunkSize);
        ST.extLog = `De Tijdloze importeren: jaren ${chunk[0]}–${chunk[chunk.length - 1]} (${i}/${years.length})…`;
        renderBeheer('import');
        const res = await Api.post({
          action: 'musicFetchExternalList',
          source: 'tijdloze',
          years: chunk,
          topOnly: ST.extTzTopOnly,
          addNewRows: ST.extTzAddNew,
          syncTab: i === 0 && ST.extTzSyncTab,
          commit: true
        });
        if (!res.success) throw new Error(res.error || 'Import mislukt');
        totalLists += res.listsImported || 0;
        totalAdded += res.addedRows || 0;
        totalMatched += res.matchedCells || 0;
      }
      ST.extLog = `✓ De Tijdloze klaar: ${totalLists} kolommen bijgewerkt (${Fmt.int(totalMatched)} bestaande matches, ${Fmt.int(totalAdded)} nieuwe rijen).`;
      ST.extBusy = false;
      toast(`✓ ${totalLists} Tijdloze-jaren toegevoegd!`);
      await window.MusicApp.reload();
    } catch (e) {
      ST.extLog = 'Fout bij Tijdloze-import: ' + e.message;
      ST.extBusy = false;
      renderBeheer('import');
      toast('Fout: ' + e.message);
    }
  }

  async function importHitDossierPreset(presetId) {
    const preset = EXT_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    const sel = document.querySelector(`[data-ext-sel="${presetId}"]`);
    const choice = sel ? sel.value : 'missing';
    const have = getExistingSeriesYears(preset.series);
    const years = choice === 'missing' ? preset.years.filter(y => !have.has(y)) : [choice];
    if (!years.length) {
      toast(`Alle edities van ${preset.title} staan al in Epic 100!`);
      return;
    }

    const provider = preset.provider || 'hitdossier';
    const batchSize = preset.batchSize || 1;
    ST.extBusy = true;
    let done = 0;
    let totalAdded = 0;
    let totalMatched = 0;
    try {
      for (let i = 0; i < years.length; i += batchSize) {
        const chunk = years.slice(i, i + batchSize);
        const label = chunk.length > 1 ? `${chunk[0]}–${chunk[chunk.length - 1]}` : chunk[0];
        ST.extLog = `${preset.title} ${label} ophalen en opslaan (${done}/${years.length})…`;
        renderBeheer('import');
        const payload = provider === 'hitnoteringen'
          ? { action: 'musicFetchExternalList', source: 'hitnoteringen', preset: preset.id, years: chunk, addNewRows: ST.extPresetAddNew, commit: true }
          : { action: 'musicFetchExternalList', source: 'hitdossier', preset: preset.id, year: chunk[0], addNewRows: ST.extPresetAddNew, commit: true };
        const res = await Api.post(payload);
        if (!res.success) throw new Error(`${preset.title} ${label}: ${res.error || 'mislukt'}`);
        done += res.listsImported || chunk.length;
        totalAdded += res.addedRows || 0;
        totalMatched += res.matchedCells || 0;
      }
      ST.extLog = `✓ ${preset.title} klaar: ${done} kolom(men) opgeslagen (${Fmt.int(totalMatched)} bestaande matches, ${Fmt.int(totalAdded)} nieuwe rijen).`;
      ST.extBusy = false;
      toast(`✓ ${preset.title}: ${done} editie(s) toegevoegd!`);
      await window.MusicApp.reload();
    } catch (e) {
      ST.extLog = 'Fout: ' + e.message;
      ST.extBusy = false;
      renderBeheer('import');
      toast('Fout: ' + e.message);
    }
  }

  async function fetchCustomHitDossier(commit) {
    const url = ($('in-hd-url') && $('in-hd-url').value || '').trim();
    const listName = ($('in-hd-name') && $('in-hd-name').value || '').trim();
    if (!url) { toast('Plak eerst een geldige hitnoteringen.be of hitdossier-online.nl URL.'); return; }
    const isHitnoteringen = /^https:\/\/(www\.)?hitnoteringen\.(be|nl)\//i.test(url);
    const source = isHitnoteringen ? 'hitnoteringen' : 'hitdossier';
    const srcLabel = isHitnoteringen ? 'Hitnoteringen' : 'HitDossier';
    ST.extBusy = true;
    ST.extLog = commit ? 'Lijst ophalen en rechtstreeks opslaan…' : 'Lijst ophalen voor preview…';
    renderBeheer('import');
    try {
      const res = await Api.post({
        action: 'musicFetchExternalList',
        source,
        url,
        listName,
        addNewRows: ST.extPresetAddNew,
        commit
      });
      if (!res.success) throw new Error(res.error || 'Ophalen mislukt');
      ST.extBusy = false;
      if (commit) {
        ST.extLog = `✓ Opgeslagen: "${listName || 'Externe lijst'}" (${Fmt.int(res.matchedCells)} matches, ${Fmt.int(res.addedRows)} nieuw).`;
        toast('Externe lijst opgeslagen in Epic 100!');
        await window.MusicApp.reload();
      } else {
        ST.extLog = '';
        matchIncomingTracks(res.tracks || [], `${srcLabel}: ${res.listName}`, res.listName);
        toast(`${(res.tracks || []).length} nummers opgehaald uit "${res.listName}"`);
      }
    } catch (e) {
      ST.extLog = 'Fout: ' + e.message;
      ST.extBusy = false;
      renderBeheer('import');
      toast('Fout: ' + e.message);
    }
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      const tracks = await readAndParseAppleMusicFile(file);
      if (!tracks.length) {
        const preview = await decodeTextFile(file);
        if (/position\d{4}/i.test(preview.slice(0, 1200))) {
          ST.src = 'external';
          renderBeheer('import');
          toast('Dit is een multi-jaar Tijdloze TSV! Gebruik het tabblad "Externe lijsten" om alle jaren in 1 klik toe te voegen.');
          return;
        }
        toast('Geen nummers herkend. Gebruik een Apple Music .xml of .txt export.');
        return;
      }
      matchIncomingTracks(tracks, `Bestand: ${file.name}`, file.name.replace(/\.(xml|txt|tsv)$/i, ''));
      toast(`${tracks.length} nummers ingelezen uit ${file.name}`);
    } catch (e) {
      toast('Kon bestand niet lezen: ' + e.message);
    }
  }

  async function fetchRemotePlaylist(provider, url) {
    if (!String(url || '').trim()) { toast('Plak eerst een geldige playlist-URL.'); return; }
    try {
      toast('Playlist ophalen…');
      const action = provider === 'spotify' ? 'spotifyFetchPlaylist' : 'youtubeFetchPlaylist';
      const res = await Api.post({ action, url });
      if (!res.success) throw new Error(res.error || 'Ophalen mislukt');
      matchIncomingTracks(res.tracks || [], `${provider === 'spotify' ? 'Spotify' : 'YouTube Music'}: ${res.name}`, res.name);
      toast(`${(res.tracks || []).length} nummers opgehaald uit "${res.name}"`);
    } catch (e) {
      toast('Fout bij ophalen: ' + e.message);
    }
  }

  async function writeImportToSheet() {
    const listName = String(ST.impName || '').trim();
    if (!listName) { toast('Geef een kolomnaam in voor Epic 100.'); return; }
    ST.impBusy = true;
    renderBeheer('import');
    try {
      const entries = ST.impRows.map(r => ({
        rank: r.pos,
        artist: r.artist,
        song: r.song,
        album: r.album || '',
        year: r.year || '',
        existingRow: (r.choice === 'link' && r.match) ? r.match.row : 0,
        existingArtist: (r.choice === 'link' && r.match) ? r.match.a : '',
        existingSong: (r.choice === 'link' && r.match) ? r.match.s : ''
      }));
      const res = await Api.post({ action: 'musicImportList', listName, entries });
      if (!res.success) throw new Error(res.error || 'Schrijven mislukt');
      ST.impRows = [];
      ST.impBusy = false;
      toast(`"${res.listName}" opgeslagen (${res.updatedExisting} gekoppeld, ${res.addedNew} nieuw)!`);
      await window.MusicApp.reload();
    } catch (e) {
      ST.impBusy = false;
      renderBeheer('import');
      const b = $('imp-banner');
      if (b) { b.className = 'banner err'; b.textContent = 'Fout: ' + e.message; b.hidden = false; }
    }
  }

  function scanTijdlozeMetadata() {
    const songs = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.songs) || [];
    if (!window.Tijdloze || !window.Tijdloze.findMissingMetadata) {
      toast('Tijdloze-dataset is nog niet geladen.');
      return;
    }
    const rows = window.Tijdloze.findMissingMetadata(songs, ST.metaScope);
    ST.metaSource = 'tijdloze';
    ST.metaRows = rows;
    renderBeheer('metadata');
    if (!rows.length) {
      toast('Alle Tijdloze-nummers in deze scope hebben al Album en Jaar!');
    } else {
      const albN = rows.filter(r => r.fillAlbum).length;
      const yrN = rows.filter(r => r.fillYear).length;
      toast(`${Fmt.int(rows.length)} rijen gevonden via Tijdloze.rocks (${Fmt.int(albN)} albums, ${Fmt.int(yrN)} jaren).`);
    }
  }

  async function scanMissingMetadata() {
    const songs = (window.MusicApp && window.MusicApp.data && window.MusicApp.data.songs) || [];
    let pool = songs.filter(s => s.row && (!s.al || !s.y));
    if (ST.metaScope === 'top100') pool = pool.filter(s => s.p > 0).sort((a, b) => a.r - b.r);
    else if (ST.metaScope === 'charted') pool = pool.filter(s => Object.keys(s.x || {}).length > 0).sort((a, b) => b.p - a.p);
    const batch = pool.slice(0, 20);
    if (!batch.length) { toast('Geen nummers met ontbrekend Album of Jaar in deze scope.'); return; }

    ST.metaSource = 'itunes';
    ST.metaBusy = true;
    ST.metaProgress = '';
    renderBeheer('metadata');
    try {
      const res = await Api.post({
        action: 'musicLookupMetadata',
        tracks: batch.map(s => ({ row: s.row, artist: s.a, song: s.s }))
      });
      if (!res.success) throw new Error(res.error || 'Opzoeken mislukt');
      ST.metaRows = (res.results || []).map(r => ({ ...r, checked: !r.warn && !!(r.album || r.year), done: false }));
      ST.metaBusy = false;
      renderBeheer('metadata');
      toast(`${ST.metaRows.length} voorstellen opgehaald via iTunes.`);
    } catch (e) {
      ST.metaBusy = false;
      renderBeheer('metadata');
      toast('Metadata-fout: ' + e.message);
    }
  }

  async function applyMetadataUpdates() {
    const selected = ST.metaRows.filter(r => r.checked && !r.done);
    if (!selected.length) return;
    const onlyEmpty = ST.metaSource === 'tijdloze';
    const chunkSize = 500;
    let totalApplied = 0;

    ST.metaBusy = true;
    ST.metaProgress = `Opslaan 0 / ${Fmt.int(selected.length)}…`;
    renderBeheer('metadata');
    try {
      for (let i = 0; i < selected.length; i += chunkSize) {
        const chunkRows = selected.slice(i, i + chunkSize);
        const updates = chunkRows.map(r => ({
          row: r.row, artist: r.artist, song: r.song, album: r.album, year: r.year
        }));
        const res = await Api.post({ action: 'musicApplyMetadata', onlyEmpty, updates });
        if (!res.success) throw new Error(res.error || 'Toepassen mislukt');
        totalApplied += (res.applied || 0);
        chunkRows.forEach(r => { r.done = true; r.checked = false; });
        const doneN = Math.min(selected.length, i + chunkSize);
        ST.metaProgress = `Opslaan ${Fmt.int(doneN)} / ${Fmt.int(selected.length)}…`;
        if (doneN < selected.length) renderBeheer('metadata');
      }
      ST.metaBusy = false;
      ST.metaProgress = '';
      toast(`${Fmt.int(totalApplied)} rijen bijgewerkt in Epic 100!`);
      await window.MusicApp.reload();
    } catch (e) {
      ST.metaBusy = false;
      ST.metaProgress = '';
      renderBeheer('metadata');
      toast('Fout bij opslaan: ' + e.message);
    }
  }

  /* ---------- Playlist Export Modal (Spotify & YouTube Music) ---------- */
  const EXP = { target: 'spotify', tracks: [], title: '' };

  function openExport(title, tracks, target) {
    EXP.target = target;
    EXP.title = title;
    EXP.tracks = tracks || [];
    const isSp = target === 'spotify';
    $('exp-eyebrow').textContent = isSp ? 'Spotify-export' : 'YouTube Music-export';
    $('exp-title').textContent = `Maak playlist van ${title}`;
    $('exp-sub').textContent = `${EXP.tracks.length} nummers worden automatisch gematcht met ${isSp ? 'Spotify' : 'YouTube Music'}.`;
    $('exp-name').value = title;
    $('exp-err').textContent = '';
    $('exp-go').className = isSp ? 'btn btn-spotify' : 'btn btn-yt';
    $('exp-form').hidden = false;
    $('exp-progress').hidden = true;
    $('exp-done').hidden = true;
    $('export-overlay').classList.add('open');
  }

  function closeExport() { $('export-overlay').classList.remove('open'); }

  async function runExport() {
    const name = $('exp-name').value.trim() || EXP.title;
    const isPublic = $('exp-vis').value === 'public';
    const mode = $('exp-mode').value;
    const isSp = EXP.target === 'spotify';
    const batchSize = isSp ? 25 : 10;

    $('exp-err').textContent = '';
    $('exp-form').hidden = true;
    $('exp-progress').hidden = false;
    $('exp-prog-fill').style.width = '4%';
    $('exp-prog-label').textContent = `0 / ${EXP.tracks.length} gematcht…`;

    try {
      const resolvedByIdx = new Array(EXP.tracks.length).fill(null);
      const pending = [];
      const catIndex = buildCatalogIndex();
      let preMatched = 0;

      EXP.tracks.forEach((t, idx) => {
        const hit = matchTrackInCatalog(t, catIndex);
        const s = hit.match;
        if (s && s.tz && isLiveVersion(t.song) === isLiveVersion(s.s)) {
          const directKey = isSp
            ? (s.tz.sp ? 'spotify:track:' + s.tz.sp : null)
            : (s.tz.yt || null);
          if (directKey) {
            resolvedByIdx[idx] = directKey;
            preMatched++;
            return;
          }
        }
        pending.push({ index: idx, artist: t.artist, song: t.song });
      });

      if (preMatched > 0) {
        $('exp-prog-fill').style.width = Math.max(4, Math.round((preMatched / EXP.tracks.length) * 85)) + '%';
        $('exp-prog-label').textContent = `${preMatched} / ${EXP.tracks.length} direct herkend via Tijdloze…`;
      }

      for (let i = 0; i < pending.length; i += batchSize) {
        const slice = pending.slice(i, i + batchSize);
        const mRes = await Api.post({ action: isSp ? 'spotifyMatchBatch' : 'youtubeMatchBatch', tracks: slice });
        if (!mRes.success) throw new Error(mRes.error || 'Matchen mislukt');
        (mRes.matches || []).forEach(m => {
          const key = isSp ? m.uri : m.videoId;
          if (key) resolvedByIdx[m.index] = key;
        });
        const done = preMatched + Math.min(pending.length, i + batchSize);
        $('exp-prog-fill').style.width = Math.round((done / EXP.tracks.length) * 85) + '%';
        $('exp-prog-label').textContent = `${done} / ${EXP.tracks.length} gematcht…`;
      }

      const ids = [];
      const missing = [];
      EXP.tracks.forEach((orig, idx) => {
        if (resolvedByIdx[idx]) ids.push(resolvedByIdx[idx]);
        else missing.push(`${orig.artist} — ${orig.song}`);
      });

      if (!ids.length) throw new Error('Geen enkele track gevonden.');
      $('exp-prog-label').textContent = `${ids.length} tracks opslaan in playlist…`;
      $('exp-prog-fill').style.width = '92%';

      const pushPayload = isSp
        ? { action: 'spotifyPushPlaylist', name, isPublic, mode, uris: ids }
        : { action: 'youtubePushPlaylist', name, isPublic, mode, videoIds: ids };
      const pRes = await Api.post(pushPayload);
      if (!pRes.success) throw new Error(pRes.error || 'Aanmaken playlist mislukt');

      $('exp-prog-fill').style.width = '100%';
      $('exp-progress').hidden = true;
      $('exp-done').hidden = false;
      $('exp-done-banner').className = 'banner';
      $('exp-done-banner').innerHTML = `<span><strong>✓ ${pRes.added} / ${EXP.tracks.length} toegevoegd</strong> aan "${esc(name)}"</span>`;
      if (pRes.playlistUrl) { $('exp-open').href = pRes.playlistUrl; $('exp-open').hidden = false; }
      else $('exp-open').hidden = true;

      if (missing.length) {
        $('exp-miss-wrap').hidden = false;
        $('exp-miss-title').textContent = `${missing.length} track(s) niet gevonden:`;
        $('exp-miss').innerHTML = missing.slice(0, 30).map(m => `<li><span>${esc(m)}</span></li>`).join('');
      } else {
        $('exp-miss-wrap').hidden = true;
      }
    } catch (e) {
      $('exp-progress').hidden = true;
      $('exp-form').hidden = false;
      $('exp-err').textContent = e.message;
    }
  }

  $('exp-cancel').addEventListener('click', closeExport);
  $('exp-close').addEventListener('click', closeExport);
  $('exp-go').addEventListener('click', runExport);
  $('export-overlay').addEventListener('click', e => { if (e.target === $('export-overlay')) closeExport(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('export-overlay').classList.contains('open')) closeExport(); });

  window.MusicAdmin = {
    renderBeheer,
    openExport,
    readAndParseAppleMusicFile,
    buildCatalogIndex,
    matchTrackInCatalog,
    detectDuplicates,
    isLiveVersion
  };
})();
