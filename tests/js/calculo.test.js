import test from 'node:test';
import assert from 'node:assert/strict';
import { buscar, classe, csv, ordenar, quantil, redondos, semAcento } from '../../docs/js/calculo.js';

const cidades = {
  municipio: ['Bom Jesus', 'Santa Rosa', 'Bom Jesus', 'Rosário', 'Campo Santa Rosa'],
  uf: ['PI', 'RS', 'RN', 'MA', 'SP'],
  populacao: [10, 70, 30, 40, 900],
};
cidades.busca = cidades.municipio.map(semAcento);

test('busca ignora acento e maiúscula', () => assert.deepEqual(buscar(cidades, 'ROSARIO'), [3]));
test('busca desempata nomes iguais pela população', () => assert.deepEqual(buscar(cidades, 'bom jesus'), [2, 0]));
test('busca aceita a sigla do estado', () => assert.deepEqual(buscar(cidades, 'Bom Jesus, pi'), [0]));
test('nome que começa com o texto vem antes', () => assert.deepEqual(buscar(cidades, 'santa'), [1, 4]));
test('busca curta demais não devolve nada', () => assert.equal(buscar(cidades, 'b'), null));

test('ordenar deixa sem dado no fim nos dois sentidos', () => {
  const v = [3, null, 1, 2];
  assert.deepEqual(ordenar([0, 1, 2, 3], v, false), [2, 3, 0, 1]);
  assert.deepEqual(ordenar([0, 1, 2, 3], v, true), [0, 3, 2, 1]);
});
test('ordenar respeita o alfabeto do português', () => assert.deepEqual(ordenar([0, 1, 2], ['Zé', 'Água', 'Bom'], false), [1, 2, 0]));

test('classe inclui o limite na faixa de cima', () => assert.deepEqual([-2, -1, 0, 1].map(v => classe(v, [-1, 1])), [0, 1, 1, 2]));
test('quantil não passa do último valor', () => assert.equal(quantil([1, 2, 3], 1), 3));
test('redondos cobre o intervalo sem erro de ponto flutuante', () => assert.deepEqual(redondos(0, .3, 3), [0, .1, .2, .3]));
test('csv usa vírgula decimal, escapa aspas e deixa vazio o que falta', () =>
  assert.equal(csv(['a', 'b'], [['Olho d"Água', 1.5], ['X', null]]), '\ufeffa;b\r\n"Olho d""Água";1,5\r\n"X";'));
