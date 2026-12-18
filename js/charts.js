/* Private Journal · Chart.js in de dirkdepre.net brandguide */
(function () {
  const C = {
    dirk: '#245B63', warm: '#D4B062', ink: '#191816', muted: '#5A554E', soft: '#7E776E',
    border: '#E4DFD6', tint: '#FAF8F5',
    series: ['#245B63', '#D4B062', '#7E776E', '#2B4C6F', '#2E5A4C', '#CFC8BC', '#9E7B2F', '#4F8A91']
  };
  const charts = {};

  function applyDefaults() {
    if (!window.Chart) return;
    const d = Chart.defaults;
    d.font.family = '"Plus Jakarta Sans", -apple-system, sans-serif';
    d.font.size = 12;
    d.color = C.muted;
    d.borderColor = C.border;
    d.maintainAspectRatio = false;
    d.plugins.legend.labels.boxWidth = 10;
    d.plugins.legend.labels.boxHeight = 10;
    d.plugins.legend.labels.usePointStyle = true;
    d.plugins.tooltip.backgroundColor = C.ink;
    d.plugins.tooltip.titleFont = { family: '"JetBrains Mono", monospace', size: 11 };
    d.plugins.tooltip.padding = 10;
    d.plugins.tooltip.cornerRadius = 6;
    d.elements.bar.borderRadius = 4;
    d.elements.line.tension = 0.25;
    d.elements.line.cubicInterpolationMode = 'monotone'; // geen overshoot (bv. boven #1)
    d.elements.point.radius = 2.5;
  }

  function draw(id, config) {
    const el = document.getElementById(id);
    if (!el || !window.Chart) return null;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(el, config);
    return charts[id];
  }

  /** Lineaire trendlijn over [{x,y}] */
  function trend(points) {
    const n = points.length;
    if (n < 2) return [];
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    points.forEach(p => { sx += p.x; sy += p.y; sxy += p.x * p.y; sxx += p.x * p.x; });
    const den = n * sxx - sx * sx;
    if (!den) return [];
    const a = (n * sxy - sx * sy) / den, b = (sy - a * sx) / n;
    const xs = points.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
    return [{ x: x0, y: a * x0 + b }, { x: x1, y: a * x1 + b }];
  }

  applyDefaults();
  window.Charts = { C, draw, trend, applyDefaults };
})();
