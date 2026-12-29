// Raio-X dos Municípios. Sem bibliotecas: canvas para mapas, SVG para gráficos.
import { $, D, R, INDICADORES, REGIOES, COR, estado, ordenados, carregar, combo, nf, nome, valor, elemento, semDica } from './base.js';
import { classe, quantil } from './calculo.js';
import { criarMapa, decodificar, caixaUf, legenda } from './mapa.js';
import * as g from './graficos.js';
import { montarTabela, desenharTabela } from './tabela.js';

const RAMPA = ['#1b4b5a', '#25667a', '#3a8596', '#62a6b1', '#96c7cb', '#c8e4e4', '#f6fdfc'];
const DIV_ESCURO = ['#ff7d69', '#a85d58', '#54707a', '#4fa3b0', '#b5e6e8'];
const DIV_CLARO = ['#b03527', '#e39c8e', '#e3e8e9', '#7fb9c3', '#0f6a7c'];
const CORTES_CRESC = [-1, -.25, .25, 1], ROTULOS_CRESC = ['menos', '-1%', '-0,25%', '0,25%', '1%'];
const capa = new URLSearchParams(location.search).has('capa');

let cortes, cores, regiao, indUf = 'rendimento', ano, ufPop = null, ufMapa = null;
let mapa, mapaPib, mapaPop, mostrarA, mostrarB;

const concentracao = () => R.concentracao.find(c => c.ano === ano);

function escala() {
  const cresc = estado.ind === 'crescimento';
  cores = cresc ? DIV_ESCURO : RAMPA;
  cortes = cresc ? CORTES_CRESC : RAMPA.slice(1).map((_, i) => quantil(ordenados[estado.ind], (i + 1) / RAMPA.length));
  const curto = v => estado.ind === 'alfabetizacao' || estado.ind === 'esgoto' ? nf(v) + '%' : v >= 1000 ? nf(v / 1000, v < 10000 ? 1 : 0) + ' mil' : nf(v);
  const I = INDICADORES[estado.ind];
  legenda($('legenda'), `${I.nome}, ${I.nota}`, cores, cresc ? ROTULOS_CRESC : ['menos', ...cortes.map(curto)]);
}

/* ---------- seleção ---------- */
function salvarUrl() {
  if (capa) return;
  const u = new URL(location), valores = { m: D.cod_municipio[estado.sel], c: D.cod_municipio[estado.par], i: estado.ind, a: ano };
  for (const k in valores) u.searchParams.set(k, valores[k]);
  // O Safari limita as trocas de endereço por segundo; arrastar a régua passaria do limite
  clearTimeout(salvarUrl.espera); salvarUrl.espera = setTimeout(() => history.replaceState(null, '', u), 60);
}
function escolher(i) {
  estado.sel = i; regiao = D.regiao[i];
  if (ufMapa && ufMapa !== D.uf[i]) focarUf(true);
  salvarUrl(); atualizar();
}
function escolherPar(i) { estado.par = i; mostrarB(i); salvarUrl(); g.comparar(); }

function atualizar() {
  const i = estado.sel;
  $('cidade').textContent = nome(i);
  $('cidade-detalhe').textContent = D.setor[i] ? `${D.regiao[i]}. Setor que mais pesa na economia: ${D.setor[i].toLowerCase()} (${R.brasil.ano_setor}).` : D.regiao[i];
  mostrarA(i); desenharFaixas(); mapa.desenhar(); g.comparar(); desenharTabela();
  quandoVisivel('populacao', () => g.barrasPopulacao(destacarUf));
  quandoVisivel('renda', desenharRenda);
  quandoVisivel('estados', () => g.faixasUf(indUf));
}

/* Gráfico fora da tela espera a seção chegar perto: trocar de cidade fica leve no celular */
const visiveis = new Set(), pendentes = new Map();
function quandoVisivel(id, desenhar) { visiveis.has(id) ? desenhar() : pendentes.set(id, desenhar); }
function observarSecoes() {
  const obs = new IntersectionObserver(es => es.forEach(({ target: { id }, isIntersecting }) => {
    if (!isIntersecting) return visiveis.delete(id);
    visiveis.add(id); pendentes.get(id)?.(); pendentes.delete(id);
  }), { rootMargin: '500px 0px' });
  document.querySelectorAll('section[id]').forEach(s => obs.observe(s));
}

function trocarIndicador(k) { estado.ind = k; escala(); desenharFaixas(); mapa.desenhar(); salvarUrl(); }
function focarUf(ligar) {
  ufMapa = ligar ? D.uf[estado.sel] : null;
  $('zoom-uf').textContent = ligar ? 'Ver o Brasil' : 'Ver o estado';
  mapa.focar(ligar ? caixaUf(ufMapa) : null);
}
function destacarUf(uf) { if (uf !== ufPop) { ufPop = uf; mapaPop.desenhar(); } }

/* ---------- faixas ---------- */
function montarFaixas() {
  const chaves = Object.keys(INDICADORES);
  $('faixas').append(...chaves.map(k => {
    const b = elemento('button', { type: 'button', className: 'faixa', role: 'radio', 'aria-checked': String(k === estado.ind) }); b.dataset.k = k;
    b.innerHTML = '<span class="linha"><span></span><span class="valor"></span></span><canvas></canvas><span class="pos"><span></span><span></span><span></span></span>';
    b.querySelector('.linha span').textContent = INDICADORES[k].nome;
    b.onclick = () => trocarIndicador(k);
    b.onkeydown = ev => {
      const p = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key]; if (!p) return;
      ev.preventDefault(); trocarIndicador(chaves[(chaves.indexOf(k) + p + chaves.length) % chaves.length]);
      document.querySelector(`.faixa[data-k=${estado.ind}]`).focus();
    };
    return b;
  }));
}
function desenharFaixas() {
  document.querySelectorAll('.faixa').forEach(b => {
    const k = b.dataset.k, q = D['pct_' + k][estado.sel], ativa = k === estado.ind;
    b.setAttribute('aria-checked', ativa); b.tabIndex = ativa ? 0 : -1;
    b.querySelector('.valor').textContent = valor(k, estado.sel);
    const [min, max] = g.faixa(b.querySelector('canvas'), k), p = b.querySelectorAll('.pos span');
    p[0].textContent = min; p[2].textContent = max;
    p[1].textContent = q == null ? '' : `maior que em ${nf(Math.min(99.9, q), q > 99 ? 1 : 0)}% das cidades`;
  });
}

/* ---------- PIB ---------- */
function montarPib() {
  const s = R.concentracao, p = s[0], u = s.at(-1), n = u.municipios_metade_pib, dif = n - p.municipios_metade_pib, r = $('ano');
  $('t-pib').textContent = 'Metade do PIB cabe em poucas cidades';
  $('p-pib').textContent = `Em ${u.ano}, bastavam ${nf(n)} cidades, ou ${nf(100 * n / u.total_municipios, 1)}% dos municípios. ` + (dif > 0 ? `Ainda assim, a produção está menos concentrada: em ${p.ano} eram ${nf(p.municipios_metade_pib)}.`
    : dif < 0 ? `E a produção está mais concentrada: em ${p.ano} eram ${nf(p.municipios_metade_pib)}.` : `É o mesmo número de ${p.ano}.`);
  Object.assign(r, { min: p.ano, max: u.ano, step: 1, value: u.ano }); r.oninput = () => escolherAno(+r.value);
  const pedido = Number(new URLSearchParams(location.search).get('a'));
  ano = s.some(c => c.ano === pedido) ? pedido : u.ano;
}
function escolherAno(a) { mudarAno(a); salvarUrl(); }
function mudarAno(a) {
  ano = a; const c = concentracao();
  $('ano').value = a; $('ano').setAttribute('aria-valuetext', `${a}: ${c.municipios_metade_pib} cidades`);
  $('pib-n').textContent = nf(c.municipios_metade_pib); $('pib-ano').textContent = `cidades somavam metade do PIB em ${a}`;
  $('t-maiores').textContent = `Maiores fatias do PIB em ${a}`;
  const topo = c.lista.slice(0, 5), max = topo[0][1];
  $('maiores').replaceChildren(...topo.map(([i, f]) => { const b = elemento('i'); b.style.width = 100 * f / max + '%'; return elemento('li', {}, elemento('span', { textContent: nome(i) }), b, elemento('b', { textContent: nf(f, 1) + '%' })); }));
  g.linhaPib(a, escolherAno); mapaPib.desenhar();
}

/* ---------- textos ---------- */
function montarTextos() {
  const b = R.brasil, r = b.corr_renda_alfabetizacao, v = R.volumes, pior = R.ufs.filter(u => u.municipios > 1).reduce((a, u) => u.pct_encolheu > a.pct_encolheu ? u : a);
  $('t-pop').textContent = `${nf(b.encolheram)} cidades perderam gente`;
  $('p-pop').textContent = `Entre 2010 e 2022, ${nf(100 * b.encolheram / b.municipios)}% dos municípios encolheram, mesmo com o país crescendo. O estado com a maior parcela é ${pior.estado}: ${nf(pior.pct_encolheu)}%.`;
  legenda($('legenda-pop'), 'Crescimento da população ao ano, 2010 a 2022', DIV_CLARO, ROTULOS_CRESC);
  $('t-renda').textContent = r > .5 ? 'Onde se lê mais, a renda é maior' : r > .2 ? 'Renda e leitura andam juntas só em parte' : 'Renda e leitura quase não andam juntas';
  $('p-renda').textContent = `Cada ponto é um município. A correlação é de ${nf(r, 2)} em uma escala que vai até 1. Isso mostra que os dois andam juntos, não que um causa o outro.`;

  const etapas = [
    ['Coleta', `${nf(v.consultas)} consultas`, 'O Python baixa as tabelas das APIs do IBGE, tenta de novo se falhar e guarda os valores originais.'],
    ['Limpeza', `${nf(v.registros)} registros`, `O PySpark aplica tipos e separa zero de dado ausente. São ${nf(v.sem_dado)} valores que o IBGE não informa.`],
    ['Cruzamento', `${nf(b.municipios)} municípios`, `Os dados se juntam pelo código do município. Aqui saem os rankings e a série de ${v.anos} anos do PIB.`],
    ['Publicação', 'Todo dia 5', 'O GitHub Actions roda os testes, valida os números e atualiza o site.'],
  ];
  $('etapas').append(...etapas.map(([t, n, d]) => elemento('li', {}, elemento('h3', { textContent: t }), elemento('b', { textContent: n }), elemento('p', { textContent: d }))));
  const fontes = {
    'População': 'Censo 2022, tabela 4709', 'Alfabetização': 'Censo 2022, tabela 9543', 'Renda': 'Censo 2022, tabela 10295', 'Esgoto': 'Censo 2022, tabela 6805',
    'PIB': `PIB dos Municípios, tabela 5938, 2002 a ${R.concentracao.at(-1).ano}`, 'Mapa': 'Malha municipal do IBGE',
  };
  for (const k in fontes) $('fontes').append(elemento('dt', { textContent: k }), elemento('dd', { textContent: fontes[k] }));
  $('ressalvas').textContent = `O PIB por habitante usa PIB e população de 2022. O setor da economia é de ${b.ano_setor}, último ano com o dado aberto por município. PIB alto não quer dizer renda alta: em cidades com petróleo, mineração ou indústria, boa parte do valor produzido não fica com os moradores.`;
  $('atualizado').textContent = 'Atualizado em ' + R.atualizado_em.split('-').reverse().join('/');
}

function desenharRenda() { g.marcarSegmento($('regioes'), regiao); g.dispersao(regiao, escolher); }

function marcarSecaoNoMenu() {
  const links = new Map([...document.querySelectorAll('.links a')].map(a => [a.hash.slice(1), a]));
  const obs = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    links.forEach(a => a.removeAttribute('aria-current')); links.get(e.target.id)?.setAttribute('aria-current', 'true');
  }), { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('section[id]').forEach(s => obs.observe(s));
}

function redesenhar() {
  mapa.redimensionar(); mapaPib.redimensionar(); mapaPop.redimensionar(); mudarAno(ano); atualizar();
  // Desenha tudo uma vez para as seções já terem a altura certa
  pendentes.forEach(f => f()); pendentes.clear();
}

/* O que não depende dos dados aparece na hora e já ocupa o espaço certo */
function montarEstrutura() {
  if (capa) document.documentElement.classList.add('capa');
  combo($('combo-principal'), 'Buscar cidade', escolher);
  const pedido = new URLSearchParams(location.search).get('i') ?? '';
  if (Object.hasOwn(INDICADORES, pedido)) estado.ind = pedido;
  montarFaixas();
}

function iniciar(malha) {
  decodificar(malha);
  if (R.ficticio) { $('aviso').textContent = 'Prévia de layout com números fictícios. Não use estes dados.'; $('aviso').hidden = false; }
  const q = new URLSearchParams(location.search), achar = (c, padrao) => { const i = D.cod_municipio.indexOf(q.get(c) ?? padrao); return i < 0 ? Math.max(0, D.cod_municipio.indexOf(padrao)) : i; };
  estado.sel = achar('m', '5300108'); estado.par = achar('c', '3550308'); regiao = D.regiao[estado.sel];

  const cor = i => { const v = D[estado.ind][i]; return v == null ? '#0b2430' : cores[classe(v, cortes)]; };
  mapa = criarMapa($('mapa'), {
    cor, contorno: COR.filme, marcada: () => estado.sel, corMarca: COR.ambar, navegavel: true, uf: () => ufMapa, aoClicar: escolher,
    texto: i => [valor(estado.ind, i), nome(i)],
  });
  mapaPib = criarMapa($('mapa-pib'), {
    cor: () => '#1a4351', contorno: COR.filme, circulos: () => concentracao().lista, aoClicar: escolher,
    texto: i => [nf(concentracao().lista.find(x => x[0] === i)[1], 2) + '% do PIB', nome(i)],
  });
  mapaPop = criarMapa($('mapa-pop'), {
    cor: i => { const v = D.crescimento[i]; return v == null ? '#f6f8f8' : DIV_CLARO[classe(v, CORTES_CRESC)]; },
    contorno: '#fff', uf: () => ufPop, aoClicar: escolher, texto: i => [`${valor('crescimento', i)} ao ano`, nome(i)],
  });

  mostrarA = combo($('combo-a'), 'Primeira cidade', escolher, true);
  mostrarB = combo($('combo-b'), 'Segunda cidade', escolherPar, true); mostrarB(estado.par);
  $('trocar').onclick = () => { const a = estado.sel; estado.sel = estado.par; estado.par = a; mostrarB(a); escolher(estado.sel); };
  g.segmentos($('regioes'), REGIOES.map(r => [r, r]), regiao, r => { regiao = r; desenharRenda(); });
  g.segmentos($('indicador-uf'), Object.entries(INDICADORES).filter(([k]) => k !== 'populacao').map(([k, I]) => [k, I.curto]), indUf, k => { indUf = k; g.marcarSegmento($('indicador-uf'), k); g.faixasUf(k); });
  $('mais-zoom').onclick = () => mapa.zoom(1.7); $('menos-zoom').onclick = () => { if (mapa.zoom(1 / 1.7)) focarUf(false); };
  $('zoom-uf').onclick = () => focarUf(!ufMapa);

  document.documentElement.classList.remove('carregando'); // antes de medir: as seções precisam ter tamanho
  montarTabela(escolher); montarTextos(); montarPib(); escala(); redesenhar(); marcarSecaoNoMenu(); observarSecoes();
  if (location.hash) $(location.hash.slice(1))?.scrollIntoView();
  if (!capa) { const v = document.querySelector('.varredura'); v.classList.add('revelar'); v.addEventListener('animationend', () => v.classList.remove('revelar'), { once: true }); }

  let largura = innerWidth, t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (innerWidth !== largura || innerWidth > 900) { largura = innerWidth; redesenhar(); } }, 120); });
  addEventListener('scroll', semDica, { passive: true });
  document.fonts.ready.then(() => quandoVisivel('renda', desenharRenda));
}

async function abrir() {
  $('falha').hidden = true; $('carregando').hidden = false;
  let malha;
  try { malha = await carregar(); } catch (erro) {
    console.warn(erro); $('carregando').hidden = true; $('falha').hidden = false; return;
  }
  $('carregando').hidden = true;
  iniciar(malha);
}

montarEstrutura();
$('tentar').onclick = abrir;
abrir();
