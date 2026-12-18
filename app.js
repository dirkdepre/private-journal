const API_URL = 'https://script.google.com/macros/s/AKfycbwoUrx7fETMMGDf1n3kUix7FnrvNDGCYS42H7ciK1_PDnAS8L-6dGIL79Rmb38wPZI/exec';

function formatMmSs(minutesVal) {
  const mins = parseFloat(String(minutesVal || 0).replace(',', '.')) || 0;
  const totalSec = Math.round(mins * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatKm(val, isMeters = false) {
  const num = parseFloat(String(val || 0).replace(',', '.')) || 0;
  const km = isMeters ? num / 1000 : num;
  return km.toFixed(2).replace('.', ',') + ' km';
}

function renderYearlyChart(containerId, items, getYear, getKm) {
  const byYear = {};
  items.forEach(item => {
    const y = getYear(item);
    if (!y) return;
    byYear[y] = (byYear[y] || 0) + getKm(item);
  });
  const years = Object.keys(byYear).sort();
  const el = document.getElementById(containerId);
  if (!years.length) { el.innerHTML = '<p style="color:var(--soft);font-size:13px;">Geen jaardata.</p>'; return; }
  const max = Math.max(...years.map(y => byYear[y]), 1);
  el.innerHTML = `<div class="chart-bars">${years.map(y => {
    const val = byYear[y];
    const pct = Math.max(4, Math.round((val / max) * 100));
    return `<div class="chart-col"><div class="chart-val">${val.toFixed(0)}</div><div class="chart-bar" style="height:${pct}%"></div><div class="chart-lbl">${y}</div></div>`;
  }).join('')}</div>`;
}

async function fetchJson(action) {
  const res = await fetch(`${API_URL}?action=${action}`);
  return res.json();
}
