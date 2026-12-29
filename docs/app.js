// Raio-X dos Municípios: sem bibliotecas, só canvas e SVG.
const $ = id => document.getElementById(id);
const nf = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const reais = v => 'R$ ' + nf(v);

const INDICADORES = {
  rendimento:     { nome: 'Renda por pessoa', curto: 'Renda', nota: 'por mês, 2022', fmt: reais, log: true },
  pib_per_capita: { nome: 'PIB por habitante', curto: 'PIB por hab.', nota: 'por ano, 2022', fmt: reais, log: true },
  alfabetizacao:  { nome: 'Alfabetização', curto: 'Alfabetização', nota: '15 anos ou mais, 2022', fmt: v => nf(v, 1) + '%' },
  esgoto:         { nome: 'Esgoto por rede ou fossa séptica', curto: 'Esgoto', nota: 'dos domicílios, 2022', fmt: v => nf(v, 1) + '%' },
  crescimento:    { nome: 'Crescimento da população', curto: 'Crescimento', nota: 'ao ano, 2010 a 2022', fmt: v => nf(v, 2) + '%' },
  populacao:      { nome: 'População', curto: 'População', nota: 'habitantes, 2022', fmt: v => nf(v), log: true },
};
const RAMPA = ['#1d477a', '#2a62a3', '#3d80c8', '#66a3e2', '#93c1ef', '#c0dcf8', '#eff7ff'];
const DIVERGENTE = ['#f0605f', '#a9545f', '#5d6b7f', '#4a8fd6', '#a5d0fb'];
const CORTES_CRESC = [-1, -0.25, 0.25, 1];
const MARCA = '#ff8a4a', MARCA_PAPEL = '#d9500f', AZUL = '#257de0';

let D, R, formas, sel, ind = 'rendimento', zoom = false, limite = 50, ordem = { col: 'populacao', desc: true };

const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const quantil = (ord, q) => ord[Math.min(ord.length - 1, Math.floor(q * ord.length))];
const ordenados = {};
const n = () => D.municipio.length;

function iniciar(malha) {
  for (const k in INDICADORES) ordenados[k] = D[k].filter(v => v != null).sort((a, b) => a - b);
  D.busca = D.municipio.map(semAcento);
  formas = decodificar(malha);
  if (R.ficticio) { $('aviso').textContent = 'Prévia de layout com números fictícios. Não use estes dados.'; $('aviso').hidden = false; }

  montarFaixas(); montarBusca(); montarTabela(); montarMapa(); montarMetodo();
  sel = Math.max(0, D.cod_municipio.indexOf(new URLSearchParams(location.search).get('m') ?? '5300108'));
  graficoPib(); graficoPop(); atualizar();

  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { graficoPib(); graficoPop(); atualizar(); }, 80); }).observe(document.querySelector('main'));
  document.fonts?.ready.then(atualizar);
}

function escolher(i) {
  sel = i;
  const u = new URL(location); u.searchParams.set('m', D.cod_municipio[i]); history.replaceState(null, '', u);
  atualizar();
}

function atualizar() {
  $('cidade').textContent = `${D.municipio[sel]}, ${D.uf[sel]}`;
  $('cidade-detalhe').textContent = D.setor[sel]
    ? `${D.regiao[sel]}. Maior setor da economia: ${D.setor[sel].toLowerCase()} (${R.brasil.ano_setor}).` : D.regiao[sel];
  desenharFaixas(); desenharMapa(); graficoRenda(); graficoUf(); linhasTabela();
}

/* ---------- tooltip ---------- */
function dica(ev, forte, ...linhas) {
  const t = $('dica'); t.replaceChildren();
  const s = document.createElement('strong'); s.textContent = forte; t.append(s);
  linhas.forEach(l => { const d = document.createElement('div'); d.textContent = l; t.append(d); });
  t.hidden = false;
  const b = ev.clientX == null || ev.type === 'focus' ? ev.target.getBoundingClientRect() : null;
  const x = b ? b.left + b.width / 2 : ev.clientX, y = b ? b.top : ev.clientY;
  const r = t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px';
  t.style.top = (y + r.height + 24 > innerHeight ? y - r.height - 12 : y + 16) + 'px';
}
const semDica = () => { $('dica').hidden = true; };
addEventListener('scroll', semDica, { passive: true });

function ajustar(canvas) {
  const r = canvas.getBoundingClientRect(), p = devicePixelRatio || 1;
  canvas.width = Math.round(r.width * p); canvas.height = Math.round(r.height * p);
  const c = canvas.getContext('2d'); c.scale(p, p);
  return [c, r.width, r.height];
}

/* ---------- mapa ---------- */
const K = Math.cos(14 * Math.PI / 180);
const BRASIL = [-74.1 * K, -5.4, -34.6 * K, 33.9];

function decodificar(topo) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcos = topo.arcs.map(a => { let x = 0, y = 0; return a.map(p => [((x += p[0]) * sx + tx) * K, -((y += p[1]) * sy + ty)]); });
  const indice = new Map(D.cod_municipio.map((c, i) => [c, i]));
  const saida = [];
  for (const g of Object.values(topo.objects)[0].geometries) {
    const i = indice.get(String(g.properties.codarea));
    if (i == null || !g.arcs) continue;
    const path = new Path2D(), caixa = [Infinity, Infinity, -Infinity, -Infinity];
    for (const pol of g.type === 'Polygon' ? [g.arcs] : g.arcs) for (const anel of pol) {
      let primeiro = true;
      for (const a of anel) {
        const pts = a < 0 ? arcos[~a].slice().reverse() : arcos[a];
        for (const [x, y] of pts) {
          primeiro ? path.moveTo(x, y) : path.lineTo(x, y); primeiro = false;
          if (x < caixa[0]) caixa[0] = x; if (y < caixa[1]) caixa[1] = y;
          if (x > caixa[2]) caixa[2] = x; if (y > caixa[3]) caixa[3] = y;
        }
      }
      path.closePath();
    }
    saida[i] = { path, caixa };
  }
  return saida;
}

const cortes = () => ind === 'crescimento' ? CORTES_CRESC : RAMPA.slice(1).map((_, i) => quantil(ordenados[ind], (i + 1) / RAMPA.length));
const cores = () => ind === 'crescimento' ? DIVERGENTE : RAMPA;
let vista;

function enquadrar(w, h) {
  let c = BRASIL;
  if (zoom) {
    c = [Infinity, Infinity, -Infinity, -Infinity];
    formas.forEach((f, i) => {
      // ignora ilhas oceânicas ao enquadrar o estado
      if (D.uf[i] !== D.uf[sel] || f.caixa[0] > -34.6 * K) return;
      c = [Math.min(c[0], f.caixa[0]), Math.min(c[1], f.caixa[1]), Math.max(c[2], Math.min(f.caixa[2], -34.6 * K)), Math.max(c[3], f.caixa[3])];
    });
  }
  const e = Math.min(w / (c[2] - c[0]), h / (c[3] - c[1])) * (zoom ? .9 : 1);
  return { e, x: w / 2 - e * (c[0] + c[2]) / 2, y: h / 2 - e * (c[1] + c[3]) / 2 };
}

function desenharMapa() {
  const [c, w, h] = ajustar($('mapa')), p = devicePixelRatio || 1;
  vista = enquadrar(w, h);
  const lim = cortes(), cor = cores();
  c.setTransform(p * vista.e, 0, 0, p * vista.e, p * vista.x, p * vista.y);
  c.lineWidth = (zoom ? .8 : .35) / vista.e; c.lineJoin = 'round';
  formas.forEach((f, i) => {
    const v = D[ind][i];
    c.fillStyle = v == null ? '#0c2340' : cor[lim.filter(l => v >= l).length];
    c.globalAlpha = zoom && D.uf[i] !== D.uf[sel] ? .22 : 1;
    c.fill(f.path);
    c.strokeStyle = zoom ? '#0c2340' : c.fillStyle; c.stroke(f.path);
  });
  c.globalAlpha = 1;
  const f = formas[sel];
  if (f) {
    c.strokeStyle = MARCA; c.lineWidth = 2.5 / vista.e; c.stroke(f.path);
    const x = (f.caixa[0] + f.caixa[2]) / 2, y = (f.caixa[1] + f.caixa[3]) / 2;
    if ((f.caixa[2] - f.caixa[0]) * vista.e < 26) {
      c.beginPath(); c.arc(x, y, 11 / vista.e, 0, 7); c.stroke();
    }
  }
  // legenda
  const L = $('legenda'), titulo = document.createElement('strong'), linha = document.createElement('div');
  titulo.textContent = `${INDICADORES[ind].nome}, ${INDICADORES[ind].nota}`; linha.className = 'cores';
  const curto = v => ind === 'crescimento' ? nf(v, 2).replace(/,?0+$/, '') + '%' : ind === 'alfabetizacao' || ind === 'esgoto' ? nf(v) + '%'
    : v >= 1000 ? nf(v / 1000, v < 10000 ? 1 : 0) + ' mil' : nf(v);
  cor.forEach((k, i) => {
    const s = document.createElement('span'), q = document.createElement('i'), t = document.createElement('small');
    q.style.background = k; t.textContent = i ? curto(lim[i - 1]) : 'menos'; s.append(q, t); linha.append(s);
  });
  L.replaceChildren(titulo, linha);
}

function montarMapa() {
  const cv = $('mapa'), ctx = document.createElement('canvas').getContext('2d');
  const achar = ev => {
    const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left - vista.x) / vista.e, y = (ev.clientY - r.top - vista.y) / vista.e;
    return formas.findIndex(f => f && x >= f.caixa[0] && x <= f.caixa[2] && y >= f.caixa[1] && y <= f.caixa[3] && ctx.isPointInPath(f.path, x, y));
  };
  cv.addEventListener('pointermove', ev => {
    const i = achar(ev); if (i < 0) return semDica();
    dica(ev, D[ind][i] == null ? 'Sem dado' : INDICADORES[ind].fmt(D[ind][i]), `${D.municipio[i]}, ${D.uf[i]}`);
  });
  cv.addEventListener('pointerleave', semDica);
  cv.addEventListener('click', ev => { const i = achar(ev); if (i >= 0) escolher(i); });
  $('zoom').onclick = () => {
    zoom = !zoom; $('zoom').setAttribute('aria-pressed', zoom);
    $('zoom').textContent = zoom ? 'Ver o Brasil todo' : 'Aproximar do estado'; desenharMapa();
  };
}

/* ---------- faixas de raio-x ---------- */
function montarFaixas() {
  const chaves = Object.keys(INDICADORES);
  chaves.forEach(k => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'faixa'; b.dataset.k = k; b.setAttribute('role', 'radio');
    b.innerHTML = '<span class="topo"><span class="nome"></span><span class="valor"></span></span><canvas></canvas><span class="pos"><span></span><span></span><span></span></span>';
    b.querySelector('.nome').textContent = INDICADORES[k].nome;
    b.onclick = () => { ind = k; atualizar(); };
    b.onkeydown = ev => {
      const passo = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key]; if (!passo) return;
      ev.preventDefault(); ind = chaves[(chaves.indexOf(k) + passo + chaves.length) % chaves.length];
      atualizar(); document.querySelector(`[data-k=${ind}]`).focus();
    };
    $('faixas').append(b);
  });
}

function desenharFaixas() {
  document.querySelectorAll('.faixa').forEach(b => {
    const k = b.dataset.k, I = INDICADORES[k], o = ordenados[k], v = D[k][sel];
    b.setAttribute('aria-checked', k === ind); b.tabIndex = k === ind ? 0 : -1;
    b.querySelector('.valor').textContent = v == null ? 'Sem dado' : I.fmt(v);
    const [c, w, h] = ajustar(b.querySelector('canvas'));
    // corta 0,2% de cada ponta para os extremos não espremerem a faixa
    const f = I.log ? Math.log : x => x, a = f(quantil(o, .002)), z = f(quantil(o, .998));
    const X = x => 1 + (w - 2) * Math.max(0, Math.min(1, (f(x) - a) / (z - a)));
    c.fillStyle = '#081a31'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(205,228,252,.13)';
    for (const x of o) c.fillRect(X(x) - .4, 0, .8, h);
    if (v != null) { c.fillStyle = '#081a31'; c.fillRect(X(v) - 3.5, 0, 7, h); c.fillStyle = MARCA; c.fillRect(X(v) - 1.5, 0, 3, h); }
    const p = b.querySelectorAll('.pos span'), q = D['pct_' + k][sel];
    p[0].textContent = I.fmt(quantil(o, .002));
    p[1].textContent = q == null ? '' : `maior que em ${nf(Math.min(99.9, q), q > 99 ? 1 : 0)}% dos municípios`;
    p[2].textContent = I.fmt(quantil(o, .998));
  });
}

/* ---------- busca ---------- */
function montarBusca() {
  const e = $('busca'), l = $('sugestoes'); let itens = [], foco = 0;
  const fechar = () => { l.hidden = true; e.setAttribute('aria-expanded', false); e.removeAttribute('aria-activedescendant'); };
  const pintar = () => {
    l.replaceChildren(...itens.map((i, j) => {
      const li = document.createElement('li'); li.id = 's' + j; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', j === foco);
      li.textContent = `${D.municipio[i]}, ${D.uf[i]}`;
      li.onpointerdown = ev => { ev.preventDefault(); usar(i); }; return li;
    }));
    l.hidden = !itens.length; e.setAttribute('aria-expanded', !!itens.length);
    if (itens.length) e.setAttribute('aria-activedescendant', 's' + foco);
  };
  const usar = i => { e.value = ''; fechar(); escolher(i); };
  e.oninput = () => {
    const [q, uf] = semAcento(e.value).split(',').map(s => s.trim()); foco = 0;
    itens = q.length < 2 ? [] : D.busca.map((b, i) => [b.indexOf(q), i])
      .filter(([p, i]) => p >= 0 && (!uf || D.uf[i].toLowerCase().startsWith(uf)))
      .sort((a, b) => (a[0] > 0) - (b[0] > 0) || D.populacao[b[1]] - D.populacao[a[1]]).slice(0, 7).map(x => x[1]);
    pintar();
  };
  e.onkeydown = ev => {
    if (ev.key === 'Escape') return fechar();
    if (!itens.length || l.hidden) return;
    if (ev.key === 'Enter') { ev.preventDefault(); usar(itens[foco]); }
    const p = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (p) { ev.preventDefault(); foco = (foco + p + itens.length) % itens.length; pintar(); }
  };
  e.onblur = fechar;
}

/* ---------- gráficos ---------- */
function svg(alvo, h) {
  const w = Math.max(280, alvo.clientWidth), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const add = (tag, at, txt, pai = s) => {
    const e = document.createElementNS(s.namespaceURI, tag);
    for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; pai.append(e); return e;
  };
  alvo.replaceChildren(s); return [add, w, s];
}
const redondos = (a, b, qtd) => {
  const bruto = (b - a) / qtd, m = 10 ** Math.floor(Math.log10(bruto)), p = [1, 2, 5, 10].map(x => x * m).find(x => x >= bruto), r = [];
  for (let v = Math.ceil(a / p) * p; v <= b + 1e-9; v += p) r.push(+v.toFixed(6)); return r;
};

function graficoPib() {
  const s = R.concentracao, u = s.at(-1), p = s[0], dif = u.municipios_metade_pib - p.municipios_metade_pib;
  $('t-pib').textContent = `${nf(u.municipios_metade_pib)} cidades somam metade do PIB do Brasil`;
  $('p-pib').textContent = `São ${nf(100 * u.municipios_metade_pib / u.total_municipios, 1)}% dos municípios, em ${u.ano}. Em ${p.ano} eram ${nf(p.municipios_metade_pib)}: ` +
    (dif > 0 ? 'a economia ficou mais espalhada pelo país.' : dif < 0 ? 'a economia ficou mais concentrada.' : 'nada mudou.');
  const [add, w, el] = svg($('g-pib'), 330), M = { e: 8, d: 40, t: 34, b: 30 }, H = 330;
  const max = Math.max(...s.map(d => d.municipios_metade_pib)) * 1.12;
  const X = a => M.e + 28 + (w - M.e - M.d - 28) * (a - p.ano) / (u.ano - p.ano), Y = v => H - M.b - (H - M.t - M.b) * v / max;
  add('text', { x: 0, y: 12 }, 'Municípios que somam 50% do PIB');
  redondos(0, max, 4).forEach(v => { add('line', { class: 'grade', x1: 36, x2: w, y1: Y(v), y2: Y(v) }); add('text', { x: 28, y: Y(v) + 4, 'text-anchor': 'end' }, nf(v)); });
  s.filter(d => (d.ano - p.ano) % (w < 480 ? 7 : 3) === 0).forEach(d => add('text', { x: X(d.ano), y: H - 8, 'text-anchor': 'middle' }, d.ano));
  add('path', { d: 'M' + s.map(d => `${X(d.ano)},${Y(d.municipios_metade_pib)}`).join('L'), fill: 'none', stroke: AZUL, 'stroke-width': 2, 'stroke-linejoin': 'round' });
  for (const d of [p, u]) {
    add('circle', { cx: X(d.ano), cy: Y(d.municipios_metade_pib), r: 5, fill: AZUL, stroke: '#fff', 'stroke-width': 2 });
    add('text', { class: 'forte', x: X(d.ano), y: Y(d.municipios_metade_pib) - 13, 'text-anchor': 'middle' }, nf(d.municipios_metade_pib));
  }
  const guia = add('line', { stroke: '#56657a', y1: M.t, y2: H - M.b, visibility: 'hidden' });
  el.onpointermove = ev => {
    const b = el.getBoundingClientRect(), a = p.ano + ((ev.clientX - b.left) * w / b.width - X(p.ano)) / (X(u.ano) - X(p.ano)) * (u.ano - p.ano);
    const d = s.reduce((m, x) => Math.abs(x.ano - a) < Math.abs(m.ano - a) ? x : m);
    guia.setAttribute('x1', X(d.ano)); guia.setAttribute('x2', X(d.ano)); guia.setAttribute('visibility', 'visible');
    dica(ev, `${nf(d.municipios_metade_pib)} municípios`, `metade do PIB em ${d.ano}`);
  };
  el.onpointerleave = () => { guia.setAttribute('visibility', 'hidden'); semDica(); };
}

function graficoRenda() {
  const r = R.brasil.corr_renda_alfabetizacao, reg = D.regiao[sel];
  $('t-renda').textContent = r > .5 ? 'Onde se lê mais, a renda é maior' : r > .2 ? 'Renda e alfabetização andam juntas só em parte' : 'Renda e alfabetização quase não andam juntas';
  $('p-renda').textContent = `Cada ponto é um município. Em azul, os da região ${reg}, a mesma de ${D.municipio[sel]}. A correlação entre os dois indicadores é de ${nf(r, 2)}, o que mostra associação, não causa.`;
  const alvo = $('g-renda'), H = 430, [add, w] = svg(alvo, H);
  const xs = ordenados.alfabetizacao, ys = ordenados.rendimento, x0 = Math.floor(xs[0] / 5) * 5, y0 = Math.log(ys[0] * .92), y1 = Math.log(ys.at(-1) * 1.08);
  const X = v => 52 + (w - 68) * (v - x0) / (100 - x0), Y = v => H - 46 - (H - 76) * (Math.log(v) - y0) / (y1 - y0);
  add('text', { x: 0, y: 12 }, 'Renda mensal por pessoa (escala logarítmica)');
  [250, 500, 1000, 2000, 4000].filter(v => Math.log(v) > y0 && Math.log(v) < y1).forEach(v => { add('line', { class: 'grade', x1: 52, x2: w, y1: Y(v), y2: Y(v) }); add('text', { x: 44, y: Y(v) + 4, 'text-anchor': 'end' }, nf(v)); });
  redondos(x0, 100, w < 480 ? 4 : 6).forEach(v => add('text', { x: X(v), y: H - 26, 'text-anchor': 'middle' }, v + '%'));
  add('text', { x: w, y: H - 4, 'text-anchor': 'end' }, 'Pessoas de 15 anos ou mais alfabetizadas');
  alvo.classList.add('relativo');
  const cv = document.createElement('canvas'); alvo.append(cv); const [c] = ajustar(cv);
  const pts = D.alfabetizacao.map((a, i) => a == null || D.rendimento[i] == null ? null : [X(a), Y(D.rendimento[i])]);
  const ponto = (p, raio) => { c.beginPath(); c.arc(p[0], p[1], raio, 0, 7); c.fill(); };
  c.fillStyle = 'rgba(150,164,182,.38)'; pts.forEach((p, i) => p && D.regiao[i] !== reg && ponto(p, 2));
  c.fillStyle = 'rgba(37,125,224,.62)'; pts.forEach((p, i) => p && D.regiao[i] === reg && ponto(p, 2.3));
  if (pts[sel]) {
    const p = pts[sel]; c.fillStyle = '#fff'; ponto(p, 8); c.fillStyle = MARCA_PAPEL; ponto(p, 6);
    c.font = '700 14px Archivo'; const nome = D.municipio[sel], larg = c.measureText(nome).width, esq = p[0] + larg + 16 > w;
    c.textAlign = esq ? 'right' : 'left'; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = '#fff';
    const tx = p[0] + (esq ? -12 : 12); c.strokeText(nome, tx, p[1] - 8); c.fillText(nome, tx, p[1] - 8);
  }
  const perto = ev => {
    const b = cv.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top; let m = 400, k = -1;
    pts.forEach((p, i) => { if (!p) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < m) { m = d; k = i; } }); return k;
  };
  cv.onpointermove = ev => { const i = perto(ev); i < 0 ? semDica() : dica(ev, `${D.municipio[i]}, ${D.uf[i]}`, `Renda: ${reais(D.rendimento[i])}`, `Alfabetização: ${nf(D.alfabetizacao[i], 1)}%`); };
  cv.onpointerleave = semDica; cv.onclick = ev => { const i = perto(ev); if (i >= 0) escolher(i); };
}

function linhasUf(alvo, ufs, desenhar, eixo, rotulo) {
  const A = 23, H = ufs.length * A + 30, [add, w] = svg(alvo, H);
  eixo(add, w, H);
  ufs.forEach((u, j) => {
    const y = 26 + j * A + A / 2, g = add('g', { class: 'linha-uf', tabindex: 0, role: 'img', 'aria-label': `${u.estado}: ${rotulo(u).join(', ')}` });
    add('rect', { class: 'alvo', x: 0, y: y - A / 2, width: w, height: A }, null, g);
    add('text', { x: 0, y: y + 4, class: u.uf === D.uf[sel] ? 'marca' : '' }, u.uf, g);
    desenhar((t, a, x) => add(t, a, x, g), u, y, w);
    const mostrar = ev => dica(ev, u.estado, ...rotulo(u));
    g.addEventListener('pointermove', mostrar); g.addEventListener('focus', mostrar);
    g.addEventListener('pointerleave', semDica); g.addEventListener('blur', semDica);
  });
}

function graficoPop() {
  const b = R.brasil, ufs = R.ufs.filter(u => u.municipios > 1).sort((x, y) => y.pct_encolheu - x.pct_encolheu || x.uf.localeCompare(y.uf));
  $('t-pop').textContent = `${nf(b.encolheram)} municípios perderam gente entre 2010 e 2022`;
  $('p-pop').textContent = `São ${nf(100 * b.encolheram / b.municipios)}% do total. As barras mostram a fatia de cada estado. O DF fica de fora por ter um só município.`;
  const X = (v, w) => 34 + (w - 78) * v / 100;
  linhasUf($('g-pop'), ufs, (add, u, y, w) => {
    const l = X(u.pct_encolheu, w) - 34, k = Math.min(4, l);
    if (l > .5) add('path', { d: `M34,${y - 6}h${l - k}q${k},0 ${k},${k}v${12 - 2 * k}q0,${k} ${-k},${k}h${k - l}z`, fill: AZUL });
    add('text', { x: 34 + l + 7, y: y + 4, class: 'forte' }, nf(u.pct_encolheu) + '%');
  }, (add, w, H) => add('line', { class: 'grade', x1: 33.5, x2: 33.5, y1: 26, y2: H - 4 }),
  u => [`${nf(u.pct_encolheu)}% dos ${nf(u.municipios)} municípios encolheram`]);
}

function graficoUf() {
  const I = INDICADORES[ind], q = 'q_' + ind, f = I.log ? Math.log : x => x;
  const ufs = R.ufs.filter(u => u[q]).sort((x, y) => y[q][1] - x[q][1]);
  $('t-uf').textContent = `${I.curto}: a distância dentro de cada estado`;
  $('p-uf').textContent = `O ponto é o município do meio. A linha vai dos 10% mais baixos aos 10% mais altos. Em laranja, ${D.municipio[sel]}. Muda com a faixa escolhida no topo.`;
  const v = D[ind][sel], a = Math.min(...ufs.map(u => u[q][0]), v ?? Infinity), z = Math.max(...ufs.map(u => u[q][2]), v ?? -Infinity);
  const X = (x, w) => 40 + (w - 56) * (f(x) - f(a)) / (f(z) - f(a));
  linhasUf($('g-uf'), ufs, (add, u, y, w) => {
    add('line', { x1: X(u[q][0], w), x2: X(u[q][2], w), y1: y, y2: y, stroke: '#a8cbf0', 'stroke-width': 4, 'stroke-linecap': 'round' });
    add('circle', { cx: X(u[q][1], w), cy: y, r: 5, fill: AZUL, stroke: '#fff', 'stroke-width': 2 });
    if (u.uf === D.uf[sel] && v != null) add('circle', { cx: X(v, w), cy: y, r: 6, fill: MARCA_PAPEL, stroke: '#fff', 'stroke-width': 2 });
  }, (add, w) => {
    add('text', { x: 40, y: 12 }, I.fmt(a)); add('text', { x: w, y: 12, 'text-anchor': 'end' }, I.fmt(z));
    if (I.log) add('text', { x: (w + 40) / 2, y: 12, 'text-anchor': 'middle' }, 'escala log');
  }, u => [`Município do meio: ${I.fmt(u[q][1])}`, `De ${I.fmt(u[q][0])} a ${I.fmt(u[q][2])}`]);
}

/* ---------- tabela ---------- */
const filtrados = () => {
  const uf = $('filtro-uf').value, { col, desc } = ordem;
  return D.municipio.map((_, i) => i).filter(i => !uf || D.uf[i] === uf).sort((a, b) => {
    const x = D[col][a], y = D[col][b];
    if (x == null || y == null) return (x == null) - (y == null);
    return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (desc ? -1 : 1);
  });
};

function montarTabela() {
  [...new Set(D.uf)].sort().forEach(u => $('filtro-uf').add(new Option(u, u)));
  const cols = { municipio: 'Município', ...Object.fromEntries(Object.entries(INDICADORES).map(([k, i]) => [k, i.curto])) };
  for (const k in cols) {
    const th = document.createElement('th'), b = document.createElement('button'); th.dataset.col = k; b.type = 'button'; b.textContent = cols[k];
    b.onclick = () => { ordem = { col: k, desc: ordem.col === k ? !ordem.desc : k !== 'municipio' }; limite = 50; linhasTabela(); };
    th.append(b); $('cab').append(th);
  }
  $('filtro-uf').onchange = () => { limite = 50; linhasTabela(); };
  $('mais').onclick = () => { limite += 50; linhasTabela(); };
  $('baixar').onclick = () => {
    const c = ['cod_municipio', 'municipio', 'uf', 'regiao', 'setor', ...Object.keys(INDICADORES)];
    const val = v => v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : `"${v.replaceAll('"', '""')}"`;
    const texto = '\ufeff' + [c.join(';'), ...filtrados().map(i => c.map(k => val(D[k][i])).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv' }));
    a.download = `raio-x-municipios${$('filtro-uf').value && '-' + $('filtro-uf').value}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

function linhasTabela() {
  document.querySelectorAll('#cab th').forEach(th => {
    const on = th.dataset.col === ordem.col; th.setAttribute('aria-sort', on ? ordem.desc ? 'descending' : 'ascending' : 'none');
    const b = th.firstChild; b.textContent = b.textContent.replace(/ [▲▼]$/, '') + (on ? ordem.desc ? ' ▼' : ' ▲' : '');
  });
  const l = filtrados(); $('contagem').textContent = `${nf(l.length)} municípios`; $('mais').hidden = limite >= l.length;
  $('corpo').replaceChildren(...l.slice(0, limite).map(i => {
    const tr = document.createElement('tr'); if (i === sel) tr.className = 'atual'; tr.onclick = () => escolher(i);
    for (const t of [`${D.municipio[i]}, ${D.uf[i]}`, ...Object.entries(INDICADORES).map(([k, I]) => D[k][i] == null ? 'Sem dado' : I.fmt(D[k][i]))]) {
      const td = document.createElement('td'); td.textContent = t; tr.append(td);
    }
    return tr;
  }));
}

function montarMetodo() {
  const fontes = {
    'População e crescimento': 'Censo 2022, tabela 4709 do SIDRA',
    'Alfabetização': 'Censo 2022, tabela 9543',
    'Renda': 'Censo 2022, tabela 10295 (rendimento domiciliar médio por pessoa)',
    'Esgoto': 'Censo 2022, tabela 6805 (rede geral, pluvial ou fossa séptica)',
    'PIB': 'PIB dos Municípios, tabela 5938, de 2002 a ' + R.concentracao.at(-1).ano,
    'Mapa': 'Malha municipal do IBGE, simplificada',
  };
  for (const k in fontes) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = fontes[k]; $('fontes').append(a, b); }
  $('ressalvas').textContent = `O PIB por habitante usa PIB e população de 2022. O setor da economia é de ${R.brasil.ano_setor}, último ano com o dado disponível por município. PIB alto não significa renda alta: cidades com indústria ou mineração produzem muito, e parte da riqueza vai para fora.`;
  $('atualizado').textContent = 'Atualizado em ' + R.atualizado_em.split('-').reverse().join('/');
}

/* ---------- início ---------- */
try {
  const [d, r, malha] = await Promise.all(['municipios', 'resumo', 'malha'].map(async f => {
    const resp = await fetch(`dados/${f}.json`);
    if (!resp.ok) throw new Error(f);
    return resp.json();
  }));
  D = d; R = r;
  iniciar(malha);
} catch (e) {
  console.error(e);
  $('aviso').textContent = 'Os dados não carregaram. Rode "python -m pipeline" e abra a página por um servidor local.';
  $('aviso').hidden = false;
}
