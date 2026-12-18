/* Private Journal · consistente notaties (nl-BE) */
(function () {
  const nf = (d) => new Intl.NumberFormat('nl-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

  const Fmt = {
    MONTHS,
    /** Parse "4,01" / "4.01" / 4.01 → 4.01 */
    num(v) {
      if (typeof v === 'number') return isFinite(v) ? v : 0;
      const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
      return isFinite(n) ? n : 0;
    },
    int(v) { return nf(0).format(Math.round(Fmt.num(v))); },
    dec(v, d = 1) { return nf(d).format(Fmt.num(v)); },
    km(v, d = 2) { return nf(d).format(Fmt.num(v)) + ' km'; },
    /** minuten → m:ss of h:mm:ss */
    dur(min) {
      const total = Math.round(Fmt.num(min) * 60);
      const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
      const ss = String(s).padStart(2, '0');
      return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
    },
    /** minuten → "12,3 uur" voor totalen */
    hours(min) { return nf(1).format(Fmt.num(min) / 60) + ' uur'; },
    /** minuten per km → "6:59 /km" */
    pace(minPerKm) {
      if (!isFinite(minPerKm) || minPerKm <= 0) return '—';
      const t = Math.round(minPerKm * 60);
      return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} /km`;
    },
    /** seconden per 500 m → "2:19 /500m" */
    split(secPer500) {
      if (!isFinite(secPer500) || secPer500 <= 0) return '—';
      const t = Math.round(secPer500);
      return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} /500m`;
    },
    kmh(v) { return isFinite(v) && v > 0 ? nf(1).format(v) + ' km/u' : '—'; },
    date(iso) {
      const [y, m, d] = String(iso || '').split('-').map(Number);
      if (!y || !m || !d) return iso || '—';
      return `${d} ${MONTHS[m - 1]} ${y}`;
    },
    esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
  };
  window.Fmt = Fmt;
})();
