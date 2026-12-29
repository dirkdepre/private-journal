/* Private Journal · Tijdloze.rocks open-data enrichment & strict (live) matching */
(function () {
  const DATA_URL = 'data/tijdloze.json?v=20261228a';
  let loadPromise = null;
  let cachedDataset = null;

  const FALLBACK_COUNTRIES = {
    be: 'België',
    nl: 'Nederland',
    us: 'Verenigde Staten',
    gb: 'Verenigd Koninkrijk',
    uk: 'Verenigd Koninkrijk',
    ie: 'Ierland',
    au: 'Australië',
    ca: 'Canada',
    fr: 'Frankrijk',
    de: 'Duitsland',
    se: 'Zweden',
    no: 'Noorwegen',
    dk: 'Denemarken',
    it: 'Italië',
    es: 'Spanje',
    nz: 'Nieuw-Zeeland',
    is: 'IJsland',
    jm: 'Jamaica',
    za: 'Zuid-Afrika',
    ch: 'Zwitserland',
    at: 'Oostenrijk',
    pt: 'Portugal',
    br: 'Brazilië',
    jp: 'Japan'
  };

  let regionNames = null;
  try {
    if (typeof Intl !== 'undefined' && Intl.DisplayNames) {
      regionNames = new Intl.DisplayNames(['nl'], { type: 'region' });
    }
  } catch (e) {}

  function isLiveVersion(title) {
    return /(\([^)]*\blive\b[^)]*\)|\[[^\]]*\blive\b[^\]]*\]|\s-\s*[^-]*\blive\b|\blive\s+(?:at|in|from|op|uit|on|version)\b|\bunplugged\b)/i.test(String(title || ''));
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

  function fuzzyCore(s) {
    // Let op: (live ...), [live ...], - live en unplugged worden bewust NOOIT gestript!
    return norm(String(s || '')
      .replace(/^the\s+/i, '')
      .replace(/\s*[\(\[][^)\]]*(remaster|edit|version|mono|stereo|deluxe|bonus|anniversary|feat\.?|ft\.?)[^)\]]*[\)\]]/ig, '')
      .replace(/\s*-\s*\d{4}\s*remaster.*$/i, '')
      .replace(/\s*-\s*(remastered|radio edit|single version).*$/i, '')
    );
  }

  function countryInfo(code) {
    const raw = String(code || '').trim().toLowerCase();
    if (!raw || raw.length !== 2) return null;
    const iso = (raw === 'uk' ? 'gb' : raw).toUpperCase();
    let flag = '';
    if (/^[A-Z]{2}$/.test(iso)) {
      flag = String.fromCodePoint(
        0x1F1E6 + (iso.charCodeAt(0) - 65),
        0x1F1E6 + (iso.charCodeAt(1) - 65)
      );
    }
    let name = '';
    if (regionNames) {
      try { name = regionNames.of(iso) || ''; } catch (e) {}
    }
    if (!name) name = FALLBACK_COUNTRIES[raw] || FALLBACK_COUNTRIES[iso.toLowerCase()] || iso;
    return { code: raw, iso, flag, name };
  }

  function load() {
    if (cachedDataset) return Promise.resolve(cachedDataset);
    if (loadPromise) return loadPromise;
    loadPromise = fetch(DATA_URL)
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(json => {
        cachedDataset = json;
        return json;
      })
      .catch(() => null);
    return loadPromise;
  }

  function buildIndices(ds) {
    const artistsById = ds.artists || {};
    const artistByNorm = new Map();
    Object.entries(artistsById).forEach(([id, a]) => {
      const names = [a.n].concat(Array.isArray(a.al) ? a.al : []);
      names.forEach(n => {
        const k = norm(n);
        if (k && !artistByNorm.has(k)) artistByNorm.set(k, { id, ...a });
      });
    });

    const exact = new Map();
    const core = new Map();
    const songs = Array.isArray(ds.songs) ? ds.songs : [];

    songs.forEach(ts => {
      const a1 = artistsById[String(ts.a)];
      if (!a1 || !a1.n) return;
      const aNames = [a1.n].concat(Array.isArray(a1.al) ? a1.al : []);
      const a2 = ts.a2 ? artistsById[String(ts.a2)] : null;
      if (a2 && a2.n) {
        aNames.push(`${a1.n} & ${a2.n}`);
        aNames.push(`${a1.n} and ${a2.n}`);
        aNames.push(`${a1.n} feat. ${a2.n}`);
        aNames.push(`${a1.n} ft. ${a2.n}`);
      }
      const tNames = [ts.t].concat(Array.isArray(ts.al) ? ts.al : []);
      const liveTag = isLiveVersion(ts.t) ? '||LIVE' : '||STUDIO';

      for (let i = 0; i < aNames.length; i++) {
        const na = norm(aNames[i]);
        const ca = fuzzyCore(aNames[i]);
        for (let j = 0; j < tNames.length; j++) {
          const nt = norm(tNames[j]);
          const ek = na + '||' + nt + liveTag;
          if (na && nt && !exact.has(ek)) exact.set(ek, ts);
          const ct = fuzzyCore(tNames[j]);
          const ck = ca + '||' + ct + liveTag;
          if (ca && ct && !core.has(ck)) core.set(ck, ts);
        }
      }
    });

    return { artistByNorm, exact, core };
  }

  function enrichMusicData(D) {
    if (!D || !Array.isArray(D.songs)) return D;
    const ds = cachedDataset;
    if (!ds || !Array.isArray(ds.songs)) {
      D.tijdloze = { loaded: false, latestYear: 0, matchedSongs: 0, matchedArtists: 0, source: 'https://tijdloze.rocks/website/opendata' };
      D.artistMeta = {};
      return D;
    }

    const { artistByNorm, exact, core } = buildIndices(ds);
    const artistMeta = {};
    let matchedSongs = 0;

    D.songs.forEach(s => {
      const aKey = norm(s.a);
      if (aKey && !artistMeta[s.a]) {
        const am = artistByNorm.get(aKey) || artistByNorm.get(fuzzyCore(s.a));
        if (am) {
          const ci = am.c ? countryInfo(am.c) : null;
          artistMeta[s.a] = {
            id: am.id,
            country: ci ? ci.code : '',
            flag: ci ? ci.flag : '',
            countryName: ci ? ci.name : '',
            wikiNl: am.wn || '',
            wikiEn: am.we || '',
            url: 'https://tijdloze.rocks/artiest/' + am.id
          };
        }
      }

      const sLive = isLiveVersion(s.s);
      const liveTag = sLive ? '||LIVE' : '||STUDIO';
      const ek = norm(s.a) + '||' + norm(s.s) + liveTag;
      const ck = fuzzyCore(s.a) + '||' + fuzzyCore(s.s) + liveTag;
      let ts = exact.get(ek) || core.get(ck) || null;
      if (ts && isLiveVersion(ts.t) !== sLive) ts = null;

      if (ts) {
        matchedSongs++;
        s.tz = {
          id: ts.id,
          title: ts.t,
          album: ts.alb || '',
          year: ts.y ? String(ts.y) : '',
          sp: ts.sp || '',
          yt: ts.yt || '',
          best: ts.b || 0,
          n100: ts.n100 || 0,
          count: ts.n || 0,
          latestYear: ts.ly || 0,
          latestRank: ts.lr || 0,
          history: Array.isArray(ts.h) ? ts.h : [],
          url: 'https://tijdloze.rocks/nummer/' + ts.id
        };
      }
    });

    D.artistMeta = artistMeta;
    D.tijdloze = {
      loaded: true,
      generated: ds.generated || '',
      latestYear: ds.latestYear || 0,
      matchedSongs,
      matchedArtists: Object.keys(artistMeta).length,
      source: ds.source || 'https://tijdloze.rocks/website/opendata'
    };
    return D;
  }

  function findMissingMetadata(songs, scope) {
    let pool = (Array.isArray(songs) ? songs : []).filter(s => s && s.row > 0 && s.tz);
    if (scope === 'top100') {
      pool = pool.filter(s => s.p > 0).sort((a, b) => a.r - b.r);
    } else if (scope === 'charted') {
      pool = pool.filter(s => Object.keys(s.x || {}).length > 0).sort((a, b) => (b.p || 0) - (a.p || 0));
    }

    const out = [];
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (isLiveVersion(s.s) !== isLiveVersion(s.tz.title)) continue;
      const fillAlbum = !s.al && !!s.tz.album;
      const fillYear = !s.y && !!s.tz.year;
      if (!fillAlbum && !fillYear) continue;
      out.push({
        row: s.row,
        artist: s.a,
        song: s.s,
        album: s.al || s.tz.album || '',
        year: s.y || s.tz.year || '',
        fillAlbum,
        fillYear,
        checked: true,
        done: false,
        warn: false,
        confidence: 'Tijdloze.rocks · 100%',
        source: 'Tijdloze'
      });
    }
    return out;
  }

  window.Tijdloze = {
    load,
    enrichMusicData,
    findMissingMetadata,
    isLiveVersion,
    norm,
    fuzzyCore,
    countryInfo
  };
})();
