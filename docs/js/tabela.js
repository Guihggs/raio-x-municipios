import { $, D, INDICADORES, estado, elemento, nf, nome, valor } from './base.js';

const PASSO = 25;
let limite = PASSO, ordem = { col: 'populacao', desc: true }, escolher;

const filtrados = () => {
  const uf = $('filtro-uf').value, { col, desc } = ordem;
  return D.municipio.map((_, i) => i).filter(i => !uf || D.uf[i] === uf).sort((a, b) => {
    const x = D[col][a], y = D[col][b];
    if (x == null || y == null) return (x == null) - (y == null); // sem dado sempre no fim
    return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (desc ? -1 : 1);
  });
};

function baixar() {
  const colunas = ['cod_municipio', 'municipio', 'uf', 'regiao', 'setor', ...Object.keys(INDICADORES)];
  const celula = v => v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : `"${v.replaceAll('"', '""')}"`;
  const texto = '\ufeff' + [colunas.join(';'), ...filtrados().map(i => colunas.map(k => celula(D[k][i])).join(';'))].join('\r\n');
  const uf = $('filtro-uf').value, url = URL.createObjectURL(new Blob([texto], { type: 'text/csv' }));
  elemento('a', { href: url, download: `raio-x-municipios${uf && '-' + uf}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function montarTabela(aoEscolher) {
  escolher = aoEscolher;
  [...new Set(D.uf)].sort().forEach(u => $('filtro-uf').add(new Option(u, u)));
  const colunas = { municipio: 'Município', ...Object.fromEntries(Object.entries(INDICADORES).map(([k, i]) => [k, i.curto])) };
  for (const k in colunas) {
    const th = elemento('th', { scope: 'col' }), b = elemento('button', { type: 'button' }); th.dataset.col = k;
    b.innerHTML = '<span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M5 11l5 5 5-5"/></svg>'; b.firstChild.textContent = colunas[k];
    b.onclick = () => { ordem = { col: k, desc: ordem.col === k ? !ordem.desc : k !== 'municipio' }; limite = PASSO; desenharTabela(); };
    th.append(b); $('cab').append(th);
  }
  $('filtro-uf').onchange = () => { limite = PASSO; desenharTabela(); };
  $('mais').onclick = () => { limite += PASSO; desenharTabela(); };
  $('baixar').onclick = baixar;
}

export function desenharTabela() {
  document.querySelectorAll('#cab th').forEach(th => th.setAttribute('aria-sort', th.dataset.col !== ordem.col ? 'none' : ordem.desc ? 'descending' : 'ascending'));
  const l = filtrados(); $('contagem').textContent = `${nf(l.length)} ${l.length === 1 ? 'município' : 'municípios'}`; $('mais').hidden = limite >= l.length;
  $('corpo').replaceChildren(...l.slice(0, limite).map(i => {
    const tr = elemento('tr', { className: i === estado.sel ? 'atual' : '' }, ...[nome(i), ...Object.keys(INDICADORES).map(k => valor(k, i))].map(t => elemento('td', { textContent: t })));
    tr.onclick = () => escolher(i); return tr;
  }));
}
