/* Private Journal · API-client met toegangscode */
(function () {
  // Eén plek voor de API-URL (Apps Script web-app).
  const API_URL = 'https://script.google.com/macros/s/AKfycbwoUrx7fETMMGDf1n3kUix7FnrvNDGCYS42H7ciK1_PDnAS8L-6dGIL79Rmb38wPZI/exec';
  const KEY_STORE = 'pj_key';
  const CACHE_TTL = 5 * 60 * 1000;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  function cacheGet(action) {
    try {
      const raw = sessionStorage.getItem('pj_c2_' + action);
      if (!raw) return null;
      const { t, d } = JSON.parse(raw);
      return Date.now() - t < CACHE_TTL ? d : null;
    } catch (e) { return null; }
  }
  function cacheSet(action, d) {
    try { sessionStorage.setItem('pj_c2_' + action, JSON.stringify({ t: Date.now(), d })); } catch (e) {}
  }
  const imgCache = new Map();
  const imgInflight = new Map();

  function cacheClear() {
    imgCache.clear();
    try { Object.keys(sessionStorage).filter(k => k.startsWith('pj_c')).forEach(k => sessionStorage.removeItem(k)); } catch (e) {}
  }

  async function recipeImage(id) {
    if (!id) throw new Error('missing_id');
    if (imgCache.has(id)) return imgCache.get(id);
    if (imgInflight.has(id)) return imgInflight.get(id);
    const key = store.get(KEY_STORE) || '';
    const p = (async () => {
      try {
        const res = await fetch(`${API_URL}?action=recipeImage&id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`);
        const data = await res.json();
        if (data && data.error === 'unauthorized') throw new Unauthorized('unauthorized');
        if (!data || data.success === false || !data.dataUrl) throw new Error((data && data.error) || 'Afbeelding laden mislukt');
        imgCache.set(id, data.dataUrl);
        return data.dataUrl;
      } finally {
        imgInflight.delete(id);
      }
    })();
    imgInflight.set(id, p);
    return p;
  }

  class Unauthorized extends Error {}

  async function get(action, { fresh = false } = {}) {
    if (!fresh) { const c = cacheGet(action); if (c) return c; }
    const key = store.get(KEY_STORE) || '';
    const extra = fresh ? '&fresh=1' : '';
    const res = await fetch(`${API_URL}?action=${encodeURIComponent(action)}&key=${encodeURIComponent(key)}${extra}`);
    const data = await res.json();
    if (data && data.error === 'unauthorized') throw new Unauthorized('unauthorized');
    if (data && data.success === false) throw new Error(data.error || 'Onbekende fout');
    cacheSet(action, data);
    return data;
  }

  async function post(payload) {
    const key = store.get(KEY_STORE) || '';
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ ...payload, key }) });
    const data = await res.json();
    if (data && data.error === 'unauthorized') throw new Unauthorized('unauthorized');
    cacheClear();
    return data;
  }

  function lockScreen() {
    let el = document.getElementById('pj-lock');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'pj-lock';
    el.className = 'lock';
    el.innerHTML = `
      <div class="card">
        <p class="eyebrow">dirkdepre.net · Private Journal</p>
        <h3>Privé-omgeving</h3>
        <p class="sec-lead" style="margin-bottom:16px">Geef je toegangscode in. Die wordt enkel op dit toestel bewaard.</p>
        <form id="pj-lock-form">
          <div class="field"><label for="pj-key">Toegangscode</label>
            <input class="input" id="pj-key" type="password" autocomplete="current-password" required></div>
          <div class="form-msg" id="pj-lock-msg"></div>
          <div class="modal-actions"><button class="btn" type="submit">Openen</button></div>
        </form>
      </div>`;
    document.body.appendChild(el);
    return el;
  }

  /** Zorgt voor een geldige code en roept dan onReady() op. */
  async function boot(onReady) {
    const tryRun = async () => {
      try { await onReady(); return true; }
      catch (e) {
        if (e instanceof Unauthorized) return false;
        throw e;
      }
    };
    if (store.get(KEY_STORE) && await tryRun()) return;
    store.del(KEY_STORE);
    const el = lockScreen();
    el.classList.add('open');
    const form = el.querySelector('#pj-lock-form');
    const msg = el.querySelector('#pj-lock-msg');
    el.querySelector('#pj-key').focus();
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      msg.className = 'form-msg'; msg.textContent = 'Controleren…';
      store.set(KEY_STORE, el.querySelector('#pj-key').value.trim());
      try {
        await get('ping', { fresh: true });
        el.classList.remove('open');
        await onReady();
      } catch (e) {
        store.del(KEY_STORE);
        msg.className = 'form-msg err';
        msg.textContent = e instanceof Unauthorized ? 'Onjuiste toegangscode.' : 'Verbinding mislukt. Probeer opnieuw.';
      }
    };
  }

  window.Api = { get, post, boot, Unauthorized, clearCache: cacheClear, recipeImage, getCachedImage: (id) => imgCache.get(id) || '' };
})();
