// Funções puras, sem DOM: testadas em tests/js.
export const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const quantil = (lista, q) => lista[Math.min(lista.length - 1, Math.floor(q * lista.length))];

/** Em qual faixa de cor o valor cai. O limite pertence à faixa de cima. */
export const classe = (v, cortes) => cortes.reduce((n, limite) => n + (v >= limite), 0);

/** Marcas de eixo em números redondos (1, 2 ou 5 vezes potência de 10). */
export function redondos(a, b, qtd) {
  const bruto = (b - a) / qtd, m = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map(x => x * m).find(x => x >= bruto - 1e-12), saida = [];
  for (let v = Math.ceil(a / passo) * passo; v <= b + 1e-9; v += passo) saida.push(+v.toFixed(6));
  return saida;
}

/** Índices das cidades que combinam com "nome" ou "nome, uf". Nulo se o texto for curto demais. */
export function buscar(dados, texto, maximo = 6) {
  const [q, uf] = semAcento(texto).split(',').map(s => s.trim());
  if (q.length < 2) return null;
  return dados.busca.map((nome, i) => [nome.indexOf(q), i])
    .filter(([pos, i]) => pos >= 0 && (!uf || dados.uf[i].toLowerCase().startsWith(uf)))
    .sort(([pa, a], [pb, b]) => (pa > 0) - (pb > 0) || dados.populacao[b] - dados.populacao[a])
    .slice(0, maximo).map(([, i]) => i);
}

/** Ordena índices pelos valores. Quem não tem dado fica sempre no fim. */
export const ordenar = (indices, valores, desc) => [...indices].sort((a, b) => {
  const x = valores[a], y = valores[b];
  if (x == null || y == null) return (x == null) - (y == null);
  return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (desc ? -1 : 1);
});

/** CSV no formato que o Excel brasileiro abre direto: BOM, ponto e vírgula e vírgula decimal. */
export function csv(colunas, linhas) {
  const celula = v => v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : `"${v.replaceAll('"', '""')}"`;
  return '\ufeff' + [colunas.join(';'), ...linhas.map(l => l.map(celula).join(';'))].join('\r\n');
}
