// Dados, formatos e utilidades usados por todas as seções.
export const $ = id => document.getElementById(id);
export const nf = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const reais = v => 'R$\u00a0' + nf(v), pct = casas => v => nf(v, casas) + '%';

export const INDICADORES = {
  rendimento:     { nome: 'Renda por pessoa', curto: 'Renda', nota: 'por mês, 2022', fmt: reais, log: true },
  pib_per_capita: { nome: 'PIB por habitante', curto: 'PIB por hab.', nota: 'por ano, 2022', fmt: reais, log: true },
  alfabetizacao:  { nome: 'Alfabetização', curto: 'Alfabetização', nota: '15 anos ou mais, 2022', fmt: pct(1) },
  esgoto:         { nome: 'Esgoto por rede ou fossa séptica', curto: 'Esgoto', nota: 'dos domicílios, 2022', fmt: pct(1) },
  crescimento:    { nome: 'Crescimento da população', curto: 'Crescimento', nota: 'ao ano, 2010 a 2022', fmt: pct(2) },
  populacao:      { nome: 'População', curto: 'População', nota: 'habitantes, 2022', fmt: v => nf(v), log: true },
};
export const REGIOES = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'];
export const COR = { ambar: '#ffb04d', ambarPapel: '#b34700', serie: '#0f7285', serieClara: '#a5ced4', filme: '#0b2430' };

export const D = {}, R = {}, ordenados = {};
export const estado = { sel: 0, par: 0, ind: 'rendimento' };

export async function carregar() {
  const [d, r, malha] = await Promise.all(['municipios', 'resumo', 'malha'].map(async nome => {
    const resposta = await fetch(`dados/${nome}.json`);
    if (!resposta.ok) throw new Error(`dados/${nome}.json: ${resposta.status}`);
    return resposta.json();
  }));
  Object.assign(D, d); Object.assign(R, r);
  D.busca = D.municipio.map(semAcento);
  for (const k in INDICADORES) ordenados[k] = D[k].filter(v => v != null).sort((a, b) => a - b);
  return malha;
}

export const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const nome = i => `${D.municipio[i]}, ${D.uf[i]}`;
export const valor = (k, i) => D[k][i] == null ? 'Sem dado' : INDICADORES[k].fmt(D[k][i]);
export const quantil = (lista, q) => lista[Math.min(lista.length - 1, Math.floor(q * lista.length))];

export function elemento(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]);
  e.append(...filhos); return e;
}

export function ajustarCanvas(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, p = devicePixelRatio || 1;
  canvas.width = Math.round(w * p); canvas.height = Math.round(h * p);
  const c = canvas.getContext('2d'); c.scale(p, p);
  return [c, w, h, p];
}

/* Dica: aparece com mouse, toque e foco do teclado */
export function dica(ev, forte, ...linhas) {
  const t = $('dica');
  t.replaceChildren(elemento('strong', { textContent: forte }), ...linhas.map(l => elemento('div', { textContent: l })));
  t.hidden = false;
  const b = ev.type === 'focus' ? ev.target.getBoundingClientRect() : null;
  const x = b ? b.left + b.width / 2 : ev.clientX, y = b ? b.top : ev.clientY, r = t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px';
  t.style.top = (y + r.height + 24 > innerHeight ? y - r.height - 12 : y + 16) + 'px';
}
export const semDica = () => { $('dica').hidden = true; };

export function svg(alvo, h) {
  const w = Math.max(280, alvo.clientWidth), ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('class', 'g');
  const add = (tag, at, txt, pai = s) => {
    const e = document.createElementNS(ns, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (txt != null) e.textContent = txt;
    pai.append(e); return e;
  };
  alvo.replaceChildren(s); return [add, w, s];
}

let serial = 0;
/* Campo de busca com sugestões, navegável pelo teclado */
export function combo(alvo, rotulo, aoEscolher, mostrarAtual) {
  const id = 'c' + serial++;
  const e = elemento('input', { id, type: 'text', autocomplete: 'off', placeholder: 'Digite o nome da cidade', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id + 'l', 'aria-autocomplete': 'list' });
  const l = elemento('ul', { id: id + 'l', role: 'listbox', hidden: true }), rot = elemento('label', { textContent: rotulo }); rot.htmlFor = id;
  alvo.replaceChildren(rot, e, l);
  let itens = [], foco = 0, atual = '';
  const fechar = () => { l.hidden = true; e.setAttribute('aria-expanded', 'false'); e.removeAttribute('aria-activedescendant'); };
  const usar = i => { fechar(); e.value = ''; aoEscolher(i); if (mostrarAtual) e.value = atual; e.blur(); };
  const pintar = () => {
    l.replaceChildren(...itens.map((i, j) => {
      const li = elemento('li', { id: id + 'o' + j, role: 'option', 'aria-selected': String(j === foco), textContent: nome(i) });
      li.onpointerdown = ev => { ev.preventDefault(); usar(i); }; return li;
    }));
    if (!itens.length) l.append(elemento('li', { className: 'vazio', textContent: 'Nenhuma cidade com esse nome' }));
    l.hidden = false; e.setAttribute('aria-expanded', 'true');
    itens.length ? e.setAttribute('aria-activedescendant', id + 'o' + foco) : e.removeAttribute('aria-activedescendant');
  };
  e.oninput = () => {
    const [q, uf] = semAcento(e.value).split(',').map(s => s.trim()); foco = 0;
    if (q.length < 2) return fechar();
    itens = D.busca.map((b, i) => [b.indexOf(q), i])
      .filter(([p, i]) => p >= 0 && (!uf || D.uf[i].toLowerCase().startsWith(uf)))
      .sort((a, b) => (a[0] > 0) - (b[0] > 0) || D.populacao[b[1]] - D.populacao[a[1]]).slice(0, 6).map(x => x[1]);
    pintar();
  };
  e.onkeydown = ev => {
    if (ev.key === 'Escape') return fechar();
    if (l.hidden || !itens.length) return;
    if (ev.key === 'Enter') { ev.preventDefault(); return usar(itens[foco]); }
    const p = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (p) { ev.preventDefault(); foco = (foco + p + itens.length) % itens.length; pintar(); }
  };
  e.onfocus = () => { if (mostrarAtual) e.select(); };
  e.onblur = () => { fechar(); if (mostrarAtual) e.value = atual; };
  return i => { atual = nome(i); if (mostrarAtual) e.value = atual; };
}
