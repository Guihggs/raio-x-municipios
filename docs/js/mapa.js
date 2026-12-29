// Mapa municipal em canvas a partir do TopoJSON do IBGE.
import { D, COR, ajustarCanvas, dica, semDica, elemento } from './base.js';

const K = Math.cos(14 * Math.PI / 180); // corrige a largura na latitude média do Brasil
const LESTE = -34.6 * K;                // a leste disso só há ilhas oceânicas
const BRASIL = [-74.1 * K, -5.4, LESTE, 33.9];
let teste; // contexto só para testar se um ponto está dentro do município
export const formas = [];

export function decodificar(topo) {
  teste = document.createElement('canvas').getContext('2d');
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcos = topo.arcs.map(a => { let x = 0, y = 0; return a.map(p => [((x += p[0]) * sx + tx) * K, -((y += p[1]) * sy + ty)]); });
  const indice = new Map(D.cod_municipio.map((c, i) => [c, i]));
  for (const g of Object.values(topo.objects)[0].geometries) {
    const i = indice.get(String(g.properties.codarea));
    if (i == null || !g.arcs) continue;
    const path = new Path2D(), caixa = [Infinity, Infinity, -Infinity, -Infinity];
    for (const poligono of g.type === 'Polygon' ? [g.arcs] : g.arcs) for (const anel of poligono) {
      let primeiro = true;
      for (const a of anel) for (const [x, y] of a < 0 ? arcos[~a].slice().reverse() : arcos[a]) {
        primeiro ? path.moveTo(x, y) : path.lineTo(x, y); primeiro = false;
        caixa[0] = Math.min(caixa[0], x); caixa[1] = Math.min(caixa[1], y);
        caixa[2] = Math.max(caixa[2], x); caixa[3] = Math.max(caixa[3], y);
      }
      path.closePath();
    }
    formas[i] = { path, caixa, centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2] };
  }
}

export function caixaUf(uf) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  formas.forEach((f, i) => {
    if (D.uf[i] !== uf || f.caixa[0] > LESTE) return;
    c[0] = Math.min(c[0], f.caixa[0]); c[1] = Math.min(c[1], f.caixa[1]);
    c[2] = Math.max(c[2], Math.min(f.caixa[2], LESTE)); c[3] = Math.max(c[3], f.caixa[3]);
  });
  return c;
}

/*
 * opcoes: cor(i), contorno, uf() em destaque, marcada(), corMarca, circulos() -> [[i, fatia]],
 *         texto(i) -> linhas da dica, aoClicar(i), navegavel
 */
export function criarMapa(canvas, opcoes) {
  let vista, alvo = null, arrasto = null, quadro = 0, base = null;
  const agendar = () => { quadro ||= requestAnimationFrame(() => { quadro = 0; desenhar(); }); };

  function enquadrar(w, h) {
    const c = alvo ?? BRASIL, folga = alvo ? .9 : .985;
    const e = Math.min(w / (c[2] - c[0]), h / (c[3] - c[1])) * folga;
    return { e, x: w / 2 - e * (c[0] + c[2]) / 2, y: h / 2 - e * (c[1] + c[3]) / 2 };
  }

  const projetar = (c, p) => { c.setTransform(p * vista.e, 0, 0, p * vista.e, p * vista.x, p * vista.y); c.lineJoin = 'round'; };

  function pintarMunicipios(c, w, h) {
    const uf = opcoes.uf?.(), perto = vista.e > enquadrar.base * 1.8;
    c.lineWidth = (perto ? .8 : .4) / vista.e;
    formas.forEach((f, i) => {
      const [x0, y0, x1, y1] = f.caixa; // fora da tela não desenha
      if (x1 * vista.e + vista.x < 0 || x0 * vista.e + vista.x > w || y1 * vista.e + vista.y < 0 || y0 * vista.e + vista.y > h) return;
      c.globalAlpha = uf && D.uf[i] !== uf ? .2 : 1;
      c.fillStyle = opcoes.cor(i); c.fill(f.path);
      c.strokeStyle = perto ? opcoes.contorno : c.fillStyle; c.stroke(f.path);
    });
    c.globalAlpha = 1;
  }

  function pintarCirculos(c, w, h) {
    const escala = Math.min(w, h) * .034;
    c.fillStyle = 'rgba(255,176,77,.5)'; c.strokeStyle = COR.ambar; c.lineWidth = 1.1 / vista.e;
    for (const [i, fatia] of opcoes.circulos()) {
      if (!formas[i]) continue;
      c.beginPath(); c.arc(...formas[i].centro, Math.max(2.2, escala * Math.sqrt(fatia)) / vista.e, 0, 7); c.fill(); c.stroke();
    }
  }

  function pintarMarca(c) {
    const f = formas[opcoes.marcada()]; if (!f) return;
    c.strokeStyle = opcoes.corMarca; c.lineWidth = 2.5 / vista.e; c.stroke(f.path);
    if ((f.caixa[2] - f.caixa[0]) * vista.e < 30) { c.beginPath(); c.arc(...f.centro, 13 / vista.e, 0, 7); c.stroke(); }
  }

  function desenhar() {
    const [c, w, h, p] = ajustarCanvas(canvas); if (!w || !h) return;
    vista ??= enquadrar(w, h);
    if (opcoes.circulos) {
      // O mapa de baixo não muda com o ano: desenha uma vez e reaproveita
      if (base?.width !== canvas.width || base.height !== canvas.height) {
        base = document.createElement('canvas'); base.width = canvas.width; base.height = canvas.height;
        const b = base.getContext('2d'); projetar(b, p); pintarMunicipios(b, w, h);
      }
      c.drawImage(base, 0, 0, w, h); projetar(c, p); pintarCirculos(c, w, h);
    } else { projetar(c, p); pintarMunicipios(c, w, h); }
    if (opcoes.marcada) pintarMarca(c);
  }

  function achar(ev) {
    const r = canvas.getBoundingClientRect(), x = (ev.clientX - r.left - vista.x) / vista.e, y = (ev.clientY - r.top - vista.y) / vista.e;
    if (opcoes.circulos) {
      let melhor = -1, d = (14 / vista.e) ** 2;
      for (const [i] of opcoes.circulos()) { const [a, b] = formas[i]?.centro ?? [1e9, 1e9], q = (a - x) ** 2 + (b - y) ** 2; if (q < d) { d = q; melhor = i; } }
      return melhor;
    }
    return formas.findIndex(f => f && x >= f.caixa[0] && x <= f.caixa[2] && y >= f.caixa[1] && y <= f.caixa[3] && teste.isPointInPath(f.path, x, y));
  }

  canvas.addEventListener('pointermove', ev => {
    if (arrasto) {
      const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
      if (arrasto.moveu || Math.hypot(dx, dy) > 4) {
        arrasto.moveu = true; vista.x = arrasto.vx + dx; vista.y = arrasto.vy + dy;
        semDica(); agendar();
      }
      return;
    }
    const i = achar(ev); i < 0 ? semDica() : dica(ev, ...opcoes.texto(i));
  });
  canvas.addEventListener('pointerleave', semDica);
  if (opcoes.navegavel) {
    canvas.addEventListener('pointerdown', ev => {
      if (ev.pointerType !== 'mouse' || !ampliado()) return;
      arrasto = { x: ev.clientX, y: ev.clientY, vx: vista.x, vy: vista.y }; canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointerup', () => setTimeout(() => { arrasto = null; }));
    canvas.addEventListener('pointercancel', () => { arrasto = null; });
  }
  canvas.addEventListener('click', ev => { if (arrasto?.moveu) return; const i = achar(ev); if (i >= 0) opcoes.aoClicar?.(i); });

  const ampliado = () => vista && vista.e > enquadrar.base * 1.05;
  const medir = () => { const a = alvo; alvo = null; enquadrar.base = enquadrar(canvas.clientWidth, canvas.clientHeight).e; alvo = a; };
  const atualizarCursor = () => canvas.classList.toggle('arrasta', !!opcoes.navegavel && ampliado());
  return {
    desenhar() { medir(); desenhar(); atualizarCursor(); },
    redimensionar() { vista = null; this.desenhar(); },
    focar(caixa) { alvo = caixa; vista = null; this.desenhar(); },
    zoom(fator) {
      const w = canvas.clientWidth, h = canvas.clientHeight, e = Math.max(enquadrar.base, Math.min(enquadrar.base * 24, vista.e * fator)), k = e / vista.e;
      if (e === enquadrar.base) { this.focar(null); return true; } // voltou ao Brasil inteiro
      vista = { e, x: w / 2 - (w / 2 - vista.x) * k, y: h / 2 - (h / 2 - vista.y) * k }; this.desenhar();
    },
  };
}

export function legenda(alvo, titulo, cores, rotulos) {
  alvo.replaceChildren(elemento('strong', { textContent: titulo }), elemento('div', { className: 'cores' },
    ...cores.map((cor, i) => { const amostra = elemento('i'); amostra.style.background = cor; return elemento('span', {}, amostra, elemento('small', { textContent: rotulos[i] })); })));
}
