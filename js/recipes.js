/* Private Journal · Gerechten (2-sterren menu & À la carte) uit Google Docs */
(function () {
  const { esc } = Fmt;
  const $ = (id) => document.getElementById(id);
  const DEFAULT_DOC_URL = 'https://docs.google.com/document/d/1FO7_rCjNowbdAfDR9q6wcyT3icoMzpQAhfglCOjB6zo/edit';
  const APPS_SCRIPT_EDITOR_URL = 'https://script.google.com/home/projects/1t2XHALcnE1-N1gIcjI_a_7alSkjtRPBdyBsAMgLhk17o2IRbYPAtpQVU/edit';
  const COURSE_ORDER = ['amuse', 'voorgerecht', 'tussengerecht', 'hoofdgerecht', 'bijgerecht', 'kaas', 'dessert'];

  const PLACEHOLDER_SVG = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1 1%22%3E%3C/svg%3E';

  const S = {
    docUrl: DEFAULT_DOC_URL,
    recipes: [],
    generated: null,
    activeRecipe: null,
    filter: { course: 'Alle', media: 'Alle', query: '' }
  };

  /* ---------- helpers ---------- */
  function courseRank(c) {
    const low = String(c || '').toLowerCase();
    for (let i = 0; i < COURSE_ORDER.length; i++) {
      if (low.includes(COURSE_ORDER[i])) return i;
    }
    return 99;
  }

  function courseBadgeClass(course) {
    const low = String(course || '').toLowerCase();
    if (low.includes('dessert')) return 'star';
    if (low.includes('bijgerecht')) return 'teal';
    return 'outline';
  }

  function cardTopTone(course) {
    const low = String(course || '').toLowerCase();
    if (low.includes('dessert')) return 'is-dessert';
    if (low.includes('bijgerecht')) return 'is-side';
    return '';
  }

  function splitLabelValue(text) {
    const s = String(text || '').trim();
    const m = s.match(/^([^:]{2,56}):\s*(.+)$/);
    if (!m) return { label: '', desc: s, badge: '' };
    let label = m[1].trim();
    let badge = '';
    const bm = label.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (bm) {
      label = bm[1].trim();
      badge = bm[2].trim();
    }
    return { label, badge, desc: m[2].trim() };
  }

  function mepBadgeTone(badge) {
    const low = String(badge || '').toLowerCase();
    if (low.includes('4 °c') || low.includes('koel') || low.includes('water')) return 'cold';
    if (low.includes('vlak voor') || low.includes('vers') || low.includes('min vooraf')) return 'fresh';
    return '';
  }

  function tipTone(text) {
    const low = String(text || '').toLowerCase();
    if (/niet in een warme pan|nooit|opgelet|rauw/.test(low)) return 'warn';
    if (/raapolie|meevaller|proefmoment|tip|contrast/.test(low)) return 'gold';
    return '';
  }

  function stepBadgeTone(heading) {
    const low = String(heading || '').toLowerCase();
    if (/koud|ijswater|marineren|hangop/.test(low)) return 'temp-cold';
    if (/warm|moes|crème|oven/.test(low)) return 'temp-warm';
    if (/knapperig|patat|raapolie|bak/.test(low)) return 'temp-crisp';
    if (/bord|dress/.test(low)) return 'star';
    return 'outline';
  }

  function stepLetter(groupName, idx) {
    const s = String(groupName || '').trim();
    const m = s.match(/^([A-Z])\.\s/);
    if (m) return m[1];
    const ms = s.match(/^Stap\s*(\d+)/i);
    if (ms) return ms[1];
    return String(idx + 1);
  }

  function stepDisplayTitle(groupName) {
    return String(groupName || '')
      .replace(/^[A-Z]\.\s*/, '')
      .replace(/^Stap\s*\d+\s*:\s*/i, '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .trim() || groupName;
  }

  function stepTag(groupName) {
    const m = String(groupName || '').match(/\(([^)]+)\)\s*$/);
    return m ? m[1] : '';
  }

  function countIngredients(r) {
    return (r.ingredients || []).reduce((acc, g) => acc + (g.items ? g.items.length : 0), 0);
  }

  function recipeMatches(r, filter) {
    if (filter.course && filter.course !== 'Alle') {
      const c = String(r.meta && r.meta.course || '').toLowerCase();
      if (!c.includes(filter.course.toLowerCase())) return false;
    }
    if (filter.media === 'photo' && !(r.photos && r.photos.length)) return false;
    if (filter.media === 'sketch' && !(r.drawings && r.drawings.length && !(r.photos && r.photos.length))) return false;
    const q = String(filter.query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [
      r.title, r.summary, r.tabTitle,
      r.meta && r.meta.course, r.meta && r.meta.status,
      ...((r.meta && r.meta.tags) || []),
      ...(r.ingredients || []).flatMap(g => [g.group, ...(g.items || [])]),
      ...(r.miseEnPlace || []),
      ...(r.steps || []).flatMap(g => [g.group, ...(g.items || [])]),
      ...(r.tips || [])
    ].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function mediaImg(imgObj, alt, extraClass = '') {
    const id = (imgObj && imgObj.id) || '';
    const cached = id && Api.getCachedImage ? Api.getCachedImage(id) : '';
    const src = cached || PLACEHOLDER_SVG;
    const cls = `doc-img${cached ? '' : ' is-loading'}${extraClass ? ' ' + extraClass : ''}`;
    return `<img src="${src}" alt="${esc(alt)}" class="${cls}" data-img-id="${esc(id)}" decoding="async" />`;
  }

  function setDocTitle(pageTitle) {
    document.title = `${pageTitle} · Private Journal · dirkdepre.net`;
  }

  function hydrateImages() {
    const imgs = Array.from(document.querySelectorAll('img[data-img-id]'));
    const uniqueIds = Array.from(new Set(imgs.map(el => el.dataset.imgId).filter(Boolean)));
    uniqueIds.forEach(async (id) => {
      try {
        const dataUrl = await Api.recipeImage(id);
        document.querySelectorAll(`img[data-img-id="${CSS.escape(id)}"]`).forEach(el => {
          el.src = dataUrl;
          el.classList.remove('is-loading', 'is-error');
        });
      } catch (e) {
        document.querySelectorAll(`img[data-img-id="${CSS.escape(id)}"]`).forEach(el => {
          el.classList.remove('is-loading');
          el.classList.add('is-error');
        });
      }
    });
  }

  /* ---------- Lightbox ---------- */
  async function openLightbox(id, cap) {
    $('lightbox-cap').textContent = cap || '';
    $('lightbox-img').alt = cap || '';
    $('lightbox-img').src = (Api.getCachedImage && Api.getCachedImage(id)) || PLACEHOLDER_SVG;
    $('lightbox').classList.add('open');
    $('lightbox-close').focus();
    if (id && !(Api.getCachedImage && Api.getCachedImage(id))) {
      try {
        const dataUrl = await Api.recipeImage(id);
        if ($('lightbox').classList.contains('open')) $('lightbox-img').src = dataUrl;
      } catch (e) {}
    }
  }
  function closeLightbox() {
    $('lightbox').classList.remove('open');
    $('lightbox-img').src = '';
  }
  $('lightbox-close').addEventListener('click', closeLightbox);
  $('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox')) closeLightbox(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('lightbox').classList.contains('open')) closeLightbox();
  });

  function bindLightboxTriggers() {
    document.querySelectorAll('[data-lightbox-id]').forEach(btn => {
      btn.addEventListener('click', () => openLightbox(btn.dataset.lightboxId, btn.dataset.lightboxCap));
    });
  }

  /* ---------- checklists ---------- */
  function bindChecklist(key, countId, label, resetId, barId) {
    const boxes = Array.from(document.querySelectorAll(`[data-checklist="${key}"] input[type="checkbox"]`));
    const countEl = $(countId);
    const barEl = barId ? $(barId) : null;
    const resetEl = $(resetId);
    if (!countEl) return;
    function update() {
      const done = boxes.filter(b => b.checked).length;
      countEl.textContent = `${done} / ${boxes.length} ${label}`;
      if (barEl) barEl.style.width = boxes.length ? `${Math.round((done / boxes.length) * 100)}%` : '0%';
    }
    boxes.forEach(b => b.addEventListener('change', update));
    if (resetEl) resetEl.addEventListener('click', () => { boxes.forEach(b => { b.checked = false; }); update(); });
    update();
  }

  /* ---------- card templates ---------- */
  function renderTwoStarCard(r) {
    const mainImg = (r.drawings && r.drawings[0]) || (r.photos && r.photos[0]);
    const hasPhoto = r.photos && r.photos.length > 0;
    const hasDrawing = r.drawings && r.drawings.length > 0;
    const course = (r.meta && r.meta.course) || '2-sterren';
    const mediaLabel = hasPhoto && hasDrawing ? 'Schets + Foto' : (hasDrawing ? 'Alleen schets' : (hasPhoto ? 'Foto' : 'Concept'));
    const mediaCls = hasPhoto && hasDrawing ? 'teal' : 'outline';
    const ingCount = countIngredients(r);

    return `
      <button class="recipe-card" type="button" data-open="${esc(r.slug)}">
        ${mainImg ? `
          <div class="recipe-thumb">
            ${mediaImg(mainImg, r.title)}
            <div class="thumb-badges">
              <span class="badge star">★★ ${esc(course)}</span>
              <span class="badge ${mediaCls}" style="background:${hasPhoto && hasDrawing ? 'rgba(232,240,241,0.95)' : 'rgba(247,246,243,0.92)'};">${esc(mediaLabel)}</span>
            </div>
          </div>
        ` : `
          <div class="alc-card-top is-dessert" style="min-height:140px;">
            <div class="alc-card-meta-top">
              <span class="badge star">★★ ${esc(course)}</span>
              <span class="badge outline">${esc(mediaLabel)}</span>
            </div>
            <span class="alc-monogram">Mijn eigen 2-sterren menu</span>
          </div>
        `}
        <div class="recipe-card-body">
          <h3>${esc(r.title)}</h3>
          ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
          <div class="recipe-card-foot">
            <span>${esc((r.meta && r.meta.servings) ? r.meta.servings + ' pers.' : '2-sterren')}${ingCount ? ' · ' + ingCount + ' ingrediënten' : ''}</span>
            <span style="color:var(--dirk); font-weight:600;">Open →</span>
          </div>
        </div>
      </button>`;
  }

  function renderAlcCard(r) {
    const course = (r.meta && r.meta.course) || 'Gerecht';
    const time = (r.meta && r.meta.time) || '';
    const servings = (r.meta && r.meta.servings) ? r.meta.servings + ' pers.' : '';
    const photo = r.photos && r.photos[0];
    const tags = (r.meta && r.meta.tags) || [];

    return `
      <button class="alc-card" type="button" data-open="${esc(r.slug)}">
        ${photo ? `
          <div class="alc-card-photo">${mediaImg(photo, r.title)}</div>
        ` : `
          <div class="alc-card-top ${cardTopTone(course)}">
            <div class="alc-card-meta-top">
              <span class="badge ${courseBadgeClass(course)}" style="background:${courseBadgeClass(course) === 'outline' ? 'rgba(255,255,255,0.72)' : ''};">${esc(course)}</span>
              ${time ? `<span class="mono" style="font-size:10px;">${esc(time)}</span>` : ''}
            </div>
            <span class="alc-monogram">À la carte</span>
          </div>
        `}
        <div class="alc-card-body">
          <h3>${esc(r.title)}</h3>
          ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
          ${tags.length ? `<div class="alc-card-tags">${tags.slice(0, 4).map(t => `<span class="alc-tag">#${esc(t)}</span>`).join('')}</div>` : ''}
          <div class="alc-card-foot">
            <span>${esc([servings, r.category === 'two-star' ? '★★ 2-sterren' : 'À la carte'].filter(Boolean).join(' · '))}</span>
            <span style="color:var(--dirk); font-weight:600;">Open →</span>
          </div>
        </div>
      </button>`;
  }

  function bindCardClicks() {
    document.querySelectorAll('[data-open]').forEach(el => {
      el.addEventListener('click', () => { location.hash = 'gerecht/' + el.dataset.open; });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          location.hash = 'gerecht/' + el.dataset.open;
        }
      });
    });
  }

  /* ---------- views ---------- */
  function viewTwoStar() {
    setDocTitle('Mijn eigen 2-sterren menu · Gerechten');
    const list = S.recipes.filter(r => r.category === 'two-star');
    const withPhoto = list.filter(r => r.photos && r.photos.length).length;
    const sketchOnly = list.filter(r => r.drawings && r.drawings.length && !(r.photos && r.photos.length)).length;

    $('view').innerHTML = `
      <section class="grid-4" style="grid-template-columns:repeat(3,minmax(0,1fr)); margin-bottom:22px;">
        <div class="kpi"><div class="kpi-label">2-sterren gerechten</div><div class="kpi-val accent">${list.length}</div></div>
        <div class="kpi"><div class="kpi-label">Met echte foto</div><div class="kpi-val">${withPhoto}</div><div class="kpi-sub">Tekening ↔ Foto vergelijkbaar</div></div>
        <div class="kpi"><div class="kpi-label">Alleen schets</div><div class="kpi-val">${sketchOnly}</div><div class="kpi-sub">Nog te fotograferen</div></div>
      </section>
      ${list.length ? `<div class="recipe-grid">${list.map(renderTwoStarCard).join('')}</div>` : `
        <div class="alc-empty">
          <h3>Nog geen 2-sterren gerechten</h3>
          <p style="margin:0 0 14px; font-size:14px;">Voeg een <code>Kop 1</code> toe in de tab <strong>Mijn eigen 2-sterren menu</strong> van je Google Doc.</p>
          <a class="btn btn-sm" href="${esc(S.docUrl)}" target="_blank" rel="noopener">Open Google Doc ↗</a>
        </div>`}
    `;
    bindCardClicks();
    hydrateImages();
  }

  function viewALaCarte() {
    setDocTitle('À la carte · Gerechten');
    const all = S.recipes.filter(r => r.category !== 'two-star');
    const courses = ['Alle', ...Array.from(new Set(all.map(r => (r.meta && r.meta.course) || '').filter(Boolean)))];
    if (!courses.includes(S.filter.course)) S.filter.course = 'Alle';
    const filtered = all.filter(r => recipeMatches(r, S.filter));

    $('view').innerHTML = `
      <div class="toolbar" style="margin-bottom:18px;">
        <div class="filter-pills" id="alc-pills">
          ${courses.map(c => `<button class="pill-btn ${c === S.filter.course ? 'active' : ''}" type="button" data-course="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        ${all.length ? `<input class="input search" id="alc-search" type="search" value="${esc(S.filter.query)}" placeholder="Zoek op gerecht, ingrediënt of tag…" aria-label="Zoek in À la carte" />` : ''}
      </div>
      ${all.length === 0 ? `
        <div class="alc-empty">
          <h3>Nog geen À la carte gerechtjes</h3>
          <p style="margin:0 0 14px; font-size:14px;">In de tab <strong>À la carte</strong> van je Google Doc staan nog geen gerechten. Kopieer het lege sjabloon uit de tab <em>Sjabloon</em> en start een nieuw gerecht met een <strong>Kop 1</strong> (een tekening is niet nodig).</p>
          <a class="btn btn-sm" href="${esc(S.docUrl)}" target="_blank" rel="noopener">Voeg gerecht toe in Google Doc ↗</a>
        </div>
      ` : (filtered.length ? `<div class="alc-grid">${filtered.map(renderAlcCard).join('')}</div>` : `
        <div class="alc-empty">
          <h3>Geen gerechtjes gevonden</h3>
          <p style="margin:0 0 12px; font-size:14px;">Geen enkel recept komt overeen met je zoekterm of filter.</p>
          <button class="btn btn-ghost btn-sm" type="button" id="alc-reset">Filters wissen</button>
        </div>`)}
    `;
    bindAlcFilterEvents(viewALaCarte);
    bindCardClicks();
    hydrateImages();
  }

  function viewAll() {
    setDocTitle('Alle gerechten · Gerechten');
    const filtered = S.recipes.filter(r => recipeMatches(r, S.filter));
    $('view').innerHTML = `
      <div class="toolbar" style="margin-bottom:18px;">
        <div class="filter-pills" id="media-pills">
          <button class="pill-btn ${S.filter.media === 'Alle' ? 'active' : ''}" type="button" data-media="Alle">Alle (${S.recipes.length})</button>
          <button class="pill-btn ${S.filter.media === 'photo' ? 'active' : ''}" type="button" data-media="photo">Met foto</button>
          <button class="pill-btn ${S.filter.media === 'sketch' ? 'active' : ''}" type="button" data-media="sketch">Alleen schets</button>
        </div>
        <input class="input search" id="alc-search" type="search" value="${esc(S.filter.query)}" placeholder="Zoek in alle gerechten…" aria-label="Zoek in alle gerechten" />
      </div>
      ${filtered.length ? `<div class="alc-grid">${filtered.map(renderAlcCard).join('')}</div>` : `
        <div class="alc-empty">
          <h3>Geen gerechten gevonden</h3>
          <p style="margin:0 0 12px; font-size:14px;">Pas je zoekterm of filter aan.</p>
          <button class="btn btn-ghost btn-sm" type="button" id="alc-reset">Filters wissen</button>
        </div>`}
    `;
    const searchEl = $('alc-search');
    if (searchEl) searchEl.addEventListener('input', () => { S.filter.query = searchEl.value; viewAll(); const s = $('alc-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
    document.querySelectorAll('#media-pills [data-media]').forEach(b => {
      b.addEventListener('click', () => { S.filter.media = b.dataset.media; viewAll(); });
    });
    if ($('alc-reset')) $('alc-reset').addEventListener('click', () => { S.filter = { course: 'Alle', media: 'Alle', query: '' }; viewAll(); });
    bindCardClicks();
    hydrateImages();
  }

  function bindAlcFilterEvents(rerender) {
    document.querySelectorAll('#alc-pills [data-course]').forEach(b => {
      b.addEventListener('click', () => { S.filter.course = b.dataset.course; rerender(); });
    });
    const searchEl = $('alc-search');
    if (searchEl) searchEl.addEventListener('input', () => { S.filter.query = searchEl.value; rerender(); const s = $('alc-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
    if ($('alc-reset')) $('alc-reset').addEventListener('click', () => { S.filter = { course: 'Alle', media: 'Alle', query: '' }; rerender(); });
  }

  function viewMenukaart() {
    setDocTitle('Menukaart · Mijn eigen 2-sterren menu');
    const twoStar = [...S.recipes.filter(r => r.category === 'two-star')]
      .sort((a, b) => courseRank(a.meta && a.meta.course) - courseRank(b.meta && b.meta.course));

    $('view').innerHTML = `
      <div class="menu-sheet">
        <p class="eyebrow" style="margin-bottom:4px;">Proeverij · Thuiskeuken</p>
        <h2>Mijn eigen 2-sterren menu</h2>
        <p class="sec-lead">Gegroepeerd per gang uit je Google Doc</p>
        ${twoStar.length ? twoStar.map(r => {
          const thumb = (r.drawings && r.drawings[0]) || (r.photos && r.photos[0]);
          const hasPhoto = r.photos && r.photos.length > 0;
          const course = (r.meta && r.meta.course) || 'Gerecht';
          return `
            <div class="menu-divider"></div>
            <div class="menu-course" role="button" tabindex="0" data-open="${esc(r.slug)}">
              <div class="eyebrow" style="color:#7A5C17; margin-bottom:2px;">${esc(course)} · ${hasPhoto ? 'Schets + Foto' : 'Concept schets'}</div>
              <div class="menu-course-name">${esc(r.title)}</div>
              ${r.summary ? `<p class="menu-course-sub">${esc(r.summary)}</p>` : ''}
              ${thumb ? mediaImg(thumb, r.title, 'menu-course-thumb') : ''}
            </div>`;
        }).join('') : `<div class="menu-divider"></div><p class="sec-lead">Voeg eerst een gerecht toe in de tab <strong>Mijn eigen 2-sterren menu</strong>.</p>`}
      </div>
    `;
    bindCardClicks();
    hydrateImages();
  }

  function viewDetail(slug) {
    const r = S.recipes.find(x => x.slug === slug);
    if (!r) { location.hash = 'twee-sterren'; return; }
    S.activeRecipe = r;
    setDocTitle(r.title);

    const isTwoStar = r.category === 'two-star';
    const hasDrawing = r.drawings && r.drawings.length > 0;
    const hasPhoto = r.photos && r.photos.length > 0;
    const course = (r.meta && r.meta.course) || (isTwoStar ? '2-sterren' : 'Gerecht');
    const ingTotal = countIngredients(r);
    const mepTotal = (r.miseEnPlace || []).length;
    const backHash = isTwoStar ? 'twee-sterren' : 'a-la-carte';
    const backLabel = isTwoStar ? '← Terug naar 2-sterren menu' : '← Terug naar À la carte';

    let visualHtml = '';
    if (hasDrawing && hasPhoto) {
      const dr = r.drawings[0], ph = r.photos[0];
      visualHtml = `
        <section aria-label="Vergelijking tekening en foto" style="margin-bottom:22px;">
          <div class="visual-head">
            <div class="seg" role="tablist" aria-label="Beeldmodus">
              <button class="active" type="button" data-compare="both">Naast elkaar</button>
              <button type="button" data-compare="sketch">Tekening</button>
              <button type="button" data-compare="photo">Foto</button>
            </div>
            <span class="mono">Klik op een beeld om in te zoomen</span>
          </div>
          <div class="visual-grid compare-both" id="cmp-grid">
            <figure class="media-frame sketch" id="cmp-sketch">
              <button class="media-img-btn" type="button" data-lightbox-id="${esc(dr.id)}" data-lightbox-cap="${esc(r.title)} — opmaakschets">
                ${mediaImg(dr, r.title + ' — tekening')}
                <span class="zoom-hint">⤢ Zoom in</span>
              </button>
              <figcaption class="media-caption"><span><strong>Tekening</strong> · Opmaakschets</span><span class="mono">Ontwerp</span></figcaption>
            </figure>
            <figure class="media-frame" id="cmp-photo">
              <button class="media-img-btn" type="button" data-lightbox-id="${esc(ph.id)}" data-lightbox-cap="${esc(r.title)} — echte foto">
                ${mediaImg(ph, r.title + ' — foto')}
                <span class="zoom-hint">⤢ Zoom in</span>
              </button>
              <figcaption class="media-caption"><span><strong>Foto</strong> · Echte gerecht</span><span class="mono">Resultaat</span></figcaption>
            </figure>
          </div>
        </section>`;
    } else if (hasDrawing) {
      const dr = r.drawings[0];
      visualHtml = `
        <section aria-label="Tekening en foto" style="margin-bottom:22px;">
          <div class="visual-head">
            <span class="mono">Opmaak &amp; beeldmateriaal</span>
            <span class="mono">Klik op de tekening om in te zoomen</span>
          </div>
          <div class="visual-grid">
            <figure class="media-frame sketch">
              <button class="media-img-btn" type="button" data-lightbox-id="${esc(dr.id)}" data-lightbox-cap="${esc(r.title)} — opmaakschets">
                ${mediaImg(dr, r.title + ' — tekening')}
                <span class="zoom-hint">⤢ Zoom in</span>
              </button>
              <figcaption class="media-caption"><span><strong>Tekening</strong> · Tweesterren-schets</span><span class="mono">Schets</span></figcaption>
            </figure>
            <aside class="photo-placeholder">
              <h3>Foto van het echte gerecht</h3>
              <p>Plak een foto onder <code>## Foto</code> bij dit gerecht in je Google Doc, dan verschijnt hier automatisch de vergelijking <strong>Tekening ↔ Foto</strong>.</p>
              <div style="margin-top:6px;"><a class="btn btn-ghost btn-sm" href="${esc(S.docUrl)}" target="_blank" rel="noopener">Foto toevoegen in Doc ↗</a></div>
            </aside>
          </div>
        </section>`;
    } else if (hasPhoto) {
      const ph = r.photos[0];
      visualHtml = `
        <section aria-label="Foto" style="margin-bottom:22px;">
          <div class="visual-grid single">
            <figure class="media-frame">
              <button class="media-img-btn" type="button" data-lightbox-id="${esc(ph.id)}" data-lightbox-cap="${esc(r.title)} — foto">
                ${mediaImg(ph, r.title + ' — foto')}
                <span class="zoom-hint">⤢ Zoom in</span>
              </button>
              <figcaption class="media-caption"><span><strong>Foto</strong> · ${esc(r.title)}</span><span class="mono">Resultaat</span></figcaption>
            </figure>
          </div>
        </section>`;
    } else if (!isTwoStar) {
      visualHtml = `
        <div class="alc-photo-strip" style="margin-bottom:22px;">
          <div>
            <strong style="font-size:14px;">Optionele foto van het gerecht</strong>
            <p>Geen tekening nodig bij À la carte. Plak je ooit een foto onder <code>## Foto</code> in het Google Doc, dan verschijnt die hier automatisch.</p>
          </div>
        </div>`;
    }

    const extraPhotos = r.photos && r.photos.length > 1 ? r.photos.slice(1) : [];
    const extraDrawings = r.drawings && r.drawings.length > 1 ? r.drawings.slice(1) : [];
    const extras = [...extraDrawings.map(x => ({ ...x, lbl: 'Tekening' })), ...extraPhotos.map(x => ({ ...x, lbl: 'Foto' }))];
    const extrasHtml = extras.length ? `
      <div class="recipe-grid" style="margin-bottom:22px;">
        ${extras.map(img => `
          <figure class="media-frame">
            <button class="media-img-btn" type="button" data-lightbox-id="${esc(img.id)}" data-lightbox-cap="${esc(r.title)} — ${esc(img.lbl)}">
              ${mediaImg(img, r.title)}
              <span class="zoom-hint">⤢ Zoom in</span>
            </button>
            <figcaption class="media-caption"><span><strong>${esc(img.lbl)}</strong></span></figcaption>
          </figure>`).join('')}
      </div>` : '';

    $('view').innerHTML = `
      <article>
        <div class="detail-top-nav">
          <button class="btn-link" type="button" id="btn-back">${backLabel}</button>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <a class="btn btn-ghost btn-sm" id="btn-print" href="${esc(location.origin + location.pathname + '#print/' + encodeURIComponent(r.slug))}" target="_blank" rel="noopener">PDF (1 pagina) ↗</a>
            <a class="btn btn-ghost btn-sm" href="${esc(S.docUrl)}" target="_blank" rel="noopener">Bewerk in Google Doc ↗</a>
          </div>
        </div>

        <header class="cover" style="margin-bottom:22px;">
          <div class="badge-row">
            <span class="badge ${isTwoStar ? 'star' : 'teal'}">${isTwoStar ? '★★ ' : ''}${esc(course)}</span>
            ${(r.meta && r.meta.status) ? `<span class="badge outline">${esc(r.meta.status)}</span>` : ''}
            ${hasDrawing && hasPhoto ? '<span class="badge teal">Schets + Foto</span>' : (hasDrawing && !hasPhoto ? '<span class="badge outline">Alleen schets</span>' : '')}
          </div>
          <h1 style="font-size:clamp(28px, 4vw, 40px); margin:6px 0 10px;">${esc(r.title)}</h1>
          ${r.summary ? `<p class="lead">${esc(r.summary)}</p>` : ''}
          <div class="kpi-strip">
            <span>Gang: <strong>${esc(course)}</strong></span>
            ${(r.meta && r.meta.servings) ? `<span>Personen: <strong>${esc(r.meta.servings)}</strong></span>` : ''}
            ${(r.meta && r.meta.time) ? `<span>Tijd: <strong>${esc(r.meta.time)}</strong></span>` : ''}
            <span>Bron: <strong>${esc(r.tabTitle)}</strong></span>
          </div>
        </header>

        ${visualHtml}
        ${extrasHtml}

        <section class="recipe-layout" aria-label="Receptdetails">
          <div class="recipe-side">
            ${ingTotal ? `
              <div class="card">
                <div class="card-head">
                  <h2>Ingrediënten</h2>
                  <div class="card-actions">
                    <span id="ing-count">0 / ${ingTotal} afgevinkt</span>
                    <button class="btn-link" type="button" id="ing-reset">Reset</button>
                  </div>
                </div>
                <div class="progress-bar" aria-hidden="true"><div id="ing-bar"></div></div>
                ${r.ingredients.map(g => `
                  <div class="comp-group">
                    ${g.group ? `<div class="comp-label"><span>${esc(g.group)}</span></div>` : ''}
                    <ul class="checklist" data-checklist="ing">
                      ${g.items.map(it => `<li><label><input type="checkbox" /><span>${esc(it)}</span></label></li>`).join('')}
                    </ul>
                  </div>`).join('')}
              </div>` : ''}

            ${mepTotal ? `
              <div class="card">
                <div class="card-head">
                  <h2>Mise en place</h2>
                  <div class="card-actions">
                    <span id="mep-count">0 / ${mepTotal} klaar</span>
                    <button class="btn-link" type="button" id="mep-reset">Reset</button>
                  </div>
                </div>
                <ul class="checklist" data-checklist="mep" style="gap:12px;">
                  ${r.miseEnPlace.map(item => {
                    const p = splitLabelValue(item);
                    return `
                      <li>
                        <label>
                          <input type="checkbox" />
                          <div class="mep-item">
                            ${p.label ? `
                              <div class="mep-title-row">
                                <span class="mep-title">${esc(p.label)}</span>
                                ${p.badge ? `<span class="mep-badge ${mepBadgeTone(p.badge)}">${esc(p.badge)}</span>` : ''}
                              </div>
                              <span class="mep-desc">${esc(p.desc)}</span>
                            ` : `<span class="mep-desc" style="color:var(--ink);">${esc(p.desc)}</span>`}
                          </div>
                        </label>
                      </li>`;
                  }).join('')}
                </ul>
              </div>` : ''}
          </div>

          <div class="recipe-main">
            ${(r.steps && r.steps.length) ? `
              <div class="card">
                <div class="card-head">
                  <h2>Stap voor stap</h2>
                  <span class="mono">${r.steps.length > 1 || r.steps[0].group ? r.steps.length + ' onderdelen' : 'Bereiding'}</span>
                </div>
                ${r.steps.map((g, gi) => {
                  const items = g.items || [];
                  const regularSteps = items.filter(it => !/^resultaat\s*:/i.test(it));
                  const resultLines = items.filter(it => /^resultaat\s*:/i.test(it));
                  const tag = stepTag(g.group);
                  const isPlate = /bord|dress/i.test(g.group);
                  return `
                    <div class="step-block">
                      ${g.group ? `
                        <div class="step-block-head">
                          <div class="step-block-title">
                            <span class="step-letter ${isPlate ? 'plate' : ''}">${esc(stepLetter(g.group, gi))}</span>
                            <h3>${esc(stepDisplayTitle(g.group))}</h3>
                          </div>
                          ${tag ? `<span class="badge ${stepBadgeTone(g.group)}">${esc(tag)}</span>` : ''}
                        </div>` : ''}
                      <ol class="step-list">
                        ${regularSteps.map(s => `<li><span>${esc(s)}</span></li>`).join('')}
                      </ol>
                      ${resultLines.map(rl => `<div class="step-result"><strong>Resultaat:</strong> ${esc(rl.replace(/^resultaat\s*:\s*/i, ''))}</div>`).join('')}
                    </div>`;
                }).join('')}
              </div>` : ''}

            ${(r.tips && r.tips.length) ? `
              <div class="card">
                <div class="card-head">
                  <h2>Tips</h2>
                  <span class="mono">Ervaring &amp; notities</span>
                </div>
                ${r.tips.map(t => {
                  const m = String(t).match(/^([^:]{2,52}):\s*(.+)$/);
                  const tone = tipTone(t);
                  return `<div class="note-strip ${tone}">${m ? `<strong>${esc(m[1])}:</strong> ${esc(m[2])}` : esc(t)}</div>`;
                }).join('')}
              </div>` : ''}
          </div>
        </section>
      </article>
    `;

    $('btn-back').addEventListener('click', () => { location.hash = backHash; });
    bindChecklist('ing', 'ing-count', 'afgevinkt', 'ing-reset', 'ing-bar');
    bindChecklist('mep', 'mep-count', 'klaar', 'mep-reset', null);

    document.querySelectorAll('[data-compare]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.compare;
        document.querySelectorAll('[data-compare]').forEach(b => b.classList.toggle('active', b === btn));
        const g = $('cmp-grid'), sk = $('cmp-sketch'), ph = $('cmp-photo');
        if (!g || !sk || !ph) return;
        sk.hidden = mode === 'photo';
        ph.hidden = mode === 'sketch';
        g.classList.toggle('compare-both', mode === 'both');
        g.classList.toggle('single', mode !== 'both');
      });
    });

    bindLightboxTriggers();
    hydrateImages();
  }

  /* ---------- 1-pagina A4 PDF / Print fiche ---------- */
  function buildPrintSheetHtml(r) {
    const isTwoStar = r.category === 'two-star';
    const course = (r.meta && r.meta.course) || (isTwoStar ? '2-sterren' : 'Gerecht');
    const dr = r.drawings && r.drawings[0];
    const ph = r.photos && r.photos[0];
    const thumbs = [];
    if (dr && Api.getCachedImage && Api.getCachedImage(dr.id)) {
      thumbs.push({ src: Api.getCachedImage(dr.id), label: 'Tekening' });
    }
    if (ph && Api.getCachedImage && Api.getCachedImage(ph.id)) {
      thumbs.push({ src: Api.getCachedImage(ph.id), label: 'Foto' });
    }
    const ingHtml = (r.ingredients || []).map(g => `
      <div class="ps-group">
        ${g.group ? `<div class="ps-group-label">${esc(g.group)}</div>` : ''}
        <ul class="ps-ing-list">
          ${(g.items || []).map(it => `<li><span class="ps-box"></span><span>${esc(it)}</span></li>`).join('')}
        </ul>
      </div>`).join('');

    const mepHtml = (r.miseEnPlace || []).map(item => {
      const p = splitLabelValue(item);
      return `<li>${p.label
        ? `<div class="ps-mep-head"><strong>${esc(p.label)}</strong>${p.badge ? `<span class="ps-mep-tag">${esc(p.badge)}</span>` : ''}</div>${esc(p.desc)}`
        : esc(p.desc)}</li>`;
    }).join('');

    const stepsHtml = (r.steps || []).map((g, gi) => {
      const items = g.items || [];
      const regularSteps = items.filter(it => !/^resultaat\s*:/i.test(it));
      const resultLines = items.filter(it => /^resultaat\s*:/i.test(it));
      const tag = stepTag(g.group);
      const isPlate = /bord|dress/i.test(g.group);
      return `
        <div class="ps-step-block">
          ${g.group ? `
            <div class="ps-step-head">
              <div class="ps-step-head-left">
                <span class="ps-step-letter ${isPlate ? 'plate' : ''}">${esc(stepLetter(g.group, gi))}</span>
                <h4 class="ps-step-title">${esc(stepDisplayTitle(g.group))}</h4>
              </div>
              ${tag ? `<span class="ps-step-tag">${esc(tag)}</span>` : ''}
            </div>` : ''}
          <ol class="ps-steps">
            ${regularSteps.map(s => `<li>${esc(s)}</li>`).join('')}
          </ol>
          ${resultLines.map(rl => `<div class="ps-result"><strong>Resultaat:</strong> ${esc(rl.replace(/^resultaat\s*:\s*/i, ''))}</div>`).join('')}
        </div>`;
    }).join('');

    const tipsHtml = (r.tips || []).map(t => {
      const m = String(t).match(/^([^:]{2,52}):\s*(.+)$/);
      const tone = tipTone(t);
      return `<div class="ps-tip ${tone}">${m ? `<strong>${esc(m[1])}:</strong> ${esc(m[2])}` : esc(t)}</div>`;
    }).join('');

    return `
      <div class="ps-wrap">
        <header class="ps-header">
          <div class="ps-head-text">
            <p class="ps-eyebrow">dirkdepre.net · Private Journal · ${esc(r.tabTitle || 'Gerechten')}</p>
            <div class="ps-badges">
              <span class="ps-badge ${isTwoStar ? 'star' : 'teal'}">${isTwoStar ? '★★ ' : ''}${esc(course)}</span>
              ${(r.meta && r.meta.status) ? `<span class="ps-badge">${esc(r.meta.status)}</span>` : ''}
            </div>
            <h1 class="ps-title">${esc(r.title)}</h1>
            ${r.summary ? `<p class="ps-summary">${esc(r.summary)}</p>` : ''}
            <div class="ps-meta">
              <span>Gang: <strong>${esc(course)}</strong></span>
              ${(r.meta && r.meta.servings) ? `<span>Personen: <strong>${esc(r.meta.servings)}</strong></span>` : ''}
              ${(r.meta && r.meta.time) ? `<span>Tijd: <strong>${esc(r.meta.time)}</strong></span>` : ''}
              <span>Bron: <strong>${esc(r.tabTitle || 'Google Docs')}</strong></span>
            </div>
          </div>
          ${thumbs.length ? `
            <div class="ps-thumbs">
              ${thumbs.map(t => `<figure class="ps-thumb"><img src="${t.src}" alt="${esc(t.label)}" /><figcaption>${esc(t.label)}</figcaption></figure>`).join('')}
            </div>` : ''}
        </header>

        <div class="ps-grid">
          <div class="ps-col-side">
            ${ingHtml ? `<section class="ps-sec"><h2 class="ps-sec-title">Ingrediënten</h2>${ingHtml}</section>` : ''}
            ${mepHtml ? `<section class="ps-sec"><h2 class="ps-sec-title">Mise en place</h2><ul class="ps-mep-list">${mepHtml}</ul></section>` : ''}
          </div>
          <div class="ps-col-main">
            ${stepsHtml ? `<section class="ps-sec"><h2 class="ps-sec-title">Stap voor stap</h2>${stepsHtml}</section>` : ''}
            ${tipsHtml ? `<section class="ps-sec ps-tips"><h2 class="ps-sec-title">Tips</h2><div class="ps-tip-grid">${tipsHtml}</div></section>` : ''}
          </div>
        </div>

        <footer class="ps-footer">
          <span>Gerechten Journal · Keuken-fiche (1 pagina A4)</span>
          <span>${esc(new Date().toLocaleDateString('nl-BE'))}</span>
        </footer>
      </div>`;
  }

  function preparePrintSheet(r) {
    const sheet = $('print-sheet');
    if (!sheet || !r) return;
    sheet.innerHTML = buildPrintSheetHtml(r);
    sheet.style.zoom = '';
    sheet.classList.add('measuring');
    // 279mm A4 printable height (297 - 18mm margins) ≈ 1054px @ 96dpi; keep safety buffer
    const maxHeightPx = 1030;
    const h = sheet.scrollHeight;
    if (h > maxHeightPx) {
      const scale = Math.max(0.60, maxHeightPx / h);
      sheet.style.zoom = scale.toFixed(3);
    }
    sheet.classList.remove('measuring');
    document.body.classList.add('print-one-page');
  }

  function exitPrintPreviewMode() {
    document.body.classList.remove('print-preview-mode');
    document.body.classList.remove('print-one-page');
    const bar = $('print-bar');
    if (bar) bar.hidden = true;
    const sheet = $('print-sheet');
    if (sheet) sheet.style.zoom = '';
  }

  function cleanupPrintSheet() {
    document.body.classList.remove('print-one-page');
    const sheet = $('print-sheet');
    if (sheet && !document.body.classList.contains('print-preview-mode')) sheet.style.zoom = '';
  }

  async function viewPrintMode(slug) {
    const r = S.recipes.find(x => x.slug === slug);
    if (!r) { exitPrintPreviewMode(); location.hash = 'twee-sterren'; return; }
    S.activeRecipe = r;
    document.title = r.title;
    document.body.classList.add('print-preview-mode');
    const bar = $('print-bar');
    const info = $('print-bar-info');
    const backBtn = $('print-bar-back');
    const goBtn = $('print-bar-go');
    bar.hidden = false;
    info.textContent = 'Beelden laden voor 1-pagina PDF…';

    backBtn.onclick = () => {
      exitPrintPreviewMode();
      location.hash = 'gerecht/' + r.slug;
    };
    goBtn.onclick = () => window.print();

    // Render direct met wat al beschikbaar is, wacht op ontbrekende beelden, en meet dan de exacte A4-hoogte
    preparePrintSheet(r);
    const ids = [];
    if (r.drawings && r.drawings[0] && r.drawings[0].id) ids.push(r.drawings[0].id);
    if (r.photos && r.photos[0] && r.photos[0].id) ids.push(r.photos[0].id);
    if (ids.length) {
      await Promise.all(ids.map(id => Api.recipeImage(id).catch(() => null)));
    }
    if (!document.body.classList.contains('print-preview-mode') || S.activeRecipe !== r) return;
    preparePrintSheet(r);
    document.body.classList.remove('print-one-page');
    info.textContent = '1 pagina A4 · klik Opslaan als PDF (of Cmd+P)';

    if (window.self === window.top) {
      setTimeout(() => {
        if (document.body.classList.contains('print-preview-mode') && S.activeRecipe === r) {
          window.print();
        }
      }, 300);
    }
  }

  window.addEventListener('beforeprint', () => {
    if (S.activeRecipe && !document.body.classList.contains('print-one-page') && !document.body.classList.contains('print-preview-mode')) {
      preparePrintSheet(S.activeRecipe);
    }
  });
  window.addEventListener('afterprint', cleanupPrintSheet);

  /* ---------- routing ---------- */
  function route() {
    const raw = (location.hash || '').replace(/^#/, '');
    const [tab, arg] = raw.split('/');

    if (tab === 'print' && arg) {
      viewPrintMode(decodeURIComponent(arg));
      return;
    }

    exitPrintPreviewMode();

    const activeTab = (tab === 'gerecht')
      ? ((S.recipes.find(r => r.slug === arg) || {}).category === 'two-star' ? 'twee-sterren' : 'a-la-carte')
      : (['twee-sterren', 'a-la-carte', 'menukaart', 'alle'].includes(tab) ? tab : 'twee-sterren');

    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === activeTab));

    if (tab === 'gerecht' && arg) viewDetail(decodeURIComponent(arg));
    else {
      S.activeRecipe = null;
      if (activeTab === 'a-la-carte') viewALaCarte();
      else if (activeTab === 'menukaart') viewMenukaart();
      else if (activeTab === 'alle') viewAll();
      else viewTwoStar();
    }

    window.scrollTo({ top: 0 });
  }

  function showAuthNeeded(msg, docUrl) {
    $('loading').hidden = true;
    $('app').hidden = false;
    $('btn-doc').href = docUrl || DEFAULT_DOC_URL;
    $('btn-doc').hidden = false;
    $('view').innerHTML = `
      <div class="card" style="max-width:680px;">
        <p class="eyebrow">Eénmalige autorisatie</p>
        <h2>Geef Apps Script leesrechten op Google Docs</h2>
        <p class="sec-lead" style="margin:8px 0 14px;">${esc(msg || 'De API mag het nieuwe Google Doc nog niet uitlezen.')}</p>
        <ol class="step-list" style="margin-bottom:18px;">
          <li><span>Open de Apps Script editor hieronder.</span></li>
          <li><span>Kies bovenaan functie <strong>TEST_LEES_GERECHTEN</strong> en klik op <strong>Uitvoeren</strong> → <strong>Toestaan</strong>.</span></li>
          <li><span>Kom terug en klik op <strong>Opnieuw proberen</strong>.</span></li>
        </ol>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <a class="btn" href="${esc(APPS_SCRIPT_EDITOR_URL)}" target="_blank" rel="noopener">Open Apps Script editor ↗</a>
          <button class="btn btn-ghost" type="button" id="btn-retry-auth">Opnieuw proberen</button>
        </div>
      </div>`;
    $('btn-retry-auth').addEventListener('click', () => loadData(true));
  }

  async function loadData(fresh = false) {
    $('loading').hidden = false;
    $('loading').textContent = fresh ? 'Vernieuwen uit Google Docs…' : 'Laden uit Google Docs…';
    try {
      const res = await Api.get('recipes', { fresh });
      S.docUrl = res.docUrl || DEFAULT_DOC_URL;
      S.recipes = res.recipes || [];
      S.generated = res.generated || null;
      $('btn-doc').href = S.docUrl;
      $('btn-doc').hidden = false;
      $('lead').textContent = `${S.recipes.length} ${S.recipes.length === 1 ? 'gerecht' : 'gerechten'} · live uit Google Docs (Mijn eigen 2-sterren menu & À la carte).`;
      $('loading').hidden = true;
      $('app').hidden = false;
      route();
    } catch (e) {
      if (e instanceof Api.Unauthorized) throw e;
      if (/auth_required|leesrechten/i.test(String(e && e.message))) {
        showAuthNeeded(e.message, S.docUrl);
        return;
      }
      $('loading').textContent = 'Kon gerechten niet laden: ' + (e && e.message ? e.message : String(e));
    }
  }

  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => { location.hash = btn.dataset.view; });
  });
  $('btn-refresh').addEventListener('click', () => { Api.clearCache(); loadData(true); });
  window.addEventListener('hashchange', route);

  Api.boot(() => loadData(false));
})();
