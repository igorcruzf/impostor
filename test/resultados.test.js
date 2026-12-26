// Como a partida acabou, para o perfil de cada pessoa (a opção `results` do base.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const end = (caught, more) => ({ phase: 'reveal', shown: true, round: { players: ['a', 'b', 'c'], impostors: ['b'] }, result: { caught, top: 'b' }, ...more });

test('pegaram, vence o grupo; escapou, vence o impostor', () => {
  assert.deepEqual(G.results(end(true)), { by: { a: 'won', b: 'lost', c: 'won' } });
  assert.deepEqual(G.results(end(false, { shown: false })), { by: { a: 'lost', b: 'won', c: 'lost' } });
  assert.deepEqual(G.results(end(true, { shown: false })), null);
  assert.deepEqual(G.results(end(false, { result: { void: true } })), null);
  assert.deepEqual(G.results(end(false, { phase: 'vote', result: null })), null);
});
