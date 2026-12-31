/* Private Journal · Music: verkenner rond Epic 100 */
(function () {
  const { esc } = Fmt;
  const $ = (id) => document.getElementById(id);
  const D = { lists: [], songs: [], points: {}, series: {} };
  const UI = { showAll: false, includeExt: false, ultMode: 'epic' };
  const EXT_SERIES = new Set(['Tijdloze', 'Willy 1000', 'KINK 1500', 'Rolling Stone 500', '100 op 1', 'Eigen Kweek', 'Belpop 100', 'Classics 100 / 1000', 'De Lage Landenlijst']);

  /* ---------- data ---------- */
  function isExternalList(l) {
    return !!(l && (l.isExternal || EXT_SERIES.has(l.series)));
  }
  function seriesName(l) {
    if (l.series === 'Epic 100' || l.series === 'Mighty 100' || EXT_SERIES.has(l.series)) return l.series;
    return l.name.replace(/^[\d.\s-]+/, '').trim() || l.name;
  }
  function editionLabel(l) {
    if (l.series === 'Epic 100' || l.series === 'Mighty 100') return `${l.series} ${l.edition}`;
    return l.name;
  }
  function calcUltimateFallback(songs) {
    // Gebruik Sheet-waarden (uc/up/ur) als die er zijn; bereken anders exact volgens dezelfde regel client-side
    const hasSheetUlt = songs.some(s => s.up !== undefined && s.up > 0);
    if (!hasSheetUlt) {
      songs.forEach(s => {
        const vals = Object.values(s.x || {});
        let sum = 0;
        let cnt = 0;
        for (let i = 0; i < vals.length; i++) {
          const rk = vals[i];
          if (rk > 0) {
            cnt++;
            sum += rk <= 100 ? (101 - rk) : (Math.round((100 / rk) * 1000) / 1000);
          }
        }
        s.uc = cnt;
        s.up = Math.round(sum * 1000) / 1000;
      });
      const ranked = songs.filter(s => s.up > 0).sort((a, b) => b.up - a.up);
      let prevPts = null;
      let prevRank = 0;
      ranked.forEach((s, idx) => {
        if (prevPts !== null && s.up === prevPts) s.ur = prevRank;
        else { s.ur = idx + 1; prevRank = idx + 1; prevPts = s.up; }
      });
    }
    return songs.filter(s => (s.up || 0) > 0).sort((a, b) => (b.up - a.up) || ((a.ur || 999999) - (b.ur || 999999)));
  }

  function prepare(raw) {
    D.points = raw.points || {};
    D.sheetUrl = raw.sheetUrl || 'https://docs.google.com/spreadsheets/d/102RTnBmc_twW9coGoataHJwRy-LMGaeC1DiO2kXVLVo/edit';
    D.lists = raw.lists.map((l, idx) => {
      const sr = seriesName(l);
      const ext = isExternalList({ ...l, series: sr });
      return { ...l, idx, series: sr, isExternal: ext, label: editionLabel({ ...l, series: sr }), entries: [] };
    });
    D.songs = raw.songs.map((s, id) => ({
      id, row: s.row || 0, a: s.a, s: s.s, al: s.al || '', y: s.y || '',
      c: s.c || 0, p: s.p || 0, r: s.r || 0,
      uc: s.uc, up: s.up, ur: s.ur,
      x: s.x || {}
    }));
    D.songs.forEach(s => Object.entries(s.x).forEach(([li, rk]) => D.lists[li] && D.lists[li].entries.push({ id: s.id, rank: rk })));
    D.lists.forEach(l => l.entries.sort((a, b) => a.rank - b.rank));
    D.series = {};
    D.lists.forEach(l => (D.series[l.series] = D.series[l.series] || []).push(l.idx));
    Object.values(D.series).forEach(arr => arr.sort((a, b) => D.lists[a].sort - D.lists[b].sort));
    D.lists.forEach(l => {
      const arr = D.series[l.series], pos = arr.indexOf(l.idx);
      l.prev = pos > 0 ? arr[pos - 1] : null;
      l.editionsBefore = arr.slice(0, pos);
    });
    D.personalLists = D.lists.filter(l => !l.isExternal);
    D.externalLists = D.lists.filter(l => l.isExternal);
    D.pointsLists = D.lists.filter(l => l.inPoints).length;
    D.personalCharted = D.songs.filter(s => s.p > 0 || Object.keys(s.x).some(li => D.lists[li] && !D.lists[li].isExternal));
    D.charted = D.songs.filter(s => s.p > 0 || Object.keys(s.x).length);
    D.ultimate = D.songs.filter(s => s.p > 0).sort((a, b) => b.p - a.p || a.r - b.r);
    D.ultimateAll = calcUltimateFallback(D.songs);
  }
  const activeLists = () => UI.includeExt ? D.lists : D.personalLists;
  const activeCharted = () => UI.includeExt ? D.charted : D.personalCharted;
  const scopeToggleHtml = () => D.externalLists && D.externalLists.length
    ? `<div class="seg" role="tablist" aria-label="Lijstbereik"><button type="button" class="${!UI.includeExt ? 'active' : ''}" data-scope="personal">Mijn lijsten</button><button type="button" class="${UI.includeExt ? 'active' : ''}" data-scope="all">Incl. extern</button></div>`
    : '';
  const leadText = () => D.externalLists && D.externalLists.length
    ? `${Fmt.int(D.personalCharted.length)} persoonlijke nummers in ${D.personalLists.length} eigen lijsten + ${D.externalLists.length} externe lijsten, live uit Google Sheets.`
    : `${Fmt.int(D.charted.length)} genoteerde nummers in ${D.lists.length} lijsten, live uit Google Sheets.`;
  const isLive = (t) => window.Tijdloze ? window.Tijdloze.isLiveVersion(t) : false;
  const song = (id) => D.songs[id];
  const latestList = () => {
    const pool = D.personalLists && D.personalLists.length ? D.personalLists : D.lists;
    return pool.reduce((a, b) => (b.sort > a.sort ? b : a));
  };
  const songLink = (s) => `<a class="link" href="#nummer/${s.id}">${esc(s.s)}</a>`;
  const songCell = (s) => {
    const yr = s.y || (s.tz && s.tz.year) || '';
    const subParts = [];
    if (s.al) subParts.push(esc(s.al));
    if (yr) subParts.push(esc(yr));
    const liveBadge = isLive(s.s) ? ' <span class="badge live-tag">LIVE</span>' : '';
    return `<strong>${esc(s.s)}</strong>${liveBadge}${subParts.length ? `<div class="muted" style="font-size:12px">${subParts.join(' · ')}</div>` : ''}`;
  };
  const artistLink = (name) => `<a class="link" href="#artiesten/${encodeURIComponent(name)}">${esc(name)}</a>`;
  const spotify = (s) => (s.tz && s.tz.sp)
    ? `https://open.spotify.com/track/${encodeURIComponent(s.tz.sp)}`
    : `https://open.spotify.com/search/${encodeURIComponent(s.a + ' ' + s.s)}`;
  const kpi = (label, val, sub, cls = '') => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-val ${cls}">${val}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;

  function listSelect(id, selected) {
    const rank = n => {
      if (n === 'Mighty 100') return 0;
      if (n === 'Epic 100') return 1;
      if (!EXT_SERIES.has(n)) return 2;
      if (n === 'Tijdloze') return 10;
      if (n === 'Willy 1000') return 11;
      if (n === 'KINK 1500') return 12;
      if (n === 'Rolling Stone 500') return 13;
      if (n === 'Belpop 100') return 14;
      if (n === 'Classics 100 / 1000') return 15;
      if (n === 'De Lage Landenlijst') return 16;
      if (n === '100 op 1') return 17;
      if (n === 'Eigen Kweek') return 18;
      return 19;
    };
    const groups = Object.keys(D.series).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return `<select class="select" id="${id}">` + groups.map(g =>
      `<optgroup label="${esc(EXT_SERIES.has(g) ? 'Extern · ' + g : g)}">` + [...D.series[g]].reverse().map(i => `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(D.lists[i].label)}</option>`).join('') + '</optgroup>'
    ).join('') + '</select>';
  }

  function movement(l, e) {
    if (l.prev === null) return '<span class="muted">—</span>';
    const s = song(e.id), prevRank = s.x[l.prev];
    if (prevRank) {
      const d = prevRank - e.rank;
      return d > 0 ? `<span class="badge up">↑ ${d}</span>` : d < 0 ? `<span class="badge down">↓ ${-d}</span>` : '<span class="badge">=</span>';
    }
    return l.editionsBefore.some(i => s.x[i]) ? '<span class="badge back">TERUG</span>' : '<span class="badge new">NIEUW</span>';
  }

  const exportBtns = (key) => `<div class="export-actions"><button class="btn btn-spotify btn-sm" type="button" data-exp-btn="spotify" data-exp-key="${esc(key)}">→ Spotify-playlist</button><button class="btn btn-yt btn-sm" type="button" data-exp-btn="youtube" data-exp-key="${esc(key)}">→ YouTube Music</button></div>`;
  const EXP_LISTS = {};
  function regExport(key, title, songs) {
    EXP_LISTS[key] = { title, tracks: songs.map(s => ({ artist: s.a, song: s.s })) };
    return exportBtns(key);
  }

  /* ---------- views ---------- */
  function viewLijsten(arg) {
    const l = D.lists[arg !== undefined && D.lists[arg] ? Number(arg) : latestList().idx];
    const prev = l.prev !== null ? D.lists[l.prev] : null;
    const newCount = prev ? l.entries.filter(e => !l.editionsBefore.some(i => song(e.id).x[i])).length : null;
    const backCount = prev ? l.entries.filter(e => !song(e.id).x[l.prev] && l.editionsBefore.some(i => song(e.id).x[i])).length : null;
    const dropped = prev ? prev.entries.filter(e => !song(e.id).x[l.idx]) : [];
    const artists = new Set(l.entries.map(e => song(e.id).a)).size;
    const rows = UI.showAll ? l.entries : l.entries.slice(0, 100);
    const expHtml = regExport('list', l.label, l.entries.map(e => song(e.id)));
    $('view').innerHTML = `
      <div class="toolbar"><div class="filters">${listSelect('sel-list', l.idx)}<span class="mono">${prev ? 'Vergeleken met ' + esc(prev.label) : 'Losse lijst'}</span></div>
        ${expHtml}</div>
      <section class="sec grid-4">
        ${kpi('Nummers', Fmt.int(l.entries.length), '', 'accent')}
        ${kpi('Nieuwkomers', newCount === null ? '—' : Fmt.int(newCount), prev ? 'nooit eerder in de reeks' : '')}
        ${kpi('Terug van weg', backCount === null ? '—' : Fmt.int(backCount), prev ? 'eerder genoteerd, vorige keer niet' : '')}
        ${kpi('Artiesten', Fmt.int(artists))}
      </section>
      ${prev ? `<section class="sec card"><h3>Top 10 door de edities heen</h3><p class="sec-lead">Positie van de huidige top 10 in de vorige edities van ${esc(l.series)}.</p><div class="chart-box tall"><canvas id="c-bump"></canvas></div></section>` : ''}
      <section class="sec">
        <div class="sec-head"><div><h2>${esc(l.label)}</h2><p class="sec-lead">Klik op een nummer voor het volledige verloop.</p></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">#</th><th>Beweging</th><th>Artiest</th><th>Nummer</th><th class="num">${l.isExternal ? 'Ultimate Rank' : 'Epic Rank'}</th><th class="num">${l.isExternal ? 'Ultimate Points' : 'Epic Points'}</th></tr></thead>
          <tbody>${rows.map(e => {
            const s = song(e.id);
            const rCell = l.isExternal ? (s.ur && s.up ? '#' + s.ur : '—') : (s.r && s.p ? '#' + s.r : '—');
            const pCell = l.isExternal ? (s.up ? Fmt.dec(s.up, 3) : '—') : (s.p ? Fmt.int(s.p) : '—');
            return `<tr class="click" data-song="${s.id}"><td class="num"><span class="rank">${e.rank}</span></td><td>${movement(l, e)}</td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${rCell}</td><td class="num">${pCell}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
        ${l.entries.length > 100 ? `<div class="pager"><span>${UI.showAll ? 'Alle' : 'Eerste 100 van'} ${l.entries.length} nummers</span><button class="btn btn-ghost" id="btn-all">${UI.showAll ? 'Toon top 100' : 'Toon alles'}</button></div>` : ''}</div>
      </section>
      ${dropped.length ? `<section class="sec"><div class="sec-head"><div><h2>Uitvallers</h2><p class="sec-lead">Stonden in ${esc(prev.label)}, nu niet meer.</p></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean"><thead><tr><th class="num">Vorige #</th><th>Artiest</th><th>Nummer</th></tr></thead>
        <tbody>${dropped.map(e => { const s = song(e.id); return `<tr class="click" data-song="${s.id}"><td class="num">${e.rank}</td><td>${esc(s.a)}</td><td>${esc(s.s)}</td></tr>`; }).join('')}</tbody></table></div></div></section>` : ''}`;
    $('sel-list').onchange = e => { UI.showAll = false; location.hash = `lijsten/${e.target.value}`; };
    if ($('btn-all')) $('btn-all').onclick = () => { UI.showAll = !UI.showAll; viewLijsten(l.idx); };
    if (prev) {
      const eds = [...l.editionsBefore.slice(-7), l.idx];
      const top = l.entries.slice(0, 10);
      Charts.draw('c-bump', {
        type: 'line',
        data: { labels: eds.map(i => D.lists[i].edition), datasets: top.map((e, k) => {
          const s = song(e.id), col = Charts.C.series[k % Charts.C.series.length];
          return { label: `${e.rank}. ${s.s}`, data: eds.map(i => s.x[i] || null), borderColor: col, backgroundColor: col, borderWidth: k < 3 ? 3 : 1.5, spanGaps: false };
        }) },
        options: { plugins: { legend: { position: 'right', labels: { font: { size: 11 } } } }, scales: { y: { reverse: true, min: 1, title: { display: true, text: 'positie' } }, x: { grid: { display: false } } } }
      });
    }
  }

  function streaks(s) {
    let best = { len: 0 };
    Object.entries(D.series).forEach(([name, arr]) => {
      if (arr.length < 2) return;
      let cur = 0, start = null;
      arr.forEach((i, k) => {
        if (s.x[i]) { if (!cur) start = k; cur++; if (cur > best.len) best = { len: cur, series: name, from: D.lists[arr[start]].edition, to: D.lists[i].edition }; }
        else cur = 0;
      });
    });
    return best;
  }

  function viewNummer(arg) {
    const s = arg !== undefined && D.songs[arg] ? song(Number(arg)) : null;
    $('view').innerHTML = `
      <div class="suggest" style="max-width:560px">
        <input class="input search" id="q-song" style="width:100%" type="search" placeholder="Zoek een nummer of artiest…" autocomplete="off">
        <div class="suggest-list" id="sug" hidden></div>
      </div>
      <div id="song-detail"></div>`;
    wireSearch();
    if (!s) {
      const picks = D.ultimate.slice(0, 12);
      $('song-detail').innerHTML = `<section class="sec"><div class="sec-head"><div><h2>Snel naar</h2><p class="sec-lead">De top 12 van je ultieme lijst.</p></div></div>
        <div class="card card-flush"><table class="clean"><tbody>${picks.map(p => `<tr class="click" data-song="${p.id}"><td class="num"><span class="rank">${p.r}</span></td><td>${esc(p.a)}</td><td><strong>${esc(p.s)}</strong></td><td class="num">${Fmt.int(p.p)} pt</td></tr>`).join('')}</tbody></table></div></section>`;
      return;
    }
    const notes = Object.entries(s.x).map(([i, rk]) => ({ l: D.lists[i], rk })).sort((a, b) => a.l.sort - b.l.sort);
    const best = [...notes].sort((a, b) => a.rk - b.rk)[0];
    const st = streaks(s);
    const tz = s.tz || null;
    const am = (D.artistMeta && D.artistMeta[s.a]) || null;
    const yr = s.y || (tz && tz.year) || '';
    const alb = s.al || (tz && tz.album) || '';
    const metaLine = [];
    if (alb) metaLine.push(`Album: ${esc(alb)}`);
    if (yr) metaLine.push(`Jaar: ${esc(yr)}`);
    if (am && am.countryName) metaLine.push(`${am.flag ? am.flag + ' ' : ''}${esc(am.countryName)}`);
    const liveBadge = isLive(s.s) ? ' <span class="badge live-tag">LIVE</span>' : '';
    const extLinks = [
      `<a class="link" href="${spotify(s)}" target="_blank" rel="noopener">${tz && tz.sp ? 'Spotify ↗' : 'Zoek op Spotify ↗'}</a>`
    ];
    if (tz && tz.yt) extLinks.push(`<a class="link" href="https://youtu.be/${encodeURIComponent(tz.yt)}" target="_blank" rel="noopener">YouTube ↗</a>`);
    if (tz && tz.url) extLinks.push(`<a class="link" href="${esc(tz.url)}" target="_blank" rel="noopener">tijdloze.rocks ↗</a>`);

    const tzStrip = tz ? `
      <div class="tz-strip">
        <span><strong>De Tijdloze (StuBru)</strong> · beste <strong>#${tz.best}</strong> · ${tz.n100 ? `${tz.n100}× in Tijdloze 100` : `${tz.count}× in Countdown`}${tz.latestYear ? ` · laatst #${tz.latestRank} (${tz.latestYear})` : ''}</span>
        <a class="link" href="${esc(tz.url)}" target="_blank" rel="noopener">Bekijk op tijdloze.rocks ↗</a>
      </div>` : '';

    $('song-detail').innerHTML = `
      <section class="sec card">
        <div class="profile-head">
          <div>
            <p class="eyebrow">${artistLink(s.a)}</p>
            <h2>${esc(s.s)}${liveBadge}</h2>
            ${metaLine.length ? `<p class="sec-lead">${metaLine.join(' · ')}</p>` : ''}
          </div>
          <div class="tz-links">${extLinks.join('')}</div>
        </div>
        ${tzStrip}
      </section>
      <section class="sec grid-4">
        ${kpi('Epic Rank', s.p ? '#' + s.r : '—', s.p ? `van ${Fmt.int(D.ultimate.length)} nummers met punten` : 'nog geen punten', 'accent')}
        ${kpi('Epic Points', s.p ? Fmt.int(s.p) : '0', `uit ${D.pointsLists} Epic- en Mighty-lijsten`)}
        ${kpi('Noteringen', Fmt.int(notes.length), `in ${D.lists.length} lijsten`)}
        ${kpi('Beste notering', best ? '#' + best.rk : '—', best ? esc(best.l.label) : '')}
      </section>
      <div class="kpi-strip">
        <span>Ultimate Rank <strong>${s.ur && s.up ? '#' + s.ur : '—'}</strong></span>
        <span>Ultimate Points <strong>${s.up ? Fmt.dec(s.up, 3) + ' pt' : '0'}</strong></span>
        <span>Ultimate Count <strong>${s.uc ? Fmt.int(s.uc) + ' lijsten' : '—'}</strong></span>
        <span>Eerste notering <strong>${notes[0] ? esc(notes[0].l.label) : '—'}</strong></span>
        <span>Laatste notering <strong>${notes.length ? esc(notes[notes.length - 1].l.label) : '—'}</strong></span>
        <span>Langste reeks <strong>${st.len ? `${st.len} edities op rij in ${esc(st.series)} (${esc(st.from)} – ${esc(st.to)})` : '—'}</strong></span>
      </div>
      <section class="sec card">
        <div class="sec-head" style="margin-bottom:8px;">
          <div>
            <h3>Positieverloop</h3>
            <p class="sec-lead">Per reeks door de jaren heen. #1 staat bovenaan; een onderbreking betekent niet genoteerd.</p>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;">
            ${notes.some(n => n.l.isExternal) ? `<label class="tz-toggle"><input type="checkbox" id="chk-ext-lines" /> Toon externe lijsten</label>` : ''}
            ${tz && tz.history && tz.history.length ? `<label class="tz-toggle"><input type="checkbox" id="chk-tz-line" /> Toon De Tijdloze (StuBru)</label>` : ''}
          </div>
        </div>
        <div class="chart-box tall"><canvas id="c-song"></canvas></div>
      </section>
      <section class="sec"><div class="sec-head"><div><h2>Alle noteringen</h2></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th>Lijst</th><th>Reeks</th><th class="num">Positie</th><th class="num">Punten</th></tr></thead>
          <tbody>${[...notes].reverse().map(n => `<tr class="click" data-list="${n.l.idx}"><td>${esc(n.l.label)}${n.l.isExternal ? ' <span class="badge back" style="font-size:9.5px;">Extern</span>' : ''}</td><td class="muted">${esc(n.l.series)}</td><td class="num"><span class="rank">${n.rk}</span></td><td class="num">${n.l.inPoints && D.points[n.rk] ? Fmt.int(D.points[n.rk]) : '<span class="muted">telt niet mee</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nog geen noteringen.</td></tr>'}</tbody>
        </table></div></div></section>`;
    const toX = (l) => Math.floor(l.sort / 100) + ((l.sort % 100) - 1) / 12;
    const buildSeriesDatasets = (includeExt) => Object.entries(D.series)
      .filter(([name, arr]) => arr.length > 1 && (includeExt || !EXT_SERIES.has(name)) && arr.some(i => s.x[i]))
      .map(([name, arr], k) => {
        const isExt = EXT_SERIES.has(name);
        const col = name === 'Mighty 100' ? Charts.C.dirk
          : name === 'Epic 100' ? Charts.C.warm
          : name === 'Tijdloze' ? '#8C857B'
          : name === 'Willy 1000' ? '#A45D5D'
          : name === 'KINK 1500' ? '#5A6D9A'
          : name === 'Rolling Stone 500' ? '#6B8B6E'
          : name === 'Belpop 100' ? '#9C6B30'
          : name === 'Classics 100 / 1000' ? '#6D5C8A'
          : name === 'De Lage Landenlijst' ? '#4F7A6E'
          : name === '100 op 1' ? '#8C4E5D'
          : name === 'Eigen Kweek' ? '#707B4A'
          : Charts.C.series[(k + 2) % Charts.C.series.length];
        return {
          label: name,
          data: arr.map(i => ({ x: toX(D.lists[i]), y: s.x[i] || null, lbl: D.lists[i].label })),
          borderColor: col,
          backgroundColor: col,
          borderDash: isExt ? [5, 4] : undefined,
          borderWidth: isExt ? 1.8 : 2.5,
          spanGaps: false,
          pointRadius: isExt ? 2.5 : 4
        };
      });
    const drawSongChart = (showTz, showExt) => {
      const ds = buildSeriesDatasets(showExt);
      const hasTzSeries = showExt && ds.some(d => d.label === 'Tijdloze');
      if (showTz && !hasTzSeries && tz && tz.history && tz.history.length) {
        const pts = tz.n100 > 0 ? tz.history.filter(([, pos]) => pos <= 100) : tz.history;
        ds.push({
          label: tz.n100 > 0 ? 'De Tijdloze 100 (StuBru)' : 'De Tijdloze Countdown',
          data: pts.map(([y, pos]) => ({ x: y + 11 / 12, y: pos, lbl: `De Tijdloze ${y}` })),
          borderColor: '#8C857B',
          backgroundColor: '#8C857B',
          borderDash: [5, 4],
          borderWidth: 2,
          spanGaps: false,
          pointRadius: 3
        });
      }
      Charts.draw('c-song', {
        type: 'line', data: { datasets: ds },
        options: {
          parsing: false,
          plugins: { tooltip: { callbacks: { title: c => c[0].raw.lbl, label: c => `${c.dataset.label}: #${c.raw.y}` } } },
          scales: { x: { type: 'linear', ticks: { stepSize: 1, callback: v => Math.floor(v) === v ? v : '' }, grid: { display: false } }, y: { reverse: true, min: 1, title: { display: true, text: 'positie' } } }
        }
      });
    };
    const redraw = () => drawSongChart(
      !!($('chk-tz-line') && $('chk-tz-line').checked),
      !!($('chk-ext-lines') && $('chk-ext-lines').checked)
    );
    redraw();
    if ($('chk-tz-line')) $('chk-tz-line').onchange = redraw;
    if ($('chk-ext-lines')) $('chk-ext-lines').onchange = redraw;
  }

  function wireSearch() {
    const q = $('q-song'), sug = $('sug');
    let hl = -1, results = [];
    const run = () => {
      const t = q.value.trim().toLowerCase();
      if (t.length < 2) { sug.hidden = true; return; }
      results = D.songs.map(s => {
        const hay = `${s.a} ${s.s} ${s.al}`.toLowerCase();
        const i = hay.indexOf(t);
        return i < 0 ? null : { s, score: (s.s.toLowerCase().startsWith(t) || s.a.toLowerCase().startsWith(t) ? 0 : 1) * 1e6 - s.p };
      }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 12).map(r => r.s);
      hl = -1;
      sug.innerHTML = results.map((s, k) => `<div data-k="${k}"><strong>${esc(s.s)}</strong> <span class="sub">· ${esc(s.a)}${s.p ? ` · #${s.r}` : ''}</span></div>`).join('') || '<div class="sub">Geen resultaten</div>';
      sug.hidden = false;
    };
    q.oninput = run;
    q.onkeydown = e => {
      const items = sug.querySelectorAll('[data-k]');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); hl = Math.max(0, Math.min(items.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1)));
        items.forEach((it, k) => it.classList.toggle('hl', k === hl));
      } else if (e.key === 'Enter' && results.length) { location.hash = `nummer/${results[Math.max(hl, 0)].id}`; }
    };
    sug.onclick = e => { const it = e.target.closest('[data-k]'); if (it) location.hash = `nummer/${results[it.dataset.k].id}`; };
    document.addEventListener('click', e => { if (!e.target.closest('.suggest')) sug.hidden = true; }, { once: true });
  }

  function viewUltiem() {
    const modeToggle = `<div class="toolbar" style="margin-bottom:14px;"><div class="seg" role="tablist" aria-label="Scoremodus">
      <button type="button" class="${UI.ultMode === 'epic' ? 'active' : ''}" data-ult-mode="epic">Epic 100 (eigen lijsten)</button>
      <button type="button" class="${UI.ultMode === 'ultimate' ? 'active' : ''}" data-ult-mode="ultimate">Ultimate 100 (alle lijsten)</button>
    </div></div>`;

    if (UI.ultMode === 'ultimate') {
      const listAll = D.ultimateAll || [];
      const top = listAll.filter(s => (s.ur || 999999) <= 100);
      const bubble = listAll.filter(s => (s.ur || 999999) > 100).slice(0, 20);
      const cutoff = top.length ? top[top.length - 1].up : 0;
      const gap12 = listAll.length > 1 ? Math.round((listAll[0].up - listAll[1].up) * 1000) / 1000 : 0;
      const artists = new Set(top.map(s => s.a)).size;
      const chartSet = [...top, ...bubble];
      $('view').innerHTML = `
        ${modeToggle}
        <div class="note-strip"><strong>Hoe werkt Ultimate Points?</strong> Alle <strong>${D.lists.length}</strong> lijsten in je sheet tellen mee (eigen + Tijdloze, Willy 1000, KINK 1500, Rolling Stone 500). Posities <strong>#1–#100</strong> leveren 100 t/m 1 punt op; alles onder #100 levert <strong>100 / positie</strong> op (&lt; 1 punt, tot 3 decimalen — bv. #101 = 0,990 · #200 = 0,500 · #500 = 0,200 · #1000 = 0,100 · #2000 = 0,050).</div>
        <section class="sec grid-4">
          ${kpi('Grens Ultimate 100', Fmt.dec(cutoff, 3) + ' pt', 'punten van plaats 100', 'accent')}
          ${kpi('Leider', top[0] ? esc(top[0].s) : '—', top[0] ? esc(top[0].a) : '', 'small')}
          ${kpi('Kloof #1 – #2', Fmt.dec(gap12, 3) + ' pt')}
          ${kpi('Artiesten in top 100', Fmt.int(artists), `${Fmt.int(listAll.length)} nummers met score`)}
        </section>
        <section class="sec card"><h3>Ultimate Points per positie</h3><p class="sec-lead">Top 100 in teal, plaatsen 101–120 in goud.</p><div class="chart-box"><canvas id="c-ult"></canvas></div></section>
        <section class="sec"><div class="sec-head"><div><h2>De Ultimate 100</h2><p class="sec-lead">Alle ${D.lists.length} lijsten gecombineerd (gerangschikt op Ultimate Points).</p></div>${regExport('ultiem-all', 'De Ultimate 100 (Alle lijsten)', top)}</div>
          <div class="card card-flush"><div class="table-wrap"><table class="clean">
            <thead><tr><th class="num">#</th><th>Artiest</th><th>Nummer</th><th class="num">Ultimate Points</th><th class="num">Kloof ↑</th><th class="num">Count</th><th class="num">Beste</th><th class="num">Epic Rank</th></tr></thead>
            <tbody>${top.map((s, k) => {
              const best = Math.min(...Object.values(s.x));
              const gap = k > 0 ? Math.round((top[k - 1].up - s.up) * 1000) / 1000 : 0;
              return `<tr class="click" data-song="${s.id}"><td class="num"><span class="rank">${s.ur}</span></td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${Fmt.dec(s.up, 3)}</td><td class="num muted">${k ? (gap ? '−' + Fmt.dec(gap, 3) : '=') : '—'}</td><td class="num">${s.uc || Object.keys(s.x).length}</td><td class="num">${isFinite(best) ? '#' + best : '—'}</td><td class="num">${s.p ? '#' + s.r : '<span class="muted">—</span>'}</td></tr>`;
            }).join('')}</tbody></table></div></div></section>
        <section class="sec"><div class="sec-head"><div><h2>Op de wip</h2><p class="sec-lead">Plaatsen 101 tot 120, en hoeveel punten ze tekortkomen voor de Ultimate 100.</p></div></div>
          <div class="card card-flush"><div class="table-wrap"><table class="clean">
            <thead><tr><th class="num">#</th><th>Artiest</th><th>Nummer</th><th class="num">Ultimate Points</th><th class="num">Tekort</th></tr></thead>
            <tbody>${bubble.map(s => `<tr class="click" data-song="${s.id}"><td class="num">${s.ur}</td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${Fmt.dec(s.up, 3)}</td><td class="num">${Fmt.dec(Math.max(0, cutoff - s.up), 3)}</td></tr>`).join('')}</tbody>
          </table></div></div></section>`;
      Charts.draw('c-ult', {
        type: 'bar',
        data: { labels: chartSet.map(s => s.ur), datasets: [{ label: 'Ultimate Points', data: chartSet.map(s => s.up), backgroundColor: chartSet.map(s => s.ur <= 100 ? Charts.C.dirk : Charts.C.warm), barPercentage: 1, categoryPercentage: 0.9 }] },
        options: { plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => { const s = chartSet[c[0].dataIndex]; return `#${s.ur} ${s.a} – ${s.s}`; }, label: c => `${Fmt.dec(c.parsed.y, 3)} punten` } } }, scales: { x: { ticks: { maxTicksLimit: 12 }, grid: { display: false } }, y: { beginAtZero: true } } }
      });
      return;
    }

    const top = D.ultimate.filter(s => s.r <= 100);
    const bubble = D.ultimate.filter(s => s.r > 100).slice(0, 20);
    const cutoff = top.length ? top[top.length - 1].p : 0;
    const gap12 = D.ultimate.length > 1 ? D.ultimate[0].p - D.ultimate[1].p : 0;
    const artists = new Set(top.map(s => s.a)).size;
    const tzOverlap = top.filter(s => s.tz).length;
    const pts1 = D.points[1], pts100 = D.points[100];
    $('view').innerHTML = `
      ${modeToggle}
      <div class="note-strip"><strong>Hoe werkt Epic Points?</strong> Elke notering in een van de ${D.pointsLists} Epic 100- en Mighty 100-lijsten levert punten op volgens de tabel <em>1-100</em>${pts1 ? ` (#1 = ${Fmt.int(pts1)} punten${pts100 ? `, #100 = ${Fmt.int(pts100)}` : ''})` : ''}. De som bepaalt de Epic Rank. Genrelijsten, Top 500 en Live 'n' Loud tellen niet mee.</div>
      <section class="sec grid-4">
        ${kpi('Grens top 100', Fmt.int(cutoff) + ' pt', 'punten van plaats 100', 'accent')}
        ${kpi('Leider', top[0] ? esc(top[0].s) : '—', top[0] ? esc(top[0].a) : '', 'small')}
        ${kpi('Kloof #1 – #2', Fmt.int(gap12) + ' pt')}
        ${kpi('Artiesten in top 100', Fmt.int(artists), D.tijdloze && D.tijdloze.loaded ? `${tzOverlap} / ${top.length} ook in De Tijdloze` : '')}
      </section>
      <section class="sec card"><h3>Punten per positie</h3><p class="sec-lead">Top 100 in teal, de twintig nummers die op de wip staan in goud.</p><div class="chart-box"><canvas id="c-ult"></canvas></div></section>
      <section class="sec"><div class="sec-head"><div><h2>De ultieme 100</h2><p class="sec-lead">Gerangschikt op Epic Points.</p></div>${regExport('ultiem', 'De Ultieme 100', top)}</div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">#</th><th>Artiest</th><th>Nummer</th><th class="num">Punten</th><th class="num">Kloof ↑</th><th class="num">Noteringen</th><th class="num">Beste</th><th class="num">Tijdloze</th></tr></thead>
          <tbody>${top.map((s, k) => {
            const best = Math.min(...Object.values(s.x));
            const gap = k > 0 ? top[k - 1].p - s.p : 0;
            const tzCell = s.tz && s.tz.best ? `<span class="badge ${s.tz.best <= 100 ? 'up' : ''}" title="Beste positie in De Tijdloze (StuBru)">#${s.tz.best}</span>` : '<span class="muted">—</span>';
            return `<tr class="click" data-song="${s.id}"><td class="num"><span class="rank">${s.r}</span></td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${Fmt.int(s.p)}</td><td class="num muted">${k ? (gap ? '−' + Fmt.int(gap) : '=') : '—'}</td><td class="num">${Object.keys(s.x).length}</td><td class="num">${isFinite(best) ? '#' + best : '—'}</td><td class="num">${tzCell}</td></tr>`;
          }).join('')}</tbody></table></div></div></section>
      <section class="sec"><div class="sec-head"><div><h2>Op de wip</h2><p class="sec-lead">Plaatsen 101 tot 120, en hoeveel punten ze tekortkomen voor de top 100.</p></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">#</th><th>Artiest</th><th>Nummer</th><th class="num">Punten</th><th class="num">Tekort</th></tr></thead>
          <tbody>${bubble.map(s => `<tr class="click" data-song="${s.id}"><td class="num">${s.r}</td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${Fmt.int(s.p)}</td><td class="num">${Fmt.int(cutoff - s.p + 1)}</td></tr>`).join('')}</tbody>
        </table></div></div></section>`;
    const chartSet = [...top, ...bubble];
    Charts.draw('c-ult', {
      type: 'bar',
      data: { labels: chartSet.map(s => s.r), datasets: [{ label: 'Epic Points', data: chartSet.map(s => s.p), backgroundColor: chartSet.map(s => s.r <= 100 ? Charts.C.dirk : Charts.C.warm), barPercentage: 1, categoryPercentage: 0.9 }] },
      options: { plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => { const s = chartSet[c[0].dataIndex]; return `#${s.r} ${s.a} – ${s.s}`; }, label: c => `${Fmt.int(c.parsed.y)} punten` } } }, scales: { x: { ticks: { maxTicksLimit: 12 }, grid: { display: false } }, y: { beginAtZero: true } } }
    });
  }

  function artistStats() {
    const m = {};
    const pool = activeCharted();
    pool.forEach(s => {
      const a = m[s.a] = m[s.a] || { name: s.a, points: 0, songs: 0, top100: 0, notes: 0, best: null };
      a.points += s.p; a.songs++;
      a.notes += Object.keys(s.x).filter(li => UI.includeExt || (D.lists[li] && !D.lists[li].isExternal)).length;
      if (s.p && s.r <= 100) a.top100++;
      if (!a.best || s.p > a.best.p) a.best = s;
    });
    return Object.values(m).sort((a, b) => b.points - a.points || b.notes - a.notes);
  }

  function viewArtiesten(arg) {
    const stats = artistStats();
    const name = arg ? decodeURIComponent(arg) : null;
    const a = name ? stats.find(x => x.name === name) : null;
    if (a) {
      const songs = D.charted.filter(s => s.a === a.name).sort((x, y) => y.p - x.p || Object.keys(y.x).length - Object.keys(x.x).length);
      const perSeries = {};
      songs.forEach(s => Object.keys(s.x).forEach(i => { const sr = D.lists[i].series; perSeries[sr] = (perSeries[sr] || 0) + 1; }));
      const am = (D.artistMeta && D.artistMeta[a.name]) || null;
      const aLinks = [];
      if (am && (am.wikiNl || am.wikiEn)) aLinks.push(`<a class="link" href="${esc(am.wikiNl || am.wikiEn)}" target="_blank" rel="noopener">Wikipedia ↗</a>`);
      if (am && am.url) aLinks.push(`<a class="link" href="${esc(am.url)}" target="_blank" rel="noopener">tijdloze.rocks ↗</a>`);
      $('view').innerHTML = `
        <p><a class="link" href="#artiesten">← Alle artiesten</a></p>
        <section class="sec card">
          <div class="profile-head">
            <div>
              <p class="eyebrow">Artiest${am && am.countryName ? ` · ${am.flag ? am.flag + ' ' : ''}${esc(am.countryName)}` : ''}</p>
              <h2>${esc(a.name)}</h2>
              ${aLinks.length ? `<div class="tz-links" style="margin-top:6px;">${aLinks.join('')}</div>` : ''}
            </div>
            ${regExport('artist', a.name + ' — Epic 100', songs)}
          </div>
        </section>
        <section class="sec grid-4">
          ${kpi('Totale punten', Fmt.int(a.points), `#${stats.indexOf(a) + 1} van ${stats.length} artiesten`, 'accent')}
          ${kpi('Nummers', Fmt.int(a.songs))}
          ${kpi('In de ultieme 100', Fmt.int(a.top100))}
          ${kpi('Noteringen', Fmt.int(a.notes))}
        </section>
        <section class="sec card"><h3>Noteringen per reeks</h3><div class="chart-box short"><canvas id="c-art"></canvas></div></section>
        <section class="sec"><div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th>Nummer</th><th class="num">Epic Rank</th><th class="num">Punten</th><th class="num">Noteringen</th></tr></thead>
          <tbody>${songs.map(s => `<tr class="click" data-song="${s.id}"><td>${songCell(s)}</td><td class="num">${s.p ? '#' + s.r : '—'}</td><td class="num">${Fmt.int(s.p)}</td><td class="num">${Object.keys(s.x).length}</td></tr>`).join('')}</tbody>
        </table></div></div></section>`;
      const ent = Object.entries(perSeries).sort((x, y) => y[1] - x[1]);
      Charts.draw('c-art', { type: 'bar', data: { labels: ent.map(e => e[0]), datasets: [{ data: ent.map(e => e[1]), backgroundColor: Charts.C.dirk }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } } } });
      return;
    }

    // Herkomst van genoteerde artiesten via tijdloze.rocks
    const countryCounts = new Map();
    if (D.artistMeta) {
      stats.forEach(x => {
        const am = D.artistMeta[x.name];
        if (!am || !am.countryName) return;
        const cur = countryCounts.get(am.countryName) || { name: am.countryName, flag: am.flag, artists: 0, songs: 0 };
        cur.artists++;
        cur.songs += x.songs;
        countryCounts.set(am.countryName, cur);
      });
    }
    const topCountries = [...countryCounts.values()].sort((x, y) => y.artists - x.artists || y.songs - x.songs).slice(0, 8);
    const maxCountryArtists = topCountries.length ? topCountries[0].artists : 1;
    const countryCard = topCountries.length ? `
      <section class="sec card">
        <div class="sec-head" style="margin-bottom:10px;">
          <div><h3>Herkomst van artiesten</h3><p class="sec-lead">Verrijkt via <a class="link" href="https://tijdloze.rocks/website/opendata" target="_blank" rel="noopener">tijdloze.rocks</a> open data (top 8 landen in je genoteerde catalogus).</p></div>
        </div>
        <div class="country-bars">
          ${topCountries.map(c => `
            <div class="country-row">
              <div class="country-label"><span>${c.flag ? c.flag + ' ' : ''}${esc(c.name)}</span><span class="mono">${c.artists} art. · ${c.songs} nrs</span></div>
              <div class="country-track"><div class="country-fill" style="width:${Math.max(4, Math.round((c.artists / maxCountryArtists) * 100))}%;"></div></div>
            </div>`).join('')}
        </div>
      </section>` : '';

    $('view').innerHTML = `
      ${D.externalLists && D.externalLists.length ? `<div class="toolbar" style="margin-bottom:14px;">${scopeToggleHtml()}</div>` : ''}
      <section class="card"><h3>Top 15 artiesten op Epic Points</h3><div class="chart-box" style="height:500px"><canvas id="c-arts"></canvas></div></section>
      ${countryCard}
      <section class="sec">
        <div class="sec-head"><div><h2>Alle artiesten</h2><p class="sec-lead">${Fmt.int(stats.length)} artiesten met minstens één notering.</p></div>
          <input class="input search" id="q-art" type="search" placeholder="Zoek een artiest…"></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">#</th><th>Artiest</th><th class="num">Punten</th><th class="num">Nummers</th><th class="num">In top 100</th><th class="num">Noteringen</th><th>Sterkste nummer</th></tr></thead>
          <tbody id="art-body"></tbody></table></div></div>
      </section>`;
    const body = (t) => stats.map((x, k) => ({ x, k })).filter(({ x }) => !t || x.name.toLowerCase().includes(t)).slice(0, 150)
      .map(({ x, k }) => {
        const am = (D.artistMeta && D.artistMeta[x.name]) || null;
        const flag = am && am.flag ? `<span title="${esc(am.countryName)}" style="margin-right:5px;">${am.flag}</span>` : '';
        return `<tr class="click" data-artist="${esc(x.name)}"><td class="num">${k + 1}</td><td>${flag}<strong>${esc(x.name)}</strong></td><td class="num">${Fmt.int(x.points)}</td><td class="num">${x.songs}</td><td class="num">${x.top100 || '—'}</td><td class="num">${x.notes}</td><td class="muted">${esc(x.best ? x.best.s : '')}</td></tr>`;
      }).join('');
    $('art-body').innerHTML = body('');
    $('q-art').oninput = e => { $('art-body').innerHTML = body(e.target.value.trim().toLowerCase()); };
    const t15 = stats.slice(0, 15);
    Charts.draw('c-arts', { type: 'bar', data: { labels: t15.map(x => x.name), datasets: [{ data: t15.map(x => x.points), backgroundColor: Charts.C.dirk, barThickness: 18 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${Fmt.int(c.parsed.x)} punten` } } }, scales: { x: { beginAtZero: true }, y: { grid: { display: false }, ticks: { autoSkip: false, padding: 6 } } } } });
  }

  function viewVergelijk(argA, argB) {
    const mighty = D.series['Mighty 100'] || [];
    const defB = mighty.length ? mighty[mighty.length - 1] : latestList().idx;
    const defA = mighty.length > 1 ? mighty[mighty.length - 2] : D.lists[0].idx;
    const A = D.lists[argA !== undefined && D.lists[argA] ? Number(argA) : defA];
    const B = D.lists[argB !== undefined && D.lists[argB] ? Number(argB) : defB];
    const inA = new Map(A.entries.map(e => [e.id, e.rank])), inB = new Map(B.entries.map(e => [e.id, e.rank]));
    const common = [...inB.keys()].filter(id => inA.has(id)).map(id => ({ s: song(id), a: inA.get(id), b: inB.get(id), d: inA.get(id) - inB.get(id) }));
    const risers = [...common].filter(c => c.d > 0).sort((x, y) => y.d - x.d);
    const fallers = [...common].filter(c => c.d < 0).sort((x, y) => x.d - y.d);
    const sameCount = common.filter(c => c.d === 0).length;
    const onlyB = B.entries.filter(e => !inA.has(e.id)), onlyA = A.entries.filter(e => !inB.has(e.id));
    const tbl = (title, count, badgeCls, lead, rows, head) => `<div class="card card-flush"><div style="padding:16px 18px 6px"><h3 style="display:flex;align-items:center;gap:8px">${title} <span class="badge ${badgeCls}">${Fmt.int(count)}</span></h3><p class="sec-lead">${lead}</p></div><div class="table-wrap" style="max-height:420px;overflow-y:auto"><table class="clean"><thead><tr>${head}</tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Geen</td></tr>'}</tbody></table></div></div>`;
    $('view').innerHTML = `
      <div class="toolbar"><div class="filters"><span class="mono">Lijst A</span>${listSelect('sel-a', A.idx)}<span class="mono">Lijst B</span>${listSelect('sel-b', B.idx)}</div></div>
      <section class="sec grid-4">
        ${kpi('Gemeenschappelijk', Fmt.int(common.length), `${risers.length}↑ · ${fallers.length}↓ · ${sameCount}=`, 'accent')}
        ${kpi('Alleen in B', Fmt.int(onlyB.length))}
        ${kpi('Alleen in A', Fmt.int(onlyA.length))}
        ${kpi('Grootste stijger', risers[0] ? '↑ ' + risers[0].d : '—', risers[0] ? esc(risers[0].s.s) : '')}
      </section>
      <section class="sec grid-2">
        ${tbl('Stijgers', risers.length, 'up', 'Beter geplaatst in B dan in A.', risers.map(c => `<tr class="click" data-song="${c.s.id}"><td>${esc(c.s.s)}<div class="muted">${esc(c.s.a)}</div></td><td class="num">${c.a} → ${c.b}</td><td class="num"><span class="badge up">↑ ${c.d}</span></td></tr>`).join(''), '<th>Nummer</th><th class="num">A → B</th><th class="num">Δ</th>')}
        ${tbl('Dalers', fallers.length, 'down', 'Slechter geplaatst in B dan in A.', fallers.map(c => `<tr class="click" data-song="${c.s.id}"><td>${esc(c.s.s)}<div class="muted">${esc(c.s.a)}</div></td><td class="num">${c.a} → ${c.b}</td><td class="num"><span class="badge down">↓ ${-c.d}</span></td></tr>`).join(''), '<th>Nummer</th><th class="num">A → B</th><th class="num">Δ</th>')}
      </section>
      <section class="sec grid-2">
        ${tbl('Nieuw in B', onlyB.length, 'new', esc(B.label), onlyB.map(e => `<tr class="click" data-song="${e.id}"><td class="num">${e.rank}</td><td>${esc(song(e.id).s)}<div class="muted">${esc(song(e.id).a)}</div></td></tr>`).join(''), '<th class="num">#</th><th>Nummer</th>')}
        ${tbl('Weg uit A', onlyA.length, '', esc(A.label), onlyA.map(e => `<tr class="click" data-song="${e.id}"><td class="num">${e.rank}</td><td>${esc(song(e.id).s)}<div class="muted">${esc(song(e.id).a)}</div></td></tr>`).join(''), '<th class="num">#</th><th>Nummer</th>')}
      </section>`;
    $('sel-a').onchange = e => { location.hash = `vergelijk/${e.target.value}/${B.idx}`; };
    $('sel-b').onchange = e => { location.hash = `vergelijk/${A.idx}/${e.target.value}`; };
  }

  function viewEvergreens() {
    const block = (name) => {
      const arr = D.series[name] || [];
      const always = D.songs.filter(s => arr.length && arr.every(i => s.x[i]))
        .map(s => ({ s, avg: arr.reduce((t, i) => t + s.x[i], 0) / arr.length })).sort((a, b) => a.avg - b.avg);
      return `<div class="card card-flush"><div style="padding:16px 18px 6px"><h3>Altijd in ${esc(name)}</h3><p class="sec-lead">In alle ${arr.length} edities (${esc(arr.length ? D.lists[arr[0]].edition : '')} – ${esc(arr.length ? D.lists[arr[arr.length - 1]].edition : '')}).</p></div>
        <div class="table-wrap"><table class="clean"><thead><tr><th>Nummer</th><th class="num">Gem. positie</th></tr></thead>
        <tbody>${always.map(x => `<tr class="click" data-song="${x.s.id}"><td><strong>${esc(x.s.s)}</strong><div class="muted">${esc(x.s.a)}</div></td><td class="num">${Fmt.dec(x.avg, 1)}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">Geen enkel nummer stond in elke editie.</td></tr>'}</tbody></table></div></div>`;
    };
    const longest = activeCharted().map(s => ({ s, st: streaks(s) })).filter(x => x.st.len > 1 && (UI.includeExt || !EXT_SERIES.has(x.st.series))).sort((a, b) => b.st.len - a.st.len || b.s.p - a.s.p).slice(0, 25);
    const epicEver = D.songs.filter(s => (D.series['Epic 100'] || []).length && (D.series['Epic 100'] || []).every(i => s.x[i]));
    const mightyEver = D.songs.filter(s => (D.series['Mighty 100'] || []).length && (D.series['Mighty 100'] || []).every(i => s.x[i]));
    const everAll = Array.from(new Map([...epicEver, ...mightyEver].map(s => [s.id, s])).values());
    $('view').innerHTML = `
      ${everAll.length || (D.externalLists && D.externalLists.length) ? `<div class="toolbar" style="margin-bottom:14px;"><div class="filters">${scopeToggleHtml()}<span class="mono">${everAll.length} evergreens</span></div>${everAll.length ? regExport('evergreens', 'Epic & Mighty Evergreens', everAll) : ''}</div>` : ''}
      <section class="grid-2">${block('Epic 100')}${block('Mighty 100')}</section>
      <section class="sec"><div class="sec-head"><div><h2>Langste reeksen</h2><p class="sec-lead">Het grootste aantal edities op rij in dezelfde reeks.</p></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">Edities</th><th>Nummer</th><th>Reeks</th><th>Periode</th></tr></thead>
          <tbody>${longest.map(x => `<tr class="click" data-song="${x.s.id}"><td class="num"><span class="rank">${x.st.len}</span></td><td><strong>${esc(x.s.s)}</strong><div class="muted">${esc(x.s.a)}</div></td><td>${esc(x.st.series)}</td><td class="muted">${esc(x.st.from)} – ${esc(x.st.to)}</td></tr>`).join('')}</tbody>
        </table></div></div></section>`;
  }

  function viewNummers1() {
    // Verzamel alle #1-noteringen over actieve lijsten (standaard eigen lijsten; optioneel incl. extern)
    const crowns = [];
    activeLists().forEach(l => {
      l.entries.filter(e => e.rank === 1).forEach(e => {
        crowns.push({ l, s: song(e.id) });
      });
    });

    const bySong = new Map();
    const byArtist = new Map();
    crowns.forEach(({ l, s }) => {
      const cur = bySong.get(s.id) || { s, total: 0, main: 0, other: 0, lists: [] };
      cur.total++;
      if (l.inPoints) cur.main++; else cur.other++;
      cur.lists.push(l);
      bySong.set(s.id, cur);

      const ac = byArtist.get(s.a) || { name: s.a, total: 0, songs: new Set() };
      ac.total++;
      ac.songs.add(s.id);
      byArtist.set(s.a, ac);
    });

    const songLeaders = [...bySong.values()].sort((a, b) => b.total - a.total || b.s.p - a.s.p);
    const artistLeaders = [...byArtist.values()].sort((a, b) => b.total - a.total || b.songs.size - a.songs.size);
    const topSong = songLeaders[0];
    const topArtist = artistLeaders[0];

    const seriesCard = (seriesTitle) => {
      const idxs = D.series[seriesTitle] || [];
      // Bereken aaneengesloten reeks #1's chronologisch (oud -> nieuw)
      let streak = 0, prevSongId = null;
      const rowsChron = idxs.map(i => {
        const l = D.lists[i];
        const w = l.entries.find(e => e.rank === 1);
        const s = w ? song(w.id) : null;
        if (s && s.id === prevSongId) streak++; else streak = s ? 1 : 0;
        prevSongId = s ? s.id : null;
        return { l, s, streak };
      }).filter(r => r.s).reverse();

      return `<div class="card card-flush">
        <div style="padding:16px 18px 6px"><h3>${esc(seriesTitle)}</h3><p class="sec-lead">${rowsChron.length} edities met een #1 (nieuwste bovenaan).</p></div>
        <div class="table-wrap"><table class="clean">
          <thead><tr><th>Editie</th><th>Artiest &amp; nummer</th><th class="num">Reeks</th></tr></thead>
          <tbody>${rowsChron.map(r => `<tr class="click" data-song="${r.s.id}">
            <td><span class="mono" style="color:var(--ink);font-weight:600">${esc(r.l.edition)}</span></td>
            <td>${songCell(r.s)}<div class="muted" style="font-size:12.5px">${esc(r.s.a)}</div></td>
            <td class="num">${r.streak > 1 ? `<span class="badge up">${r.streak}× op rij</span>` : '<span class="badge">#1</span>'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>`;
    };

    const specials = activeLists()
      .filter(l => l.series !== 'Epic 100' && l.series !== 'Mighty 100')
      .sort((a, b) => b.sort - a.sort)
      .map(l => ({ l, w: l.entries.find(e => e.rank === 1) }))
      .filter(x => x.w);

    const no1Height = Math.max(380, songLeaders.length * 32 + 70);
    $('view').innerHTML = `
      ${D.externalLists && D.externalLists.length ? `<div class="toolbar" style="margin-bottom:14px;">${scopeToggleHtml()}</div>` : ''}
      <section class="grid-4">
        ${kpi('Lijsten met #1', Fmt.int(crowns.length), `${D.pointsLists} Epic/Mighty + ${specials.length} specials`, 'accent')}
        ${kpi('Unieke #1-nummers', Fmt.int(songLeaders.length), `door ${Fmt.int(artistLeaders.length)} artiesten`)}
        ${kpi('Recordhouder (nummer)', topSong ? esc(topSong.s.s) : '—', topSong ? `${esc(topSong.s.a)} · ${topSong.total}× op #1` : '', 'small')}
        ${kpi('Recordhouder (artiest)', topArtist ? esc(topArtist.name) : '—', topArtist ? `${topArtist.total}× op #1 (${topArtist.songs.size} nummers)` : '', 'small')}
      </section>

      <section class="sec card">
        <h3>Meeste #1-noteringen per nummer</h3>
        <p class="sec-lead" style="margin-bottom:12px">Epic 100 &amp; Mighty 100 in teal, speciale lijsten in goud.</p>
        <div class="chart-box" style="height:${no1Height}px"><canvas id="c-no1"></canvas></div>
      </section>

      <section class="sec grid-2">
        ${seriesCard('Epic 100')}
        ${seriesCard('Mighty 100')}
      </section>

      ${specials.length ? `<section class="sec">
        <div class="sec-head"><div><h2>Speciale lijsten</h2><p class="sec-lead">De #1 van elke thema- en toplijst.</p></div></div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th>Lijst</th><th>Artiest</th><th>Nummer</th><th class="num">Epic Rank</th></tr></thead>
          <tbody>${specials.map(({ l, w }) => {
            const s = song(w.id);
            return `<tr class="click" data-song="${s.id}"><td><strong>${esc(l.label)}</strong></td><td>${esc(s.a)}</td><td>${songCell(s)}</td><td class="num">${s.p ? '#' + s.r : '—'}</td></tr>`;
          }).join('')}</tbody>
        </table></div></div>
      </section>` : ''}

      <section class="sec">
        <div class="sec-head"><div><h2>Alle #1-nummers op een rij</h2><p class="sec-lead">Gerangschikt op aantal keer #1, met alle gewonnen edities.</p></div>${regExport('no1', 'Alle #1-nummers (Epic & Mighty)', songLeaders.map(x => x.s))}</div>
        <div class="card card-flush"><div class="table-wrap"><table class="clean">
          <thead><tr><th class="num">× #1</th><th>Artiest</th><th>Nummer</th><th class="num">Epic Rank</th><th>Gewonnen lijsten</th></tr></thead>
          <tbody>${songLeaders.map(item => {
            const sortedLists = [...item.lists].sort((a, b) => a.sort - b.sort);
            return `<tr class="click" data-song="${item.s.id}">
              <td class="num"><span class="rank">${item.total}×</span></td>
              <td>${esc(item.s.a)}</td>
              <td>${songCell(item.s)}</td>
              <td class="num">${item.s.p ? '#' + item.s.r : '—'}</td>
              <td class="notes" style="max-width:360px">${sortedLists.map(l => esc(l.label)).join(' · ')}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div></div>
      </section>`;

    Charts.draw('c-no1', {
      type: 'bar',
      data: {
        labels: songLeaders.map(x => {
          const t = x.s.s.length > 34 ? x.s.s.slice(0, 32) + '…' : x.s.s;
          return `${t} (${x.s.a})`;
        }),
        datasets: [
          { label: 'Epic 100 / Mighty 100', data: songLeaders.map(x => x.main), backgroundColor: Charts.C.dirk, barThickness: 18 },
          { label: 'Speciale lijsten', data: songLeaders.map(x => x.other), backgroundColor: Charts.C.warm, barThickness: 18 }
        ]
      },
      options: {
        indexAxis: 'y',
        layout: { padding: { top: 6, right: 12, bottom: 4 } },
        scales: {
          x: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'aantal keer #1' } },
          y: { stacked: true, grid: { display: false }, ticks: { autoSkip: false, padding: 6 } }
        }
      }
    });
  }

  /* ---------- router ---------- */
  const VIEWS = {
    lijsten: viewLijsten,
    nummer: viewNummer,
    ultiem: viewUltiem,
    nummers1: viewNummers1,
    artiesten: viewArtiesten,
    vergelijk: viewVergelijk,
    evergreens: viewEvergreens,
    maken: () => window.ListCreator && window.ListCreator.render(),
    beheer: (arg) => window.MusicAdmin && window.MusicAdmin.renderBeheer(arg)
  };
  function route() {
    const [name, a, b] = (location.hash.replace(/^#/, '') || 'lijsten').split('/');
    const view = VIEWS[name] ? name : 'lijsten';
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));
    VIEWS[view](a, b);
    window.scrollTo(0, 0);
  }

  document.addEventListener('click', e => {
    const ultBtn = e.target.closest('[data-ult-mode]');
    if (ultBtn) {
      UI.ultMode = ultBtn.dataset.ultMode;
      route();
      return;
    }
    const scopeBtn = e.target.closest('[data-scope]');
    if (scopeBtn) {
      UI.includeExt = scopeBtn.dataset.scope === 'all';
      route();
      return;
    }
    const expBtn = e.target.closest('[data-exp-btn]');
    if (expBtn && window.MusicAdmin) {
      const cfg = EXP_LISTS[expBtn.dataset.expKey];
      if (cfg) window.MusicAdmin.openExport(cfg.title, cfg.tracks, expBtn.dataset.expBtn);
      return;
    }
    const tab = e.target.closest('.tab');
    if (tab) { UI.showAll = false; location.hash = tab.dataset.view; return; }
    if (e.target.closest('a')) return;
    const row = e.target.closest('[data-song],[data-list],[data-artist]');
    if (!row) return;
    if (row.dataset.song !== undefined) location.hash = `nummer/${row.dataset.song}`;
    else if (row.dataset.list !== undefined) location.hash = `lijsten/${row.dataset.list}`;
    else location.hash = `artiesten/${encodeURIComponent(row.dataset.artist)}`;
  });

  function applyEnrichment() {
    if (window.Tijdloze && window.Tijdloze.enrichMusicData) {
      window.Tijdloze.enrichMusicData(D);
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function syncCoverActions() {
    const sheetBtn = $('btn-sheet');
    if (sheetBtn) {
      sheetBtn.href = D.sheetUrl || '#';
      sheetBtn.hidden = !D.sheetUrl;
    }
  }

  window.MusicApp = {
    data: D,
    reload: async () => {
      Api.clearCache();
      const [epic] = await Promise.all([
        Api.get('epic', { fresh: true }),
        window.Tijdloze ? window.Tijdloze.load() : Promise.resolve(null)
      ]);
      prepare(epic);
      syncCoverActions();
      applyEnrichment();
      $('lead').textContent = leadText();
      route();
    }
  };

  const refreshBtn = $('btn-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      if (refreshBtn.disabled) return;
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Vernieuwen…';
      try {
        await window.MusicApp.reload();
        showToast('Gegevens live vernieuwd uit Google Sheets.');
      } catch (e) {
        showToast('Vernieuwen mislukt: ' + (e && e.message ? e.message : 'onbekende fout'));
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.textContent = 'Vernieuwen';
      }
    });
  }

  window.addEventListener('hashchange', route);
  Api.boot(async () => {
    const [epic] = await Promise.all([
      Api.get('epic'),
      window.Tijdloze ? window.Tijdloze.load() : Promise.resolve(null)
    ]);
    prepare(epic);
    syncCoverActions();
    applyEnrichment();
    $('loading').hidden = true; $('app').hidden = false;
    $('lead').textContent = leadText();
    route();
  }).catch(e => { $('loading').textContent = 'Kon de data niet laden: ' + e.message; });
})();
