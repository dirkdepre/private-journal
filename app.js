const API_URL = 'https://script.google.com/macros/s/AKfycbwoUrx7fETMMGDf1n3kUix7FnrvNDGCYS42H7ciK1_PDnAS8L-6dGIL79Rmb38wPZI/exec';

function filterTable(tbodyId, q) {
  q = q.toLowerCase();
  document.querySelectorAll('#' + tbodyId + ' tr').forEach(tr => {
    tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}

async function fetchJson(action) {
  const res = await fetch(`${API_URL}?action=${action}`);
  return res.json();
}
