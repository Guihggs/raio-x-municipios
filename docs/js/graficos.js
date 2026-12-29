import { $, D, R, INDICADORES, COR, estado, ordenados, nf, nome, valor, svg, dica, semDica, elemento, ajustarCanvas } from './base.js';
import { quantil, redondos } from './calculo.js';

/* ---------- faixas do topo: um risco por município ---------- */
const prontas = new Map();
export function faixa(canvas, k) {
  const I = INDICADORES[k], o = ordenados[k], v = D[k][estado.sel], [c, w, h] = ajustarCanvas(canvas);
  const f = I.log ? Math.log : x => x, a = f(quantil(o, .002)), z = f(quantil(o, .998)); // corta 0,2% de cada ponta
  const X = x => 1 + (w - 2) * Math.max(0, Math.min(1, (f(x) - a) / (z - a)));
  // Os 5,5 mil riscos só mudam com o tamanho: ficam prontos e a troca de cidade só move o marcador
  let fundo = prontas.get(k);
  if (fundo?.width !== canvas.width || fundo.height !== canvas.height) {
    fundo = document.createElement('canvas'); fundo.width = canvas.width; fundo.height = canvas.height;
    const b = fundo.getContext('2d'); b.setTransform(c.getTransform());
    b.fillStyle = '#06171f'; b.fillRect(0, 0, w, h); b.fillStyle = 'rgba(214,240,240,.12)';
    for (const x of o) b.fillRect(X(x) - .4, 0, .8, h);
    prontas.set(k, fundo);
  }
  c.drawImage(fundo, 0, 0, w, h);
  if (v != null) { c.fillStyle = '#06171f'; c.fillRect(X(v) - 3.5, 0, 7, h); c.fillStyle = COR.ambar; c.fillRect(X(v) - 1.5, 0, 3, h); }
  return [I.fmt(quantil(o, .002)), I.fmt(quantil(o, .998))];
}

/* ---------- PIB: linha do tempo ligada ao mapa ---------- */
export function linhaPib(ano, aoMudar) {
  const s = R.concentracao, p = s[0], u = s.at(-1), H = 170, [add, w, el] = svg($('g-pib'), H);
  const max = Math.max(...s.map(d => d.municipios_metade_pib)) * 1.15;
  // As margens de 8px alinham a linha com o botão da régua logo abaixo
  const X = a => 8 + (w - 16) * (a - p.ano) / (u.ano - p.ano), Y = v => H - 24 - (H - 48) * v / max;
  add('line', { class: 'grade', x1: 0, x2: w, y1: Y(0), y2: Y(0) });
  add('path', { d: 'M' + s.map(d => `${X(d.ano)},${Y(d.municipios_metade_pib)}`).join('L'), fill: 'none', stroke: '#8fc9ce', 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
  const d = s.find(x => x.ano === ano);
  add('line', { x1: X(ano), x2: X(ano), y1: Y(d.municipios_metade_pib), y2: Y(0), stroke: COR.ambar, 'stroke-width': 1.5 });
  add('circle', { cx: X(ano), cy: Y(d.municipios_metade_pib), r: 6, fill: COR.ambar, stroke: COR.filme, 'stroke-width': 2 });
  for (const e of [p, u]) if (Math.abs(e.ano - ano) > 1) add('text', { class: 'forte', x: X(e.ano), y: Y(e.municipios_metade_pib) - 12, 'text-anchor': e === p ? 'start' : 'end' }, nf(e.municipios_metade_pib));
  [p.ano, u.ano].forEach(a => add('text', { x: X(a), y: H - 6, 'text-anchor': a === p.ano ? 'start' : 'end' }, a));
  if (ano - p.ano > 2 && u.ano - ano > 2) add('text', { class: 'forte', x: X(ano), y: H - 6, 'text-anchor': 'middle' }, ano);
  el.style.cursor = 'pointer';
  el.onclick = ev => { const b = el.getBoundingClientRect(); aoMudar(Math.round(p.ano + (u.ano - p.ano) * Math.max(0, Math.min(1, ((ev.clientX - b.left) * w / b.width - 8) / (w - 16))))); };
}

/* ---------- linhas por estado ---------- */
function linhasUf(alvo, ufs, { eixo, desenhar, rotulo, aoPassar }) {
  const A = 24, H = ufs.length * A + 30, [add, w] = svg(alvo, H); eixo(add, w, H);
  ufs.forEach((u, j) => {
    const y = 26 + j * A + A / 2, g = add('g', { class: 'linha-uf', tabindex: 0, role: 'img', 'aria-label': `${u.estado}: ${rotulo(u).join(', ')}` });
    add('rect', { class: 'alvo', x: 0, y: y - A / 2, width: w, height: A }, null, g);
    add('text', { x: 4, y: y + 4.5, class: u.uf === D.uf[estado.sel] ? 'marcado' : '' }, u.uf, g);
    desenhar((t, a, x) => add(t, a, x, g), u, y, w);
    const entrar = ev => { dica(ev, u.estado, ...rotulo(u)); if (ev.type !== 'pointermove') aoPassar?.(u.uf); }, sair = () => { semDica(); aoPassar?.(null); };
    g.addEventListener('pointerenter', entrar); g.addEventListener('pointermove', entrar); g.addEventListener('focus', entrar);
    g.addEventListener('pointerleave', sair); g.addEventListener('blur', sair);
  });
}

export function barrasPopulacao(aoPassar) {
  const ufs = R.ufs.filter(u => u.municipios > 1).sort((x, y) => y.pct_encolheu - x.pct_encolheu || x.uf.localeCompare(y.uf)), x0 = 38;
  linhasUf($('g-pop'), ufs, {
    eixo: (add, w, H) => add('line', { class: 'grade', x1: x0 - .5, x2: x0 - .5, y1: 26, y2: H - 4 }),
    rotulo: u => [`${nf(u.pct_encolheu)}% dos ${nf(u.municipios)} municípios encolheram`], aoPassar,
    desenhar: (add, u, y, w) => {
      const l = (w - x0 - 46) * u.pct_encolheu / 100, k = Math.min(4, l);
      if (l > .5) add('path', { d: `M${x0},${y - 7}h${l - k}q${k},0 ${k},${k}v${14 - 2 * k}q0,${k} ${-k},${k}h${k - l}z`, fill: '#c9503f' });
      add('text', { x: x0 + l + 8, y: y + 4.5, class: 'forte' }, nf(u.pct_encolheu) + '%');
    },
  });
}

export function faixasUf(ind) {
  const I = INDICADORES[ind], q = 'q_' + ind, f = I.log ? Math.log : x => x, v = D[ind][estado.sel];
  const ufs = R.ufs.filter(u => u[q]).sort((x, y) => y[q][1] - x[q][1]);
  const a = Math.min(...ufs.map(u => u[q][0]), v ?? Infinity), z = Math.max(...ufs.map(u => u[q][2]), v ?? -Infinity);
  const X = (x, w) => 48 + (w - 60) * (f(x) - f(a)) / (f(z) - f(a));
  linhasUf($('g-uf'), ufs, {
    rotulo: u => [`Município do meio: ${I.fmt(u[q][1])}`, `De ${I.fmt(u[q][0])} a ${I.fmt(u[q][2])}`],
    eixo: (add, w) => {
      add('text', { x: 48, y: 12 }, I.fmt(a)); add('text', { x: w, y: 12, 'text-anchor': 'end' }, I.fmt(z));
      if (I.log) add('text', { x: (w + 48) / 2, y: 12, 'text-anchor': 'middle' }, 'escala logarítmica');
    },
    desenhar: (add, u, y, w) => {
      add('line', { x1: X(u[q][0], w), x2: X(u[q][2], w), y1: y, y2: y, stroke: COR.serieClara, 'stroke-width': 6, 'stroke-linecap': 'round' });
      add('circle', { cx: X(u[q][1], w), cy: y, r: 5.5, fill: COR.serie, stroke: '#fff', 'stroke-width': 2 });
      if (u.uf === D.uf[estado.sel] && v != null) {
        const x = X(v, w); add('circle', { cx: x, cy: y, r: 6.5, fill: COR.ambarPapel, stroke: '#fff', 'stroke-width': 2 });
      }
    },
  });
}

/* ---------- renda e alfabetização ---------- */
export function dispersao(regiao, escolher) {
  const alvo = $('g-renda'), w0 = alvo.clientWidth, H = w0 < 600 ? 440 : 620, [add, w] = svg(alvo, H), m = 58;
  const xs = ordenados.alfabetizacao, ys = ordenados.rendimento, x0 = Math.floor(xs[0] / 5) * 5, y0 = Math.log(ys[0] * .88), y1 = Math.log(ys.at(-1) * 1.1);
  const X = v => m + (w - m - 12) * (v - x0) / (100 - x0), Y = v => H - 50 - (H - 78) * (Math.log(v) - y0) / (y1 - y0);
  add('text', { x: 0, y: 12 }, 'Renda mensal por pessoa, em reais (escala logarítmica)');
  [250, 500, 1000, 2000, 4000].filter(v => Math.log(v) > y0 && Math.log(v) < y1).forEach(v => { add('line', { class: 'grade', x1: m, x2: w, y1: Y(v), y2: Y(v) }); add('text', { x: m - 10, y: Y(v) + 4, 'text-anchor': 'end' }, nf(v)); });
  redondos(x0, 100, w < 480 ? 4 : 7).forEach(v => add('text', { x: X(v), y: H - 28, 'text-anchor': 'middle' }, v + '%'));
  add('text', { x: w, y: H - 5, 'text-anchor': 'end' }, 'Pessoas de 15 anos ou mais que sabem ler e escrever');
  const cv = elemento('canvas'); alvo.append(cv); const [c] = ajustarCanvas(cv);
  const pts = D.alfabetizacao.map((a, i) => a == null || D.rendimento[i] == null ? null : [X(a), Y(D.rendimento[i])]);
  const ponto = (p, r) => { c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); }, g = w < 600 ? 1.7 : 2.6;
  c.fillStyle = 'rgba(130,156,163,.32)'; pts.forEach((p, i) => p && D.regiao[i] !== regiao && ponto(p, g));
  c.fillStyle = 'rgba(15,114,133,.68)'; pts.forEach((p, i) => p && D.regiao[i] === regiao && ponto(p, g + .5));

  const ocupados = [];
  const rotular = (i, cor, forte) => {
    const p = pts[i]; if (!p) return;
    c.font = `${forte ? 700 : 600} ${forte ? 15 : 13}px Archivo`;
    const t = D.municipio[i], l = c.measureText(t).width, esq = p[0] + l + 18 > w, cx = p[0] + (esq ? -13 - l : 13), caixa = [cx, p[1] - 18, cx + l, p[1] + 4];
    if (!forte && ocupados.some(o => caixa[0] < o[2] && caixa[2] > o[0] && caixa[1] < o[3] && caixa[3] > o[1])) return;
    ocupados.push(caixa);
    c.fillStyle = '#fff'; ponto(p, forte ? 9 : 6.5); c.fillStyle = cor; ponto(p, forte ? 7 : 4.5);
    c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.strokeText(t, cx, p[1] - 3); c.fillText(t, cx, p[1] - 3);
  };
  rotular(estado.sel, COR.ambarPapel, true);
  const extremo = (k, fn) => D[k].reduce((b, v, i) => v != null && (b < 0 || fn(v, D[k][b])) ? i : b, -1);
  [extremo('rendimento', (a, b) => a > b), extremo('rendimento', (a, b) => a < b), extremo('alfabetizacao', (a, b) => a < b)]
    .filter(i => i !== estado.sel).forEach(i => rotular(i, '#0c2832'));

  const perto = ev => {
    const b = cv.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top; let d = 400, k = -1;
    pts.forEach((p, i) => { if (!p) return; const q = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (q < d) { d = q; k = i; } }); return k;
  };
  cv.onpointermove = ev => { const i = perto(ev); i < 0 ? semDica() : dica(ev, nome(i), `Renda: ${valor('rendimento', i)}`, `Alfabetização: ${valor('alfabetizacao', i)}`); };
  cv.onpointerleave = semDica; cv.onclick = ev => { const i = perto(ev); if (i >= 0) escolher(i); };
}

/* ---------- comparação ---------- */
export function comparar() {
  const { sel: a, par: b } = estado, alvo = $('g-comparar');
  if (!alvo.children.length) for (const k in INDICADORES) {
    const I = INDICADORES[k];
    alvo.append(elemento('div', { className: 'par' },
      elemento('span', {}, I.nome, elemento('small', { textContent: I.nota })), elemento('b', { className: 'a' }),
      elemento('div', { className: 'trilho', role: 'img' }, elemento('u'), elemento('i', { className: 'b' }), elemento('i', { className: 'a' })), elemento('b', { className: 'b' })));
  }
  let vence = 0, total = 0;
  Object.keys(INDICADORES).forEach((k, j) => {
    const l = alvo.children[j], x = D['pct_' + k][a], y = D['pct_' + k][b], t = l.querySelector('.trilho');
    l.querySelector('b.a').textContent = valor(k, a); l.querySelector('b.b').textContent = valor(k, b);
    const ia = t.querySelector('i.a'), ib = t.querySelector('i.b'), u = t.querySelector('u');
    ia.hidden = x == null; ib.hidden = y == null; u.hidden = x == null || y == null;
    ia.style.setProperty('--p', x); ib.style.setProperty('--p', y);
    u.style.setProperty('--p', Math.min(x, y)); u.style.setProperty('--l', Math.abs(x - y) / 100);
    const lugar = (i, p) => p == null ? `${nome(i)}: sem dado` : `${nome(i)}: maior que em ${nf(p)}% dos municípios`;
    t.setAttribute('aria-label', `${lugar(a, x)}. ${lugar(b, y)}.`);
    t.onpointermove = ev => dica(ev, INDICADORES[k].nome, lugar(a, x), lugar(b, y)); t.onpointerleave = semDica;
    if (x != null && y != null) { total++; if (D[k][a] > D[k][b]) vence++; }
  });
  $('resumo-comparar').textContent = a === b ? 'Escolha duas cidades diferentes para comparar.'
    : total && D.rendimento[a] != null && D.rendimento[b] != null
      ? `${nome(a)} tem número maior em ${vence} de ${total} indicadores. A renda por pessoa é de ${valor('rendimento', a)} contra ${valor('rendimento', b)} em ${nome(b)}.` : '';
}

export function segmentos(alvo, itens, atual, aoMudar) {
  alvo.replaceChildren(...itens.map(([k, t]) => { const b = elemento('button', { type: 'button', textContent: t, 'aria-pressed': String(k === atual) }); b.dataset.k = k; b.onclick = () => aoMudar(k); return b; }));
}
export const marcarSegmento = (alvo, k) => alvo.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
