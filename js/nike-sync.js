/* Private Journal · Beveiligde sessie-only Nike Run Club Sync (Account 1 & 2)
   - Geen wachtwoorden in de app of server
   - Tokens uitsluitend via HTTPS POST (nooit in GET-URLs)
   - Tijdelijk in Apps Script CacheService (max. 1 uur) of meteen gewist na sync
   - 0 secrets in de 1-klik bookmarklet */
(function () {
  const { esc } = Fmt;
  const $ = (id) => document.getElementById(id);

  let HELPERS = null;
  let BUSY = false;
  let STATUS = {
    acc1: { hasToken: false, hasRefresh: false, expiresAt: null, expired: false },
    acc2: { hasToken: false, hasRefresh: false, expiresAt: null, expired: false }
  };

  function parseTokenInput(raw) {
    const s = String(raw || '').trim();
    if (!s) return { token: '', refreshToken: '', clientId: '' };
    if (s.startsWith('{')) {
      try {
        const obj = JSON.parse(s);
        return {
          token: String(obj.token || obj.access_token || '').replace(/^Bearer\s+/i, '').trim(),
          refreshToken: String(obj.refreshToken || obj.refresh_token || '').trim(),
          clientId: String(obj.clientId || obj.client_id || '').trim()
        };
      } catch (e) { /* val terug op ruwe token */ }
    }
    return {
      token: s.replace(/^["']+|["']+$/g, '').replace(/^Bearer\s+/i, '').replace(/^["']+|["']+$/g, '').trim(),
      refreshToken: '',
      clientId: ''
    };
  }

  function buildBookmarklet(acc) {
    const targetUrl = window.location.origin + window.location.pathname;
    const targetOrigin = window.location.origin;
    const fnStr = `javascript:(function(){var h=location.hostname;if(!/(^|\\.)nike\\.com$/i.test(h)){alert('Log eerst in op nike.com en klik daarna opnieuw op deze bookmarklet.');return;}var jwtRe=/^eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+/;var tok='',ref='',cid='';function scan(obj){if(!obj||typeof obj!=='object')return;if(!tok&&typeof obj.access_token==='string'&&jwtRe.test(obj.access_token))tok=obj.access_token;if(!tok&&typeof obj.accessToken==='string'&&jwtRe.test(obj.accessToken))tok=obj.accessToken;if(!ref&&typeof obj.refresh_token==='string'&&obj.refresh_token.length>10)ref=obj.refresh_token;if(!ref&&typeof obj.refreshToken==='string'&&obj.refreshToken.length>10)ref=obj.refreshToken;if(!cid&&typeof obj.client_id==='string')cid=obj.client_id;if(!cid&&typeof obj.clientId==='string')cid=obj.clientId;}function tryStr(v){if(!v)return;var s=String(v);if(s.charAt(0)==='{'||s.charAt(0)==='['){try{var p=JSON.parse(s);scan(p);if(p&&typeof p==='object'){Object.keys(p).forEach(function(k){if(typeof p[k]==='object')scan(p[k]);});}}catch(e){}}else if(!tok){var m=s.match(/eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+/);if(m)tok=m[0];}}[localStorage,sessionStorage].forEach(function(st){try{for(var i=0;i<st.length;i++){tryStr(st.getItem(st.key(i)));}}catch(e){}});try{document.cookie.split(';').forEach(function(c){try{tryStr(decodeURIComponent(c.split('=').slice(1).join('=')));}catch(e){}});}catch(e){}if(!tok){alert('Geen actief Nike Bearer-token gevonden in deze tab.\\n\\nTip: open DevTools (Option+Cmd+I) -> Netwerk -> filter op api.nike.com -> kopieer de Authorization: Bearer waarde en plak die op Lopen.');return;}var payload={type:'pj_nike_token',account:'${acc}',token:tok,refreshToken:ref,clientId:cid};try{if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(JSON.stringify({token:tok,refreshToken:ref,clientId:cid})).catch(function(){});}catch(e){}var w=window.open(${JSON.stringify(targetUrl + '#nike-sync-acc-' + acc)},'pj_nike_sync');if(!w){alert('Token gekopieerd naar klembord! Sta pop-ups toe of plak het token op Lopen (Account ${acc}).');return;}var sent=false;function send(){if(sent)return;sent=true;try{w.postMessage(payload,${JSON.stringify(targetOrigin)});}catch(e){}}window.addEventListener('message',function onR(ev){if(ev.origin===${JSON.stringify(targetOrigin)}&&ev.data&&ev.data.type==='pj_nike_ready'){window.removeEventListener('message',onR);send();}});setTimeout(send,1200);})();`;
    return fnStr;
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function statusBadgeHtml(st) {
    if (!st || !st.hasToken) return '<span class="badge">Geen sessie</span>';
    if (st.expired) return '<span class="badge down">Verlopen</span>';
    const until = formatTime(st.expiresAt);
    const ref = st.hasRefresh ? ' <span class="badge back" title="Refresh-token aanwezig">auto-refresh</span>' : '';
    return `<span class="badge up">Actief${until ? ' · tot ' + esc(until) : ''}</span>${ref}`;
  }

  function setMsg(text, kind) {
    const el = $('nk-msg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'form-msg' + (kind ? ' ' + kind : '');
  }

  function setBusy(busy) {
    BUSY = !!busy;
    const modal = $('nike-modal');
    if (!modal) return;
    modal.querySelectorAll('button[data-nk-action], #nk-sync-all, #nk-clear-all').forEach(b => {
      b.disabled = BUSY;
    });
  }

  function clearInputs() {
    ['1', '2'].forEach(acc => {
      const el = $('nk-tok-' + acc);
      if (el) el.value = '';
    });
  }

  function renderStatus() {
    ['1', '2'].forEach(acc => {
      const el = $('nk-status-' + acc);
      if (el) el.innerHTML = statusBadgeHtml(STATUS['acc' + acc]);
    });
  }

  function updateStatus(ts) {
    if (!ts) return;
    if (ts.acc1 || ts.acc2) {
      STATUS = {
        acc1: ts.acc1 || STATUS.acc1,
        acc2: ts.acc2 || STATUS.acc2
      };
    } else {
      STATUS = {
        acc1: { hasToken: !!ts.hasToken1, hasRefresh: false, expiresAt: null, expired: false },
        acc2: { hasToken: !!ts.hasToken2, hasRefresh: false, expiresAt: null, expired: false }
      };
    }
    renderStatus();
  }

  function clearAfterChecked() {
    const cb = $('nk-clear-after');
    return cb ? !!cb.checked : true;
  }

  function openModal() {
    const m = $('nike-modal');
    if (!m) return;
    renderStatus();
    setMsg('', '');
    m.classList.add('open');
  }

  function closeModal() {
    clearInputs();
    const m = $('nike-modal');
    if (m) m.classList.remove('open');
  }

  async function testAndSave(acc) {
    if (BUSY) return;
    const inp = $('nk-tok-' + acc);
    const parsed = parseTokenInput(inp ? inp.value : '');
    if (inp) inp.value = '';
    if (!parsed.token && !STATUS['acc' + acc].hasToken && !STATUS['acc' + acc].hasRefresh) {
      setMsg(`Plak eerst een sessie-token voor Account ${acc} of gebruik de bookmarklet.`, 'err');
      return;
    }
    setBusy(true);
    setMsg(`Token voor Account ${acc} testen bij Nike…`, '');
    try {
      if (parsed.refreshToken) {
        const saveRes = await Api.post({
          action: 'saveNikeToken',
          account: acc,
          token: parsed.token,
          refreshToken: parsed.refreshToken,
          clientId: parsed.clientId,
          autoSync: false
        });
        if (!saveRes.success) throw new Error(saveRes.message || 'Opslaan mislukt');
        if (saveRes.tokenStatus) updateStatus(saveRes.tokenStatus);
      }
      const res = await Api.post({
        action: 'validateNikeToken',
        account: acc,
        token: parsed.token
      });
      if (res.tokenStatus) updateStatus(res.tokenStatus);
      setMsg(res.message || (res.valid ? 'Token geldig.' : 'Token ongeldig.'), res.valid ? 'ok' : 'err');
    } catch (e) {
      setMsg('Fout bij testen: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function syncAccount(acc) {
    if (BUSY) return;
    const inp = $('nk-tok-' + acc);
    const parsed = parseTokenInput(inp ? inp.value : '');
    if (inp) inp.value = '';
    const payload = {
      action: 'syncNike',
      account: acc,
      clearAfterSync: clearAfterChecked()
    };
    if (parsed.token) payload['token' + acc] = parsed.token;
    if (parsed.refreshToken) payload['refreshToken' + acc] = parsed.refreshToken;
    if (parsed.clientId) payload['clientId' + acc] = parsed.clientId;

    setBusy(true);
    setMsg(`Account ${acc} synchroniseren met Nike Run Club…`, '');
    try {
      const res = await Api.post(payload);
      if (res.tokenStatus) updateStatus(res.tokenStatus);
      const hasErr = (res.errors && res.errors.length > 0) || !res.success;
      setMsg(res.message || 'Sync voltooid.', hasErr ? 'err' : 'ok');
      if (HELPERS && HELPERS.toast) HELPERS.toast(res.message || 'Nike sync klaar.');
      if (res.added > 0 && HELPERS && HELPERS.reload) await HELPERS.reload();
    } catch (e) {
      setMsg('Sync mislukt: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function syncBoth() {
    if (BUSY) return;
    const p1 = parseTokenInput($('nk-tok-1') ? $('nk-tok-1').value : '');
    const p2 = parseTokenInput($('nk-tok-2') ? $('nk-tok-2').value : '');
    clearInputs();
    const payload = {
      action: 'syncNike',
      account: 'all',
      clearAfterSync: clearAfterChecked()
    };
    if (p1.token) payload.token1 = p1.token;
    if (p1.refreshToken) payload.refreshToken1 = p1.refreshToken;
    if (p1.clientId) payload.clientId1 = p1.clientId;
    if (p2.token) payload.token2 = p2.token;
    if (p2.refreshToken) payload.refreshToken2 = p2.refreshToken;
    if (p2.clientId) payload.clientId2 = p2.clientId;

    setBusy(true);
    setMsg('Beide Nike-accounts synchroniseren…', '');
    try {
      const res = await Api.post(payload);
      if (res.tokenStatus) updateStatus(res.tokenStatus);
      const hasErr = (res.errors && res.errors.length > 0) || !res.success;
      setMsg(res.message || 'Sync voltooid.', hasErr ? 'err' : 'ok');
      if (HELPERS && HELPERS.toast) HELPERS.toast(res.message || 'Nike sync klaar.');
      if (res.added > 0 && HELPERS && HELPERS.reload) await HELPERS.reload();
    } catch (e) {
      setMsg('Sync mislukt: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function clearSession(account) {
    if (BUSY) return;
    setBusy(true);
    setMsg('Sessie-token(s) wissen…', '');
    try {
      const res = await Api.post({ action: 'clearNikeTokens', account });
      if (res.tokenStatus) updateStatus(res.tokenStatus);
      setMsg(res.message || 'Gewist.', res.success ? 'ok' : 'err');
    } catch (e) {
      setMsg('Wissen mislukt: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  function injectModal() {
    if ($('nike-modal')) return;
    const bm1 = buildBookmarklet('1');
    const bm2 = buildBookmarklet('2');
    const wrap = document.createElement('div');
    wrap.id = 'nike-modal';
    wrap.className = 'overlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'nk-title');
    wrap.innerHTML = `
      <div class="modal nike-modal">
        <p class="eyebrow" style="margin-bottom:4px;">Nike Run Club · Beveiligde sessie-sync</p>
        <h3 id="nk-title">Nike-accounts synchroniseren</h3>
        <p class="sec-lead" style="margin-bottom:14px;">Geen wachtwoorden opslaan: log zelf in op <strong>nike.com</strong> en stuur enkel je tijdelijke sessie-token versleuteld via HTTPS POST naar je sessiecache (max. 1 uur).</p>

        <div class="nike-bm-box">
          <div class="nike-bm-head">
            <strong>1-klik Bookmarklets</strong>
            <a class="btn-link" href="https://www.nike.com/be/nl/" target="_blank" rel="noopener">1. Open &amp; log in op nike.com ↗</a>
          </div>
          <p class="muted" style="margin:4px 0 8px;font-size:12.5px;">Sleep één of beide knoppen naar je bladwijzerbalk. Na inloggen op nike.com klik je erop: het token wordt automatisch opgehaald en doorgestuurd (bevat 0 secrets).</p>
          <div class="nike-bm-links">
            <a class="nike-bm-drag" id="nk-bm-1" href="${esc(bm1)}" title="Sleep naar je bladwijzerbalk">Nike → Lopen (Acc 1)</a>
            <a class="nike-bm-drag" id="nk-bm-2" href="${esc(bm2)}" title="Sleep naar je bladwijzerbalk">Nike → Lopen (Acc 2)</a>
          </div>
        </div>

        <div class="nike-acc-grid">
          ${['1', '2'].map(acc => `
            <div class="nike-acc-card">
              <div class="nike-acc-head">
                <strong>Account ${acc}</strong>
                <div class="nike-acc-badges" id="nk-status-${acc}">${statusBadgeHtml(STATUS['acc' + acc])}</div>
              </div>
              <div class="field" style="margin:8px 0;">
                <label for="nk-tok-${acc}">Sessie-token (fallback)</label>
                <input class="input" type="password" id="nk-tok-${acc}" autocomplete="off" spellcheck="false" placeholder="Plak Bearer-token of bookmarklet-JSON…" />
              </div>
              <div class="nike-acc-actions">
                <button class="btn btn-ghost btn-sm" type="button" data-nk-action="validate" data-acc="${acc}">Test &amp; Bewaar</button>
                <button class="btn btn-sm" type="button" data-nk-action="sync" data-acc="${acc}">Sync</button>
                <button class="btn btn-ghost btn-sm" type="button" data-nk-action="clear" data-acc="${acc}">Wis</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="nike-sync-bar">
          <label class="nike-check"><input type="checkbox" id="nk-clear-after" checked /> Wis sessie-token meteen na synchronisatie (aanbevolen)</label>
          <div class="nike-sync-btns">
            <button class="btn btn-ghost btn-sm" type="button" id="nk-clear-all">Wis alle sessies</button>
            <button class="btn btn-sm" type="button" id="nk-sync-all">Sync beide accounts</button>
          </div>
        </div>

        <div class="form-msg" id="nk-msg" role="status" aria-live="polite"></div>

        <details class="nike-help">
          <summary>Geen token gevonden door bookmarklet?</summary>
          <ol>
            <li>Open op <code>nike.com</code> DevTools (<code>Option + ⌘ + I</code>) → tabblad <strong>Netwerk</strong>.</li>
            <li>Filter op <code>api.nike.com</code> en herlaad de pagina.</li>
            <li>Kopieer de waarde achter <code>Authorization: Bearer </code> en plak die hierboven in het gemaskeerde veld.</li>
          </ol>
        </details>

        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" id="nk-close">Sluiten</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    ['nk-bm-1', 'nk-bm-2'].forEach(id => {
      const a = $(id);
      if (a) a.addEventListener('click', e => {
        e.preventDefault();
        if (HELPERS && HELPERS.toast) HELPERS.toast('Sleep deze knop naar je bladwijzerbalk en klik erop op nike.com.');
      });
    });

    wrap.querySelectorAll('button[data-nk-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.nkAction;
        const acc = btn.dataset.acc;
        if (act === 'validate') testAndSave(acc);
        else if (act === 'sync') syncAccount(acc);
        else if (act === 'clear') clearSession(acc);
      });
    });
    $('nk-sync-all').addEventListener('click', syncBoth);
    $('nk-clear-all').addEventListener('click', () => clearSession('all'));
    $('nk-close').addEventListener('click', closeModal);
    wrap.addEventListener('click', e => { if (e.target === wrap) closeModal(); });
  }

  function wirePostMessage() {
    window.addEventListener('message', async (ev) => {
      if (!/^https:\/\/([a-z0-9-]+\.)?nike\.com$/i.test(ev.origin)) return;
      const d = ev.data;
      if (!d || d.type !== 'pj_nike_token' || !d.token) return;
      const acc = String(d.account) === '2' ? '2' : '1';
      openModal();
      setBusy(true);
      setMsg(`Sessie-token ontvangen van nike.com voor Account ${acc} — veilig opslaan & synchroniseren…`, '');
      try {
        const res = await Api.post({
          action: 'saveNikeToken',
          account: acc,
          token: String(d.token),
          refreshToken: String(d.refreshToken || ''),
          clientId: String(d.clientId || ''),
          autoSync: true,
          clearAfterSync: clearAfterChecked()
        });
        if (res.tokenStatus) updateStatus(res.tokenStatus);
        const hasErr = (res.errors && res.errors.length > 0) || !res.success;
        setMsg(res.message || 'Nike sync voltooid.', hasErr ? 'err' : 'ok');
        if (HELPERS && HELPERS.toast) HELPERS.toast(res.message || 'Nike sync voltooid.');
        if (res.added > 0 && HELPERS && HELPERS.reload) await HELPERS.reload();
      } catch (e) {
        setMsg('Fout bij verwerken ontvangen token: ' + e.message, 'err');
      } finally {
        setBusy(false);
      }
    });

    if (window.opener && /^#nike-sync-acc-[12]$/.test(window.location.hash)) {
      openModal();
      setMsg('Wachten op veilig sessie-token van nike.com…', '');
      try {
        window.opener.postMessage({ type: 'pj_nike_ready' }, '*');
      } catch (e) {}
    }
  }

  function init(helpers) {
    HELPERS = helpers || null;
    injectModal();
    if (HELPERS && HELPERS.openBtn) {
      HELPERS.openBtn.addEventListener('click', openModal);
    }
    wirePostMessage();
  }

  window.NikeSync = { init, updateStatus };
})();
