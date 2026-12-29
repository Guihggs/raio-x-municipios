import { $, D, INDICADORES, estado, elemento, nf, nome, valor } from './base.js';
import { csv, ordenar } from './calculo.js';

const PASSO = 25;
let limite = PASSO, ordem = { col: 'populacao', desc: true }, escolher;

const filtrados = () => {
  const uf = $('filtro-uf').value;
  return ordenar(D.municipio.map((_, i) => i).filter(i => !uf || D.uf[i] === uf), D[ordem.col], ordem.desc);
};

function baixar() {
  const colunas = ['cod_municipio', 'municipio', 'uf', 'regiao', 'setor', ...Object.keys(INDICADORES)];
  const texto = csv(colunas, filtrados().map(i => colunas.map(k => D[k][i])));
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
  const focada = $('corpo').contains(document.activeElement) ? document.activeElement.dataset.i : null;
  $('corpo').replaceChildren(...l.slice(0, limite).map(i => {
    const botao = elemento('button', { type: 'button', textContent: nome(i), translate: false }); botao.dataset.i = i;
    if (i === estado.sel) botao.setAttribute('aria-current', 'true');
    const tr = elemento('tr', { className: i === estado.sel ? 'atual' : '' }, elemento('td', {}, botao), ...Object.keys(INDICADORES).map(k => elemento('td', { textContent: valor(k, i) })));
    tr.onclick = () => escolher(i); return tr;
  }));
  if (focada != null) $('corpo').querySelector(`[data-i="${focada}"]`)?.focus({ preventScroll: true });
}
