/* Private Journal · gedeelde engine voor Lopen en Roeien.
   Eén codebasis = dezelfde functionaliteit. Alleen de config verschilt per sport. */
(function () {
  const DAY = 86400000;
  const { num, esc } = Fmt;

  function isoToDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
  function weekIndex(t) { const d = new Date(t); const day = (d.getDay() + 6) % 7; return Math.floor((t - day * DAY + 4 * DAY) / (7 * DAY)); }
  function todayIso() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  function skeleton(cfg) {
    return `
    <header class="cover">
      <div class="cover-top">
        <div>
          <p class="eyebrow">dirkdepre.net · Private Journal</p>
          <h1>${esc(cfg.title)}</h1>
          <p class="lead">${esc(cfg.lead)}</p>
        </div>
        <div class="cover-actions">
          <a class="btn btn-ghost btn-sm" id="btn-sheet" href="#" target="_blank" rel="noopener" hidden>Open Google Sheet ↗</a>
          <button class="btn btn-ghost btn-sm" id="btn-refresh" type="button">Vernieuwen</button>
        </div>
      </div>
    </header>
    <p class="loading" id="loading">Laden uit Google Sheets…</p>
    <div id="app" hidden>
      <div class="toolbar">
        <div class="filters">
          <select class="select" id="f-period" aria-label="Periode"></select>
          <select class="select" id="f-group" aria-label="${esc(cfg.group.label)}"></select>
          <input class="input search" id="f-q" type="search" placeholder="Zoek op datum of notitie…">
        </div>
        <div class="toolbar-actions">
          ${cfg.nikeSync ? '<button class="btn btn-ghost" id="btn-nike-sync" type="button">Sync Nike</button>' : ''}
          <button class="btn" id="btn-add">+ ${esc(cfg.addLabel)}</button>
        </div>
      </div>

      <section class="sec">
        <div class="grid-4">
          <div class="kpi"><div class="kpi-label">Aantal km</div><div class="kpi-val accent" id="k-km">—</div></div>
          <div class="kpi"><div class="kpi-label">Aantal ${esc(cfg.unitPlural)}</div><div class="kpi-val" id="k-count">—</div></div>
          <div class="kpi"><div class="kpi-label">Gemiddelde afstand</div><div class="kpi-val" id="k-avg">—</div></div>
          <div class="kpi"><div class="kpi-label">Snelste (km/u)</div><div class="kpi-val" id="k-fast">—</div><div class="kpi-sub" id="k-fast-sub"></div></div>
        </div>
        <div class="kpi-strip" id="k-strip"></div>
      </section>

      <section class="sec grid-2">
        <div class="card"><h3 id="t-monthly">Volume per maand</h3><p class="sec-lead" id="s-monthly">Gekozen jaar (staven) tegenover het jaar ervoor (lijn).</p><div class="chart-box"><canvas id="c-monthly"></canvas></div></div>
        <div class="card"><h3>Cumulatief per jaar</h3><p class="sec-lead">Lig je voor of achter op vorige jaren?</p><div class="chart-box"><canvas id="c-cumul"></canvas></div></div>
      </section>

      <section class="sec grid-2">
        <div class="card"><h3>Snelheid door de tijd</h3><p class="sec-lead">Elke ${esc(cfg.unitSingular)} als punt, met trendlijn.</p><div class="chart-box"><canvas id="c-speed"></canvas></div></div>
        <div class="card"><h3>Afstandsverdeling</h3><p class="sec-lead">Hoe lang zijn je ${esc(cfg.unitPlural)} meestal?</p><div class="chart-box"><canvas id="c-dist"></canvas></div></div>
      </section>

      <section class="sec card">
        <div class="sec-head"><div><h3>Regelmaat</h3><p class="sec-lead" id="heat-sub"></p></div></div>
        <div class="heatmap" id="heatmap"></div>
        <div class="heat-legend">minder <span class="d" style="background:var(--warm)"></span><span class="d" style="background:#C8DADC"></span><span class="d" style="background:#8DB3B8"></span><span class="d" style="background:#4F8A91"></span><span class="d" style="background:var(--dirk)"></span> meer km</div>
      </section>

      <section class="sec">
        <div class="sec-head"><div><h2>Persoonlijke records</h2><p class="sec-lead">Binnen de huidige selectie.</p></div></div>
        <div class="records" id="records"></div>
      </section>

      <section class="sec">
        <div class="sec-head"><div><h2>Logboek</h2><p class="sec-lead">Klik op een kolom om te sorteren.</p></div></div>
        <div class="card card-flush">
          <div class="table-wrap"><table class="clean"><thead id="log-head"></thead><tbody id="log-body"></tbody></table></div>
          <div class="pager" id="log-pager"></div>
        </div>
      </section>
    </div>

    <div class="overlay" id="modal">
      <form class="modal" id="m-form">
        <h3>${esc(cfg.addLabel)}</h3>
        <div class="row-2">
          <div class="field"><label for="m-date">Datum</label><input class="input" type="date" id="m-date" required></div>
          <div class="field"><label for="m-time">Starttijd</label><input class="input" type="time" id="m-time" value="12:00"></div>
        </div>
        <div class="field"><label for="m-group">${esc(cfg.group.label)}</label><select class="select" id="m-group"></select></div>
        <div class="field"><label for="m-km">Afstand (km)</label><input class="input" type="number" step="0.001" min="0" id="m-km" required></div>
        <div class="field"><label>Duur (min &amp; sec)</label>
          <div class="row-2"><input class="input" type="number" min="0" id="m-min" placeholder="min" required><input class="input" type="number" min="0" max="59" id="m-sec" placeholder="sec"></div></div>
        <div class="field"><label for="m-extra" id="m-extra-label"></label><input class="input" type="number" min="0" id="m-extra"></div>
        <div class="field"><label for="m-notes">Notitie</label><input class="input" id="m-notes" maxlength="300"></div>
        <div class="form-msg" id="m-msg"></div>
        <div class="modal-actions"><button type="button" class="btn btn-ghost" id="m-cancel">Annuleren</button><button class="btn" type="submit">Opslaan</button></div>
      </form>
    </div>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  }

  function init(cfg) {
    document.getElementById('root').innerHTML = skeleton(cfg);
    const S = { items: [], period: 'all', group: '', q: '', sort: { key: 'date', dir: -1 }, page: 0, pageSize: 25 };
    const $ = (id) => document.getElementById(id);

    let toastTimer = null;
    function showToast(msg) {
      const el = $('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
    }

    const helpers = {
      reload: () => load(true),
      toast: showToast,
      get openBtn() { return $('btn-nike-sync'); }
    };

    /* ---------- data ---------- */
    async function load(fresh) {
      const res = await Api.get('runs', { fresh });
      const sheetBtn = $('btn-sheet');
      if (sheetBtn) {
        sheetBtn.href = res.sheetUrl || '#';
        sheetBtn.hidden = !res.sheetUrl;
      }
      S.items = (cfg.source(res) || []).map(r => {
        const km = num(cfg.km(r)), min = num(cfg.min(r));
        const date = String(r.date || '').slice(0, 10);
        const t = /^\d{4}-\d{2}-\d{2}$/.test(date) ? isoToDate(date).getTime() : 0;
        return {
          raw: r, date, t, year: date.slice(0, 4), month: Number(date.slice(5, 7)) - 1,
          km, min, kmh: km > 0 && min > 0 ? km / (min / 60) : 0,
          group: cfg.group.get(r) || '—', notes: cfg.notes(r) || ''
        };
      }).filter(i => i.t);
      buildFilterOptions();
      render();
      if (cfg.onLoaded) cfg.onLoaded(res, helpers);
    }

    function buildFilterOptions() {
      const years = [...new Set(S.items.map(i => i.year))].sort().reverse();
      $('f-period').innerHTML = `<option value="all">Alle jaren</option><option value="12m">Laatste 12 maanden</option><option value="ytd">Dit jaar</option>`
        + years.map(y => `<option value="${y}">${y}</option>`).join('');
      $('f-period').value = S.period;
      const groups = [...new Set(S.items.map(i => i.group))].sort();
      $('f-group').innerHTML = `<option value="">${esc(cfg.group.all)}</option>` + groups.map(g => `<option>${esc(g)}</option>`).join('');
      $('f-group').value = S.group;
      $('m-group').innerHTML = [...new Set([...cfg.group.defaults, ...groups])].map(g => `<option>${esc(g)}</option>`).join('');
    }

    /* ---------- filters ---------- */
    function inPeriod(i) {
      const now = Date.now();
      if (S.period === 'all') return true;
      if (S.period === '12m') return i.t >= now - 365 * DAY;
      if (S.period === 'ytd') return i.year === String(new Date().getFullYear());
      return i.year === S.period;
    }
    const byGroup = (i) => !S.group || i.group === S.group;
    const bySearch = (i) => !S.q || `${i.date} ${i.group} ${i.notes}`.toLowerCase().includes(S.q);
    const filtered = () => S.items.filter(i => inPeriod(i) && byGroup(i) && bySearch(i));
    const fastestOf = (list, minKm) => list.filter(i => i.km >= minKm && i.kmh > 0).sort((a, b) => b.kmh - a.kmh)[0];

    /* ---------- render ---------- */
    function render() {
      const list = filtered();
      renderKpis(list);
      renderMonthly();
      renderCumulative();
      renderSpeed(list);
      renderDistribution(list);
      renderHeatmap(list);
      renderRecords(list);
      renderTable(list);
    }

    function periodLabel() {
      if (S.period === 'all') return 'Alle jaren';
      if (S.period === '12m') return 'Laatste 12 maanden';
      if (S.period === 'ytd') return `Dit jaar (${new Date().getFullYear()})`;
      return S.period;
    }

    function renderKpis(list) {
      const km = list.reduce((s, i) => s + i.km, 0);
      const min = list.reduce((s, i) => s + i.min, 0);
      const fast = fastestOf(list, cfg.minFastKm);
      $('k-km').textContent = Fmt.km(km, 1);
      $('k-count').textContent = Fmt.int(list.length);
      $('k-avg').textContent = list.length ? Fmt.km(km / list.length) : '—';
      $('k-fast').textContent = fast ? Fmt.kmh(fast.kmh) : '—';
      $('k-fast-sub').textContent = fast ? `${Fmt.date(fast.date)} · ${Fmt.km(fast.km)}` : 'Geen sessie in selectie';
      $('k-strip').innerHTML = `
        <span>Selectie <strong>${esc(periodLabel())}${S.group ? ' · ' + esc(S.group) : ''}</strong></span>
        <span>Totale tijd <strong>${Fmt.hours(min)}</strong></span>
        <span>Gemiddeld ${esc(cfg.rate.label.toLowerCase())} <strong>${km > 0 ? cfg.rate.fmt(km, min) : '—'}</strong></span>
        <span>Gemiddelde snelheid <strong>${min > 0 ? Fmt.kmh(km / (min / 60)) : '—'}</strong></span>
        ${cfg.kpiExtra ? cfg.kpiExtra(list.map(i => i.raw)) : ''}`;
    }

    function focusYear() {
      if (/^\d{4}$/.test(S.period)) return Number(S.period);
      const ys = S.items.filter(byGroup).map(i => Number(i.year));
      const cur = new Date().getFullYear();
      return ys.includes(cur) ? cur : (ys.length ? Math.max(...ys) : cur);
    }

    function renderMonthly() {
      const base = S.items.filter(i => byGroup(i) && bySearch(i));
      if (S.period === 'all') {
        const byY = {};
        base.forEach(i => { byY[i.year] = (byY[i.year] || 0) + i.km; });
        const yrs = Object.keys(byY).sort();
        $('t-monthly').textContent = 'Volume per jaar';
        $('s-monthly').textContent = 'Totaal aantal km per jaar (kies een jaar bovenaan voor maanddetails).';
        Charts.draw('c-monthly', {
          type: 'bar',
          data: { labels: yrs, datasets: [{ label: 'km', data: yrs.map(y => Math.round(byY[y] * 10) / 10), backgroundColor: Charts.C.dirk }] },
          options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => Fmt.km(c.parsed.y, 1) } } }, scales: { y: { beginAtZero: true, title: { display: true, text: 'km' } }, x: { grid: { display: false } } } }
        });
        return;
      }
      const y = focusYear();
      const sum = (yr) => { const a = Array(12).fill(0); base.filter(i => Number(i.year) === yr).forEach(i => { a[i.month] += i.km; }); return a.map(v => Math.round(v * 10) / 10); };
      $('t-monthly').textContent = `Volume per maand · ${y}`;
      $('s-monthly').textContent = `${y} (staven) tegenover ${y - 1} (stippellijn).`;
      Charts.draw('c-monthly', {
        type: 'bar',
        data: {
          labels: Fmt.MONTHS,
          datasets: [
            { label: String(y), data: sum(y), backgroundColor: Charts.C.dirk, order: 2 },
            { label: String(y - 1), data: sum(y - 1), type: 'line', borderColor: Charts.C.warm, backgroundColor: Charts.C.warm, borderDash: [5, 4], pointRadius: 2, order: 1 }
          ]
        },
        options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${Fmt.km(c.parsed.y, 1)}` } } }, scales: { y: { beginAtZero: true, title: { display: true, text: 'km' } }, x: { grid: { display: false } } } }
      });
    }

    function renderCumulative() {
      const base = S.items.filter(i => byGroup(i) && bySearch(i));
      const fy = focusYear();
      const allYears = [...new Set(base.map(i => Number(i.year)))].sort((a, b) => b - a);
      const picked = allYears.slice(0, 6);
      if (allYears.includes(fy) && !picked.includes(fy)) picked[picked.length - 1] = fy;
      const years = picked.sort((a, b) => a - b);
      const now = new Date();
      const ds = years.map((y, idx) => {
        const per = Array(12).fill(0);
        base.filter(i => Number(i.year) === y).forEach(i => { per[i.month] += i.km; });
        let run = 0;
        const data = per.map((v, m) => (y === now.getFullYear() && m > now.getMonth()) ? null : Math.round((run += v) * 10) / 10);
        const isFocus = y === fy;
        const col = isFocus ? Charts.C.dirk : (/^\d{4}$/.test(S.period) ? 'rgba(126,119,110,0.38)' : Charts.C.series[(years.length - 1 - idx) % Charts.C.series.length]);
        return { label: String(y), data, borderColor: col, backgroundColor: col, borderWidth: isFocus ? 3 : 1.4, pointRadius: isFocus ? 3 : 0 };
      });
      Charts.draw('c-cumul', {
        type: 'line', data: { labels: Fmt.MONTHS, datasets: ds },
        options: { plugins: { tooltip: { mode: 'index', intersect: false, callbacks: { label: c => `${c.dataset.label}: ${Fmt.km(c.parsed.y, 1)}` } } }, scales: { y: { beginAtZero: true, title: { display: true, text: 'cumulatief km' } }, x: { grid: { display: false } } } }
      });
    }

    function renderSpeed(list) {
      const pts = list.filter(i => i.kmh > 0 && i.km >= cfg.minFastKm).map(i => ({ x: i.t, y: Math.round(i.kmh * 100) / 100, km: i.km, date: i.date }));
      Charts.draw('c-speed', {
        type: 'scatter',
        data: { datasets: [
          { label: 'Sessie', data: pts, backgroundColor: 'rgba(36,91,99,0.55)', pointRadius: 4 },
          { label: 'Trend', type: 'line', data: Charts.trend(pts), borderColor: Charts.C.warm, borderWidth: 2, pointRadius: 0 }
        ] },
        options: {
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.raw.date ? `${Fmt.date(c.raw.date)} · ${Fmt.kmh(c.raw.y)} · ${Fmt.km(c.raw.km)}` : 'Trend' } } },
          scales: {
            x: { type: 'linear', ticks: { maxTicksLimit: 7, callback: v => { const d = new Date(v); return `${Fmt.MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; } }, grid: { display: false } },
            y: { title: { display: true, text: 'km/u' } }
          }
        }
      });
    }

    function renderDistribution(list) {
      const b = cfg.buckets;
      const labels = b.map((lo, k) => k === b.length - 1 ? `${Fmt.dec(lo, lo % 1 ? 1 : 0)}+ km` : `${Fmt.dec(lo, lo % 1 ? 1 : 0)}–${Fmt.dec(b[k + 1], b[k + 1] % 1 ? 1 : 0)} km`);
      const counts = b.map((lo, k) => list.filter(i => i.km >= lo && (k === b.length - 1 || i.km < b[k + 1])).length);
      Charts.draw('c-dist', {
        type: 'bar', data: { labels, datasets: [{ label: 'Sessies', data: counts, backgroundColor: Charts.C.warm }] },
        options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'sessies' } }, x: { grid: { display: false } } } }
      });
    }

    function renderHeatmap(list) {
      let end, start;
      if (/^\d{4}$/.test(S.period)) { start = new Date(Number(S.period), 0, 1); end = new Date(Number(S.period), 11, 31); }
      else { end = isoToDate(todayIso()); start = new Date(end.getTime() - 364 * DAY); }
      const startAligned = new Date(start.getTime() - ((start.getDay() + 6) % 7) * DAY);
      const perDay = {};
      list.forEach(i => { perDay[i.date] = (perDay[i.date] || 0) + i.km; });
      const steps = cfg.heatSteps;
      let html = '', active = 0;
      for (let t = startAligned.getTime(); t <= end.getTime(); t += DAY) {
        const d = new Date(t);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (t < start.getTime()) { html += '<span class="d out"></span>'; continue; }
        const v = perDay[iso] || 0;
        if (v > 0) active++;
        const lvl = v <= 0 ? '' : v < steps[0] ? 'l1' : v < steps[1] ? 'l2' : v < steps[2] ? 'l3' : 'l4';
        html += `<span class="d ${lvl}" title="${Fmt.date(iso)}${v ? ' · ' + Fmt.km(v) : ''}"></span>`;
      }
      $('heatmap').innerHTML = html;
      $('heat-sub').textContent = `${active} actieve dagen · ${/^\d{4}$/.test(S.period) ? S.period : 'laatste 12 maanden'}`;
    }

    function renderRecords(list) {
      const rec = [];
      const longest = [...list].sort((a, b) => b.km - a.km)[0];
      if (longest) rec.push({ l: 'Langste sessie', v: Fmt.km(longest.km), m: `${Fmt.date(longest.date)} · ${Fmt.dur(longest.min)}` });
      const fast = fastestOf(list, cfg.minFastKm);
      if (fast) rec.push({ l: 'Snelste sessie', v: Fmt.kmh(fast.kmh), m: `${Fmt.date(fast.date)} · ${Fmt.km(fast.km)} · ${cfg.rate.fmt(fast.km, fast.min)}` });
      cfg.recordThresholds.forEach(th => {
        const f = fastestOf(list, th);
        rec.push(f ? { l: `Snelste ≥ ${Fmt.dec(th, 0)} km`, v: Fmt.kmh(f.kmh), m: `${Fmt.date(f.date)} · ${Fmt.dur(f.min)}` } : { l: `Snelste ≥ ${Fmt.dec(th, 0)} km`, v: '—', m: 'Nog geen sessie' });
      });
      const weeks = [...new Set(list.map(i => weekIndex(i.t)))].sort((a, b) => a - b);
      let best = 0, cur = 0, prev = null;
      weeks.forEach(w => { cur = prev !== null && w === prev + 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = w; });
      rec.push({ l: 'Langste weekreeks', v: best ? `${best} ${best === 1 ? 'week' : 'weken'}` : '—', m: 'Minstens één sessie per week' });
      const months = {};
      list.forEach(i => { const k = i.date.slice(0, 7); months[k] = (months[k] || 0) + i.km; });
      const bm = Object.entries(months).sort((a, b) => b[1] - a[1])[0];
      if (bm) { const [y, m] = bm[0].split('-').map(Number); rec.push({ l: 'Beste maand', v: Fmt.km(bm[1], 1), m: `${Fmt.MONTHS[m - 1]} ${y}` }); }
      $('records').innerHTML = rec.map(r => `<div class="record"><div class="kpi-label">${esc(r.l)}</div><div class="val">${esc(r.v)}</div><div class="meta">${esc(r.m)}</div></div>`).join('') || '<p class="empty">Geen sessies in deze selectie.</p>';
    }

    const COLS = () => [
      { key: 'date', label: 'Datum', get: i => i.t, html: i => Fmt.date(i.date) },
      { key: 'group', label: cfg.group.label, get: i => i.group, html: i => `<span class="badge">${esc(i.group)}</span>` },
      { key: 'km', label: 'Afstand', num: true, get: i => i.km, html: i => Fmt.km(i.km) },
      { key: 'min', label: 'Duur', num: true, get: i => i.min, html: i => Fmt.dur(i.min) },
      { key: 'rate', label: cfg.rate.label, num: true, get: i => i.kmh ? -i.kmh : 0, html: i => i.km > 0 ? cfg.rate.fmt(i.km, i.min) : '—' },
      { key: 'kmh', label: 'km/u', num: true, get: i => i.kmh, html: i => i.kmh ? Fmt.dec(i.kmh, 1) : '—' },
      ...(cfg.extraCols || []).map(c => ({ key: c.key, label: c.label, num: true, get: i => num(c.get(i.raw)), html: i => c.get(i.raw) ? esc(c.get(i.raw)) : '<span class="muted">—</span>' })),
      { key: 'notes', label: 'Notitie', get: i => i.notes, html: i => `<span class="notes">${esc(i.notes)}</span>` }
    ];

    function renderTable(list) {
      const cols = COLS();
      const col = cols.find(c => c.key === S.sort.key) || cols[0];
      const sorted = [...list].sort((a, b) => { const x = col.get(a), y = col.get(b); return (x > y ? 1 : x < y ? -1 : 0) * S.sort.dir; });
      const pages = Math.max(1, Math.ceil(sorted.length / S.pageSize));
      S.page = Math.min(S.page, pages - 1);
      const rows = sorted.slice(S.page * S.pageSize, (S.page + 1) * S.pageSize);
      $('log-head').innerHTML = '<tr>' + cols.map(c => `<th class="sortable${c.num ? ' num' : ''}" data-k="${c.key}">${esc(c.label)}${S.sort.key === c.key ? `<span class="arrow">${S.sort.dir > 0 ? '↑' : '↓'}</span>` : ''}</th>`).join('') + '</tr>';
      $('log-body').innerHTML = rows.map(i => '<tr>' + cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.html(i)}</td>`).join('') + '</tr>').join('')
        || `<tr><td colspan="${cols.length}" class="empty">Geen sessies gevonden.</td></tr>`;
      $('log-pager').innerHTML = `<span>${Fmt.int(sorted.length)} sessies · pagina ${S.page + 1} van ${pages}</span>
        <span><button class="btn btn-ghost" data-p="-1" ${S.page === 0 ? 'disabled' : ''}>Vorige</button>
        <button class="btn btn-ghost" data-p="1" ${S.page >= pages - 1 ? 'disabled' : ''}>Volgende</button></span>`;
      $('log-head').querySelectorAll('th').forEach(th => th.onclick = () => {
        const k = th.dataset.k;
        S.sort = { key: k, dir: S.sort.key === k ? -S.sort.dir : (k === 'date' ? -1 : (k === 'group' || k === 'notes' ? 1 : -1)) };
        S.page = 0; renderTable(filtered());
      });
      $('log-pager').querySelectorAll('button').forEach(b => b.onclick = () => { S.page += Number(b.dataset.p); renderTable(filtered()); });
    }

    /* ---------- toevoegen ---------- */
    function openModal() {
      $('m-date').value = todayIso();
      $('m-msg').textContent = ''; $('m-msg').className = 'form-msg';
      $('modal').classList.add('open');
    }
    async function save(ev) {
      ev.preventDefault();
      const km = num($('m-km').value);
      const min = (parseInt($('m-min').value, 10) || 0) + (parseInt($('m-sec').value, 10) || 0) / 60;
      const msg = $('m-msg');
      if (km <= 0 || min <= 0) { msg.className = 'form-msg err'; msg.textContent = 'Vul afstand en duur in.'; return; }
      msg.className = 'form-msg'; msg.textContent = 'Opslaan…';
      try {
        const res = await Api.post(cfg.toPayload({
          date: $('m-date').value, time: $('m-time').value, group: $('m-group').value,
          km, min, extra: $('m-extra').value, notes: $('m-notes').value.trim()
        }));
        if (res && res.success === false) throw new Error(res.message || res.error || 'Opslaan mislukt');
        $('modal').classList.remove('open');
        $('m-form').reset();
        await load(true);
      } catch (e) {
        msg.className = 'form-msg err';
        msg.textContent = e instanceof Api.Unauthorized ? 'Toegangscode ongeldig. Herlaad de pagina.' : e.message;
      }
    }

    /* ---------- wiring ---------- */
    $('f-period').onchange = e => { S.period = e.target.value; S.page = 0; render(); };
    $('f-group').onchange = e => { S.group = e.target.value; S.page = 0; render(); };
    $('f-q').oninput = e => { S.q = e.target.value.trim().toLowerCase(); S.page = 0; render(); };
    $('btn-add').onclick = openModal;
    $('m-cancel').onclick = () => $('modal').classList.remove('open');
    $('m-form').onsubmit = save;
    $('m-extra-label').textContent = cfg.extraInput.label;
    $('m-extra').placeholder = cfg.extraInput.placeholder;
    $('m-km').placeholder = cfg.kmPlaceholder;

    const refreshBtn = $('btn-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        if (refreshBtn.disabled) return;
        refreshBtn.disabled = true;
        refreshBtn.textContent = 'Vernieuwen…';
        try {
          Api.clearCache();
          await load(true);
          showToast('Gegevens live vernieuwd uit Google Sheets.');
        } catch (e) {
          showToast('Vernieuwen mislukt: ' + (e && e.message ? e.message : 'onbekende fout'));
        } finally {
          refreshBtn.disabled = false;
          refreshBtn.textContent = 'Vernieuwen';
        }
      });
    }

    if (cfg.onInit) cfg.onInit(helpers);

    Api.boot(async () => { await load(false); $('loading').hidden = true; $('app').hidden = false; })
      .catch(e => { $('loading').textContent = 'Kon de data niet laden: ' + e.message; });
  }

  window.SportJournal = { init };
})();
