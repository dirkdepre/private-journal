/* Private Journal · Music List Creator (Lijst maken) */
(function () {
  const { esc } = Fmt;
  const $ = (id) => document.getElementById(id);
  const DRAFT_KEY = 'pj_music_list_draft_v1';

  const ST = {
    series: 'Mighty 100',
    listName: '',
    length: 100,
    slots: [],
    candidates: [],
    filterMode: 'all',
    filterText: '',
    candFilter: '',
    editingIdx: null,
    quickSelected: null,
    quickQuery: '',
    quickRank: 1,
    loadListIdx: '',
    saving: false,
    initialized: false,
    toastTimer: null
  };

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(ST.toastTimer);
    ST.toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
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

  function trackKey(t) {
    return t ? (norm(t.artist) + '||' + norm(t.song)) : '';
  }

  function getData() {
    return (window.MusicApp && window.MusicApp.data) || { lists: [], songs: [], series: {} };
  }

  function suggestNextListName(series) {
    const d = getData();
    const arr = (d.series && d.series[series]) || [];
    if (series === 'Mighty 100') {
      if (arr.length) {
        const last = d.lists[arr[arr.length - 1]];
        const m = String(last.edition || '').match(/^(\d{2})\.(\d{4})$/);
        if (m) {
          let mm = parseInt(m[1], 10);
          let yy = parseInt(m[2], 10);
          if (mm < 7) return `08.${yy} Mighty 100`;
          return `02.${yy + 1} Mighty 100`;
        }
      }
      return '08.2027 Mighty 100';
    }
    if (series === 'Epic 100') {
      if (arr.length) {
        const last = d.lists[arr[arr.length - 1]];
        const yr = parseInt(last.edition, 10);
        if (!isNaN(yr)) return `${yr + 1} Epic 100`;
      }
      return '2027 Epic 100';
    }
    return '';
  }

  function makeTrackFromSong(s) {
    return {
      songId: s.id,
      artist: s.a,
      song: s.s,
      album: s.al || '',
      year: s.y || '',
      epicRank: s.p ? s.r : 0,
      existingRow: s.row || 0,
      existingArtist: s.a,
      existingSong: s.s
    };
  }

  function parseCustomTrack(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const m = s.match(/^(.+?)\s*[-–—]\s*(.+)$/);
    if (m) {
      return {
        songId: null, artist: m[1].trim(), song: m[2].trim(),
        album: '', year: '', epicRank: 0,
        existingRow: 0, existingArtist: '', existingSong: ''
      };
    }
    return null;
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        series: ST.series,
        listName: ST.listName,
        length: ST.length,
        slots: ST.slots,
        candidates: ST.candidates
      }));
    } catch (e) {}
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.slots)) return false;
      ST.series = d.series || 'Mighty 100';
      ST.listName = d.listName || suggestNextListName(ST.series);
      ST.length = parseInt(d.length, 10) || d.slots.length || 100;
      ST.slots = d.slots.slice(0, ST.length);
      while (ST.slots.length < ST.length) ST.slots.push(null);
      ST.candidates = Array.isArray(d.candidates) ? d.candidates : [];
      return true;
    } catch (e) { return false; }
  }

  function initIfNeeded() {
    if (ST.initialized) return;
    ST.initialized = true;
    if (!loadDraft()) {
      ST.series = 'Mighty 100';
      ST.listName = suggestNextListName(ST.series);
      ST.length = 100;
      ST.slots = new Array(ST.length).fill(null);
      ST.candidates = [];
    }
    ST.quickRank = firstEmptyRank();
  }

  function firstEmptyRank() {
    const idx = ST.slots.findIndex(x => !x);
    return idx >= 0 ? idx + 1 : ST.length;
  }

  function getPrevList() {
    const d = getData();
    const arr = (d.series && d.series[ST.series]) || [];
    if (!arr.length) return null;
    // Pak de meest recente editie die NIET exact dezelfde naam heeft als ST.listName
    for (let i = arr.length - 1; i >= 0; i--) {
      const l = d.lists[arr[i]];
      if (l && l.name.toLowerCase().trim() !== String(ST.listName || '').toLowerCase().trim()) {
        return l;
      }
    }
    return null;
  }

  function getPrevRankMap(prevList) {
    const m = new Map();
    if (!prevList) return m;
    prevList.entries.forEach(e => m.set(e.id, e.rank));
    return m;
  }

  function searchCatalog(query, limit = 10) {
    const q = String(query || '').trim().toLowerCase();
    if (q.length < 2) return [];
    const songs = getData().songs || [];
    const hits = [];
    for (let i = 0; i < songs.length; i++) {
      const s = songs[i];
      const hay = `${s.a} ${s.s} ${s.al || ''}`.toLowerCase();
      const idx = hay.indexOf(q);
      if (idx < 0) continue;
      const starts = s.s.toLowerCase().startsWith(q) || s.a.toLowerCase().startsWith(q);
      hits.push({ s, score: (starts ? 0 : 1) * 1e6 - (s.p || 0) + idx });
    }
    hits.sort((a, b) => a.score - b.score);
    return hits.slice(0, limit).map(h => h.s);
  }

  /* ---------- Core rank assignment & safe moves ---------- */
  function removeFromCandidates(key) {
    ST.candidates = ST.candidates.filter(c => trackKey(c) !== key);
  }

  function addToCandidates(track) {
    if (!track) return;
    const k = trackKey(track);
    if (!k || k === '||') return;
    if (ST.candidates.some(c => trackKey(c) === k)) return;
    ST.candidates.unshift(track);
  }

  function placeTrackAtRank(track, rank1Based, mode = 'insert') {
    if (!track) return;
    const targetIdx = Math.max(0, Math.min(ST.length - 1, (parseInt(rank1Based, 10) || 1) - 1));
    const key = trackKey(track);
    const existingIdx = ST.slots.findIndex(s => s && trackKey(s) === key);

    // Duplicate guard: verplaats bestaande notering i.p.v. dubbel op de lijst te zetten
    if (existingIdx >= 0) {
      if (existingIdx === targetIdx) {
        toast(`Staat al op #${targetIdx + 1}`);
        return;
      }
      const moved = ST.slots[existingIdx];
      ST.slots.splice(existingIdx, 1);
      ST.slots.splice(targetIdx, 0, moved);
      ST.slots = ST.slots.slice(0, ST.length);
      removeFromCandidates(key);
      saveDraft();
      toast(`Verplaatst van #${existingIdx + 1} naar #${targetIdx + 1}: ${moved.song}`);
      return;
    }

    removeFromCandidates(key);

    if (mode === 'replace' || !ST.slots[targetIdx]) {
      const displaced = mode === 'replace' ? ST.slots[targetIdx] : null;
      ST.slots[targetIdx] = track;
      if (displaced) addToCandidates(displaced);
      toast(`Geplaatst op #${targetIdx + 1}: ${track.song}`);
    } else {
      // Insert: schuif omlaag; als #N vol is, verhuist het oude #N netjes naar Kandidaten
      const lastSlot = ST.slots[ST.length - 1];
      ST.slots.splice(targetIdx, 0, track);
      const popped = ST.slots.pop();
      if (popped && lastSlot && trackKey(popped) === trackKey(lastSlot)) {
        addToCandidates(popped);
        toast(`Geplaatst op #${targetIdx + 1}. Oud #${ST.length} (${popped.song}) staat nu in Kandidaten.`);
      } else {
        toast(`Ingevoegd op #${targetIdx + 1}: ${track.song}`);
      }
    }

    ST.quickRank = firstEmptyRank();
    saveDraft();
  }

  function moveSlotToRank(fromIdx, newRank1Based) {
    const item = ST.slots[fromIdx];
    if (!item) return;
    const targetIdx = Math.max(0, Math.min(ST.length - 1, (parseInt(newRank1Based, 10) || 1) - 1));
    if (targetIdx === fromIdx) { render(); return; }
    ST.slots.splice(fromIdx, 1);
    ST.slots.splice(targetIdx, 0, item);
    saveDraft();
    toast(`Verplaatst: ${item.song} → #${targetIdx + 1}`);
    render();
  }

  function swapSlots(idxA, idxB) {
    if (idxA < 0 || idxB < 0 || idxA >= ST.length || idxB >= ST.length) return;
    const tmp = ST.slots[idxA];
    ST.slots[idxA] = ST.slots[idxB];
    ST.slots[idxB] = tmp;
    saveDraft();
    render();
  }

  function demoteSlot(idx) {
    const item = ST.slots[idx];
    if (!item) return;
    ST.slots[idx] = null;
    addToCandidates(item);
    ST.quickRank = firstEmptyRank();
    saveDraft();
    toast(`Verplaatst naar Kandidaten: ${item.song}`);
    render();
  }

  function clearSlot(idx) {
    ST.slots[idx] = null;
    ST.quickRank = firstEmptyRank();
    saveDraft();
    render();
  }

  function swapCandidateWithLast(candIdx) {
    const cand = ST.candidates[candIdx];
    if (!cand) return;
    const lastIdx = ST.length - 1;
    const oldLast = ST.slots[lastIdx];
    ST.candidates.splice(candIdx, 1);
    ST.slots[lastIdx] = cand;
    if (oldLast) addToCandidates(oldLast);
    saveDraft();
    toast(`#${ST.length} gewisseld met ${cand.song}`);
    render();
  }

  function resizeList(newLen) {
    const n = parseInt(newLen, 10) || 100;
    if (n === ST.length) return;
    if (n < ST.length) {
      const overflow = ST.slots.slice(n).filter(Boolean);
      if (overflow.length) {
        overflow.forEach(addToCandidates);
        toast(`${overflow.length} nummer(s) boven #${n} verplaatst naar Kandidaten.`);
      }
      ST.slots = ST.slots.slice(0, n);
    } else {
      while (ST.slots.length < n) ST.slots.push(null);
    }
    ST.length = n;
    ST.quickRank = firstEmptyRank();
    saveDraft();
    render();
  }

  function loadExistingList(listIdx) {
    const d = getData();
    const l = d.lists[Number(listIdx)];
    if (!l) return;
    const needed = l.entries.length > 100 ? (l.entries.length > 200 ? 500 : 200) : 100;
    ST.length = Math.max(ST.length, needed);
    ST.slots = new Array(ST.length).fill(null);
    l.entries.forEach(e => {
      const s = d.songs[e.id];
      if (!s) return;
      const idx = e.rank - 1;
      if (idx >= 0 && idx < ST.length) ST.slots[idx] = makeTrackFromSong(s);
    });
    if (l.series === 'Mighty 100' || l.series === 'Epic 100') {
      ST.series = l.series;
    }
    ST.quickRank = firstEmptyRank();
    saveDraft();
    toast(`Ingeladen vanuit "${l.label}" (${l.entries.length} nummers). Pas gerust de doelnaam aan!`);
    render();
  }

  async function importFileToList(file, mode) {
    if (!file) return;
    if (!window.MusicAdmin || !window.MusicAdmin.readAndParseAppleMusicFile) {
      toast('Importmodule is nog niet geladen.');
      return;
    }
    try {
      const parsed = await window.MusicAdmin.readAndParseAppleMusicFile(file);
      if (!parsed.length) {
        toast('Geen nummers herkend. Gebruik een Apple Music .xml of .txt export.');
        return;
      }
      const index = window.MusicAdmin.buildCatalogIndex();
      let matched = 0;
      const converted = parsed.map(t => {
        const res = window.MusicAdmin.matchTrackInCatalog(t, index);
        if (res.match) {
          matched++;
          const base = makeTrackFromSong(res.match);
          if (!base.album && t.album) base.album = t.album;
          if (!base.year && t.year) base.year = t.year;
          return base;
        }
        return {
          songId: null,
          artist: t.artist,
          song: t.song,
          album: t.album || '',
          year: t.year || '',
          epicRank: 0,
          existingRow: 0,
          existingArtist: '',
          existingSong: ''
        };
      });

      if (mode === 'candidates') {
        const existingKeys = new Set();
        ST.slots.forEach(s => { if (s) existingKeys.add(trackKey(s)); });
        ST.candidates.forEach(c => existingKeys.add(trackKey(c)));
        let added = 0;
        converted.forEach(tr => {
          const k = trackKey(tr);
          if (!k || k === '||' || existingKeys.has(k)) return;
          existingKeys.add(k);
          ST.candidates.push(tr);
          added++;
        });
        saveDraft();
        render();
        toast(`${added} nummers toegevoegd aan Kandidaten (${matched} herkend in catalogus).`);
        return;
      }

      // mode === 'slots'
      const seen = new Set();
      ST.slots = new Array(ST.length).fill(null);
      let placed = 0;
      const overflow = [];
      converted.forEach(tr => {
        const k = trackKey(tr);
        if (!k || k === '||' || seen.has(k)) return;
        seen.add(k);
        if (placed < ST.length) {
          ST.slots[placed++] = tr;
        } else {
          overflow.push(tr);
        }
      });

      const candKeys = new Set(ST.candidates.map(trackKey));
      let addedCands = 0;
      overflow.forEach(tr => {
        const k = trackKey(tr);
        if (candKeys.has(k)) return;
        candKeys.add(k);
        ST.candidates.push(tr);
        addedCands++;
      });

      if (!String(ST.listName || '').trim()) {
        ST.listName = file.name.replace(/\.(xml|txt|tsv)$/i, '');
      }
      ST.quickRank = firstEmptyRank();
      saveDraft();
      render();
      toast(addedCands
        ? `${placed} nummers geplaatst (#1–#${placed}), ${addedCands} in Kandidaten (${matched} in catalogus).`
        : `${placed} nummers ingeladen uit ${file.name} (${matched} herkend in catalogus).`);
    } catch (e) {
      toast('Kon bestand niet lezen: ' + e.message);
    }
  }

  async function saveListToSheet() {
    const name = String(ST.listName || '').trim();
    if (!name) { toast('Vul eerst een lijstnaam in (bv. 08.2027 Mighty 100).'); return; }
    const entries = [];
    ST.slots.forEach((t, idx) => {
      if (!t) return;
      entries.push({
        rank: idx + 1,
        artist: t.artist,
        song: t.song,
        album: t.album || '',
        year: t.year || '',
        existingRow: t.existingRow || 0,
        existingArtist: t.existingArtist || '',
        existingSong: t.existingSong || ''
      });
    });
    if (!entries.length) { toast('Zet eerst minstens één nummer op de lijst.'); return; }

    ST.saving = true;
    render();
    try {
      const res = await Api.post({
        action: 'musicImportList',
        listName: name,
        replaceColumn: true,
        entries
      });
      if (!res.success) throw new Error(res.error || 'Opslaan mislukt');
      ST.saving = false;
      toast(`✓ "${res.listName}" opgeslagen in Epic 100 (${res.updatedExisting} gekoppeld, ${res.addedNew} nieuw)!`);
      if (window.MusicApp && window.MusicApp.reload) {
        await window.MusicApp.reload();
      } else {
        render();
      }
    } catch (err) {
      ST.saving = false;
      render();
      toast('Opslaan mislukt: ' + err.message);
    }
  }

  /* ---------- Render ---------- */
  function prevBadge(track, prevMap, curRank) {
    if (!track || !prevMap || prevMap.size === 0) return '';
    if (track.songId === null || track.songId === undefined) return '<span class="badge new">NIEUW</span>';
    const prev = prevMap.get(track.songId);
    if (!prev) return '<span class="badge new">NIEUW</span>';
    const d = prev - curRank;
    if (d > 0) return `<span class="badge up">↑ ${d} <span style="opacity:.75;">(#${prev})</span></span>`;
    if (d < 0) return `<span class="badge down">↓ ${-d} <span style="opacity:.75;">(#${prev})</span></span>`;
    return `<span class="badge">= #${prev}</span>`;
  }

  function render() {
    initIfNeeded();
    const d = getData();
    const filledCount = ST.slots.filter(Boolean).length;
    const prevList = getPrevList();
    const prevMap = getPrevRankMap(prevList);
    const ft = ST.filterText.trim().toLowerCase();

    const listGroups = Object.keys(d.series || {}).sort((a, b) => Math.min(...d.series[a]) - Math.min(...d.series[b]));
    const loadOptions = listGroups.map(g => {
      const isExt = d.series[g].some(i => d.lists[i] && d.lists[i].isExternal);
      return `<optgroup label="${esc(isExt ? 'Extern · ' + g : g)}">${[...d.series[g]].reverse().map(i => `<option value="${i}" ${String(i) === String(ST.loadListIdx) ? 'selected' : ''}>${esc(d.lists[i].label)}</option>`).join('')}</optgroup>`;
    }).join('');

    const visibleIndices = [];
    for (let i = 0; i < ST.length; i++) {
      const t = ST.slots[i];
      if (ST.filterMode === 'filled' && !t) continue;
      if (ST.filterMode === 'empty' && t) continue;
      if (ft) {
        const hay = t ? `${i + 1} ${t.artist} ${t.song} ${t.album}`.toLowerCase() : String(i + 1);
        if (!hay.includes(ft)) continue;
      }
      visibleIndices.push(i);
    }

    const cf = ST.candFilter.trim().toLowerCase();
    const visibleCands = ST.candidates
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => !cf || `${c.artist} ${c.song}`.toLowerCase().includes(cf));

    $('view').innerHTML = `
      <section class="card lc-config">
        <div class="lc-config-grid">
          <div class="lc-config-fields">
            <div class="field-inline">
              <label for="lc-series">Reeks</label>
              <select class="select" id="lc-series">
                <option value="Mighty 100" ${ST.series === 'Mighty 100' ? 'selected' : ''}>Mighty 100</option>
                <option value="Epic 100" ${ST.series === 'Epic 100' ? 'selected' : ''}>Epic 100</option>
                <option value="Andere" ${ST.series === 'Andere' ? 'selected' : ''}>Andere lijst</option>
              </select>
            </div>
            <div class="field-inline">
              <label for="lc-name">Lijstnaam (kolom in Sheet)</label>
              <input class="input" id="lc-name" type="text" value="${esc(ST.listName)}" placeholder="bijv. 08.2027 Mighty 100" style="min-width:220px;" />
            </div>
            <div class="field-inline">
              <label for="lc-len">Lengte</label>
              <select class="select" id="lc-len">
                ${[50, 100, 200, 500].map(n => `<option value="${n}" ${ST.length === n ? 'selected' : ''}>Top ${n}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="export-actions">
            <button class="btn btn-spotify btn-sm" type="button" id="lc-exp-sp" ${filledCount ? '' : 'disabled'}>→ Spotify</button>
            <button class="btn btn-yt btn-sm" type="button" id="lc-exp-yt" ${filledCount ? '' : 'disabled'}>→ YouTube</button>
            <button class="btn btn-sm" type="button" id="lc-save" ${ST.saving || !filledCount ? 'disabled' : ''}>${ST.saving ? 'Opslaan…' : 'Opslaan naar Epic 100'}</button>
          </div>
        </div>

        <div class="lc-load-row">
          <span class="mono">Start vanuit bestaande lijst</span>
          <select class="select" id="lc-load-sel" style="max-width:260px;">
            <option value="">Kies een lijst…</option>
            ${loadOptions}
          </select>
          <button class="btn btn-ghost btn-sm" type="button" id="lc-load-btn">Laad lijst</button>
          <label class="btn btn-ghost btn-sm" style="cursor:pointer;">Laad .xml / .txt<input type="file" id="lc-file-slots" accept=".xml,.txt,.tsv" hidden /></label>
          <button class="btn btn-ghost btn-sm" type="button" id="lc-clear" style="margin-left:auto;">Leegmaken</button>
        </div>

        <div class="lc-progress-strip">
          <span><strong>${filledCount} / ${ST.length}</strong> posities ingevuld · <strong>${ST.candidates.length}</strong> kandidaten${prevList ? ` · vergeleken met <strong>${esc(prevList.label)}</strong>` : ''}</span>
          <span class="mono" style="font-size:10px;">Concept automatisch bewaard</span>
        </div>
      </section>

      <div class="lc-layout">
        <!-- Left: Numbered list -->
        <div>
          <div class="toolbar" style="margin-bottom:10px;">
            <div class="pill-row">
              <button class="pill ${ST.filterMode === 'all' ? 'active' : ''}" type="button" data-lf="all">Alle (${ST.length})</button>
              <button class="pill ${ST.filterMode === 'filled' ? 'active' : ''}" type="button" data-lf="filled">Ingevuld (${filledCount})</button>
              <button class="pill ${ST.filterMode === 'empty' ? 'active' : ''}" type="button" data-lf="empty">Leeg (${ST.length - filledCount})</button>
            </div>
            <input class="input search" id="lc-filter" type="search" value="${esc(ST.filterText)}" placeholder="Filter lijst…" style="min-width:170px;" />
          </div>

          <div class="card card-flush" id="lc-slots-card">
            ${visibleIndices.map(idx => {
              const t = ST.slots[idx];
              const isEditing = !t || ST.editingIdx === idx;
              return `
                <div class="lc-row ${t ? '' : 'is-empty'}" data-slot="${idx}">
                  <input class="lc-rank-input" type="number" min="1" max="${ST.length}" value="${idx + 1}" data-rank-input="${idx}" aria-label="Positie voor rij ${idx + 1}" title="Wijzig getal om nummer naar een andere plaats te verzetten" ${t ? '' : 'disabled'} />
                  <div class="lc-track-cell">
                    ${isEditing ? `
                      <div class="lc-ac-wrap">
                        <input class="input compact" style="width:100%;" type="text" data-slot-search="${idx}" value="${ST.editingIdx === idx && t ? esc(t.artist + ' - ' + t.song) : ''}" placeholder="Zoek uit ${Fmt.int(d.songs.length)} nummers of typ &quot;Artiest - Nummer&quot;…" autocomplete="off" />
                        <div class="lc-ac-list" data-slot-ac="${idx}" hidden></div>
                      </div>
                    ` : `
                      <div class="lc-track-main">
                        <span class="lc-track-title" data-edit-slot="${idx}" title="Klik om te wijzigen">${esc(t.song)}</span>
                        <span class="muted">· ${esc(t.artist)}</span>
                      </div>
                      <div class="lc-track-meta">
                        ${prevBadge(t, prevMap, idx + 1)}
                        ${t.epicRank ? `<span>Epic #${t.epicRank}</span>` : ''}
                        ${t.album ? `<span>${esc(t.album)}</span>` : ''}
                      </div>
                    `}
                  </div>
                  <div class="lc-actions">
                    <button class="lc-icon-btn" type="button" data-mv-up="${idx}" title="Omhoog" ${!t || idx === 0 ? 'disabled' : ''}>▲</button>
                    <button class="lc-icon-btn" type="button" data-mv-dn="${idx}" title="Omlaag" ${!t || idx === ST.length - 1 ? 'disabled' : ''}>▼</button>
                    <button class="lc-icon-btn" type="button" data-demote="${idx}" title="Naar Kandidaten" ${!t ? 'disabled' : ''}>↓</button>
                    <button class="lc-icon-btn danger" type="button" data-clr="${idx}" title="Leegmaken" ${!t ? 'disabled' : ''}>×</button>
                  </div>
                </div>`;
            }).join('') || '<div class="empty">Geen posities in dit filter.</div>'}
          </div>
        </div>

        <!-- Right sticky sidebar: Quick assign + Candidates -->
        <aside class="lc-side">
          <div class="card">
            <h3>Snel toekennen</h3>
            <p class="sec-lead" style="margin-bottom:10px;">Kies een nummer en geef meteen zijn plaats (#) in de lijst.</p>
            <div class="lc-ac-wrap">
              <input class="input" style="width:100%;" id="lc-q-search" type="text" value="${esc(ST.quickQuery)}" placeholder="Zoek artiest/nummer of &quot;Artiest - Nummer&quot;…" autocomplete="off" />
              <div class="lc-ac-list" id="lc-q-ac" hidden></div>
            </div>
            ${ST.quickSelected ? `<div class="muted" style="margin-top:6px;">Gekozen: <strong style="color:var(--ink);">${esc(ST.quickSelected.artist)} — ${esc(ST.quickSelected.song)}</strong></div>` : ''}
            <div class="lc-quick-row">
              <div class="field-inline">
                <label for="lc-q-rank">Plaats #</label>
                <input class="input" id="lc-q-rank" type="number" min="1" max="${ST.length}" value="${ST.quickRank}" style="width:78px;text-align:center;" />
              </div>
              <button class="btn btn-sm" type="button" id="lc-q-assign">Zet op #</button>
              <button class="btn btn-ghost btn-sm" type="button" id="lc-q-cand">+ Kandidaat</button>
            </div>
          </div>

          <div class="card">
            <div class="sec-head" style="margin-bottom:8px;">
              <h3>Kandidaten <span class="badge up">${ST.candidates.length}</span></h3>
              <label class="btn btn-ghost btn-sm" style="cursor:pointer;padding:4px 9px;font-size:11.5px;">+ Uit .xml / .txt<input type="file" id="lc-file-cands" accept=".xml,.txt,.tsv" hidden /></label>
            </div>
            <input class="input compact" id="lc-c-filter" type="search" value="${esc(ST.candFilter)}" placeholder="Filter kandidaten…" style="width:100%;margin-bottom:10px;" />
            <div class="lc-cand-list">
              ${visibleCands.map(({ c, idx }) => `
                <div class="lc-cand">
                  <div class="lc-cand-title">${esc(c.song)}</div>
                  <div class="lc-cand-sub">${esc(c.artist)}${c.epicRank ? ` · Epic #${c.epicRank}` : ''}</div>
                  <div class="lc-cand-controls">
                    <input class="lc-cand-rank" type="number" min="1" max="${ST.length}" value="${firstEmptyRank()}" data-crank="${idx}" aria-label="Plaats voor kandidaat" />
                    <button class="btn btn-sm" type="button" data-cplace="${idx}" style="padding:4px 9px;font-size:11.5px;">Zet op #</button>
                    <button class="btn btn-ghost btn-sm" type="button" data-cswap="${idx}" style="padding:4px 9px;font-size:11.5px;">Wissel #${ST.length}</button>
                    <button class="lc-icon-btn danger" type="button" data-cdel="${idx}" title="Verwijder kandidaat" style="margin-left:auto;">×</button>
                  </div>
                </div>`).join('') || '<p class="muted" style="margin:0;">Nog geen kandidaten in de wachtrij. Voeg er hierboven toe of klik <strong>↓</strong> naast een nummer in de lijst.</p>'}
            </div>
          </div>
        </aside>
      </div>
    `;

    wireEvents();
  }

  function wireAutocomplete(input, dropdown, onPick) {
    let items = [];
    let hl = -1;
    function renderDrop(q) {
      const hits = searchCatalog(q, 10);
      const custom = parseCustomTrack(q);
      items = hits.map(makeTrackFromSong);
      if (custom && !items.some(it => trackKey(it) === trackKey(custom))) {
        items.push({ ...custom, isCustom: true });
      }
      if (!items.length) { dropdown.hidden = true; return; }
      hl = 0;
      dropdown.innerHTML = items.map((it, k) => it.isCustom
        ? `<div class="lc-ac-item is-custom ${k === hl ? 'hl' : ''}" data-ack="${k}"><span>+ Nieuw nummer: ${esc(it.artist)} — ${esc(it.song)}</span></div>`
        : `<div class="lc-ac-item ${k === hl ? 'hl' : ''}" data-ack="${k}"><div><strong>${esc(it.song)}</strong><div class="sub">${esc(it.artist)}${it.album ? ' · ' + esc(it.album) : ''}</div></div>${it.epicRank ? `<span class="badge">#${it.epicRank}</span>` : ''}</div>`
      ).join('');
      dropdown.hidden = false;
    }

    input.addEventListener('input', () => renderDrop(input.value));
    input.addEventListener('focus', () => { if (input.value.trim().length >= 2) renderDrop(input.value); });
    input.addEventListener('keydown', e => {
      if (dropdown.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        hl = Math.max(0, Math.min(items.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1)));
        dropdown.querySelectorAll('[data-ack]').forEach((el, k) => el.classList.toggle('hl', k === hl));
      } else if (e.key === 'Enter' && items.length) {
        e.preventDefault();
        dropdown.hidden = true;
        onPick(items[Math.max(hl, 0)]);
      } else if (e.key === 'Escape') {
        dropdown.hidden = true;
      }
    });
    dropdown.addEventListener('mousedown', e => {
      const it = e.target.closest('[data-ack]');
      if (!it) return;
      e.preventDefault();
      dropdown.hidden = true;
      onPick(items[Number(it.dataset.ack)]);
    });
    input.addEventListener('blur', () => setTimeout(() => { dropdown.hidden = true; }, 140));
  }

  function wireEvents() {
    $('lc-series').addEventListener('change', e => {
      ST.series = e.target.value;
      if (!ST.listName || /mighty 100|epic 100/i.test(ST.listName)) {
        ST.listName = suggestNextListName(ST.series);
      }
      saveDraft();
      render();
    });
    $('lc-name').addEventListener('input', e => { ST.listName = e.target.value; saveDraft(); });
    $('lc-len').addEventListener('change', e => resizeList(e.target.value));
    $('lc-load-sel').addEventListener('change', e => { ST.loadListIdx = e.target.value; });
    $('lc-load-btn').addEventListener('click', () => {
      if (!ST.loadListIdx && ST.loadListIdx !== 0) { toast('Kies eerst een bestaande lijst.'); return; }
      loadExistingList(ST.loadListIdx);
    });
    if ($('lc-file-slots')) $('lc-file-slots').addEventListener('change', e => {
      const f = e.target.files[0];
      e.target.value = '';
      importFileToList(f, 'slots');
    });
    if ($('lc-file-cands')) $('lc-file-cands').addEventListener('change', e => {
      const f = e.target.files[0];
      e.target.value = '';
      importFileToList(f, 'candidates');
    });
    $('lc-save').addEventListener('click', saveListToSheet);
    $('lc-clear').addEventListener('click', () => {
      if (!window.confirm('Wil je de huidige conceptlijst en kandidaten leegmaken?')) return;
      ST.slots = new Array(ST.length).fill(null);
      ST.candidates = [];
      ST.quickRank = 1;
      saveDraft();
      render();
    });
    $('lc-exp-sp').addEventListener('click', () => {
      const tracks = ST.slots.filter(Boolean).map(t => ({ artist: t.artist, song: t.song }));
      if (window.MusicAdmin) window.MusicAdmin.openExport(ST.listName || 'Nieuwe lijst', tracks, 'spotify');
    });
    $('lc-exp-yt').addEventListener('click', () => {
      const tracks = ST.slots.filter(Boolean).map(t => ({ artist: t.artist, song: t.song }));
      if (window.MusicAdmin) window.MusicAdmin.openExport(ST.listName || 'Nieuwe lijst', tracks, 'youtube');
    });

    // Filters
    document.querySelectorAll('[data-lf]').forEach(b => b.addEventListener('click', () => { ST.filterMode = b.dataset.lf; render(); }));
    $('lc-filter').addEventListener('input', e => {
      ST.filterText = e.target.value;
      render();
      const inp = $('lc-filter');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    $('lc-c-filter').addEventListener('input', e => {
      ST.candFilter = e.target.value;
      render();
      const inp = $('lc-c-filter');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });

    // Direct rank change inputs
    document.querySelectorAll('[data-rank-input]').forEach(inp => {
      const apply = () => moveSlotToRank(Number(inp.dataset.rankInput), inp.value);
      inp.addEventListener('change', apply);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    });

    // Row actions
    document.querySelectorAll('[data-edit-slot]').forEach(el => el.addEventListener('click', () => {
      ST.editingIdx = Number(el.dataset.editSlot);
      render();
      const inp = document.querySelector(`[data-slot-search="${ST.editingIdx}"]`);
      if (inp) { inp.focus(); inp.select(); }
    }));
    document.querySelectorAll('[data-mv-up]').forEach(b => b.addEventListener('click', () => swapSlots(Number(b.dataset.mvUp), Number(b.dataset.mvUp) - 1)));
    document.querySelectorAll('[data-mv-dn]').forEach(b => b.addEventListener('click', () => swapSlots(Number(b.dataset.mvDn), Number(b.dataset.mvDn) + 1)));
    document.querySelectorAll('[data-demote]').forEach(b => b.addEventListener('click', () => demoteSlot(Number(b.dataset.demote))));
    document.querySelectorAll('[data-clr]').forEach(b => b.addEventListener('click', () => clearSlot(Number(b.dataset.clr))));

    // Inline slot autocompletes
    document.querySelectorAll('[data-slot-search]').forEach(inp => {
      const idx = Number(inp.dataset.slotSearch);
      const drop = document.querySelector(`[data-slot-ac="${idx}"]`);
      if (!drop) return;
      wireAutocomplete(inp, drop, (track) => {
        ST.editingIdx = null;
        placeTrackAtRank(track, idx + 1, 'replace');
        render();
      });
    });

    // Quick assign widget
    const qInput = $('lc-q-search');
    const qDrop = $('lc-q-ac');
    const qRank = $('lc-q-rank');
    qInput.addEventListener('input', e => { ST.quickQuery = e.target.value; });
    qRank.addEventListener('input', e => { ST.quickRank = parseInt(e.target.value, 10) || 1; });
    wireAutocomplete(qInput, qDrop, (track) => {
      ST.quickSelected = track;
      ST.quickQuery = `${track.artist} - ${track.song}`;
      render();
    });

    function resolveQuickTrack() {
      if (ST.quickSelected) return ST.quickSelected;
      const hits = searchCatalog(qInput.value, 1);
      if (hits.length) return makeTrackFromSong(hits[0]);
      return parseCustomTrack(qInput.value);
    }

    $('lc-q-assign').addEventListener('click', () => {
      const tr = resolveQuickTrack();
      if (!tr) { toast('Zoek eerst een nummer of typ "Artiest - Nummer".'); return; }
      const r = parseInt(qRank.value, 10) || firstEmptyRank();
      placeTrackAtRank(tr, r, 'insert');
      ST.quickSelected = null;
      ST.quickQuery = '';
      render();
      const ni = $('lc-q-search');
      if (ni) ni.focus();
    });
    $('lc-q-cand').addEventListener('click', () => {
      const tr = resolveQuickTrack();
      if (!tr) { toast('Zoek eerst een nummer of typ "Artiest - Nummer".'); return; }
      addToCandidates(tr);
      ST.quickSelected = null;
      ST.quickQuery = '';
      saveDraft();
      toast(`Toegevoegd aan Kandidaten: ${tr.song}`);
      render();
    });

    // Candidates actions
    document.querySelectorAll('[data-cplace]').forEach(btn => btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.cplace);
      const rInp = document.querySelector(`[data-crank="${idx}"]`);
      const targetRank = rInp ? (parseInt(rInp.value, 10) || firstEmptyRank()) : firstEmptyRank();
      const cand = ST.candidates[idx];
      if (!cand) return;
      placeTrackAtRank(cand, targetRank, 'insert');
      render();
    }));
    document.querySelectorAll('[data-cswap]').forEach(btn => btn.addEventListener('click', () => swapCandidateWithLast(Number(btn.dataset.cswap))));
    document.querySelectorAll('[data-cdel]').forEach(btn => btn.addEventListener('click', () => {
      ST.candidates.splice(Number(btn.dataset.cdel), 1);
      saveDraft();
      render();
    }));
  }

  window.ListCreator = { render };
})();
