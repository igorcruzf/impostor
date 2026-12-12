// Impostor: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const Salas = require('../vendor/salas.js');
const I = require('../game.js');
const TEMAS = require('../palavras.js');

const GAME = I.definition(TEMAS);

function table(names) {
  const events = [];
  let ts = 0;
  let seq = 0;
  const push = (type, by, data) => {
    const ev = { id: `ev${String(++seq).padStart(4, '0')}`, ts: ++ts, by, type, data };
    events.push(ev);
    const d = Salas.derive(GAME, events);
    if (d.rejected.has(ev.id)) {
      events.pop();
      throw new Error(d.rejected.get(ev.id));
    }
    return d;
  };
  const ids = names.map((n) => n.toLowerCase());
  push('$create', ids[0], {});
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  const t = {
    ids,
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, ...data }),
    get d() { return Salas.derive(GAME, events); },
    get st() { return t.d.state; },
    view: (pid) => I.viewFor(t.st, pid, t.d.roster, () => true, TEMAS),
  };
  return t;
}

test('palavra para o grupo, impostor não vê; dica de tema opcional', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
  t.act('ana', 'start');
  const imp = t.st.round.impostors;
  assert.equal(imp.length, 1);
  const crew = t.ids.filter((id) => !imp.includes(id));
  const word = t.view(crew[0]).word;
  assert.ok(word);
  for (const id of crew) assert.equal(t.view(id).word, word);
  assert.equal(t.view(imp[0]).word, null);
  assert.equal(t.view(imp[0]).role, 'impostor');
  assert.ok(t.view(imp[0]).tema, 'dica de tema ligada por padrão');
  assert.ok(crew.includes(t.st.round.starter), 'quem começa não é o impostor');
  assert.equal(t.view(crew[0]).impostors, null);
});

test('votação pega o impostor; chute certo vira o jogo', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  const crew = t.ids.filter((id) => id !== imp);
  assert.throws(() => t.act(crew[0], 'vote', { target: imp }), /não está aberta/);
  t.act('ana', 'openVote');
  assert.throws(() => t.act(crew[0], 'vote', { target: crew[0] }), /você mesmo/);
  for (const id of crew) t.act(id, 'vote', { target: imp });
  assert.equal(t.view(crew[0]).votes, null, 'votos escondidos até todos votarem');
  t.act(imp, 'vote', { target: crew[0] });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.result.caught, true);
  assert.equal(t.view(crew[0]).outcome, null, 'impostor ainda pode chutar');
  assert.throws(() => t.act(crew[0], 'guess', { text: 'x' }), /impostor que foi pego/);
  const word = TEMAS.find((x) => x.id === t.st.round.tema).palavras[t.st.round.i];
  t.act(imp, 'guess', { text: word.toUpperCase() });
  assert.equal(t.view(crew[0]).outcome, 'impostor');
});

test('empate não pega ninguém; quem organiza encerra; temas e quantidade', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'settings', { temas: ['animais'], impostors: 2, hint: false });
  t.act('ana', 'start');
  assert.equal(t.st.round.tema, 'animais');
  assert.equal(t.st.round.impostors.length, 2);
  assert.equal(t.view(t.st.round.impostors[0]).tema, null, 'sem dica');
  t.act('ana', 'openVote');
  const [a, b] = t.ids.filter((id) => id !== 'ana' && id !== 'bia');
  t.act('ana', 'vote', { target: a });
  t.act('bia', 'vote', { target: b });
  t.act('ana', 'closeVote');
  assert.equal(t.st.result.top, null);
  assert.equal(t.st.result.tie, true);
  assert.equal(t.view('bia').outcome, 'impostor');
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'word');
});

test('impostor sai: rodada anulada; menos de 3: anulada; palavras não repetem', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  t.act(imp, '$leave', { player: imp });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.view('ana' === imp ? 'bia' : 'ana').outcome, 'nula');

  const used = [];
  const seen = new Set();
  const tiny = [{ id: 'x', palavras: ['a', 'b', 'c'] }];
  for (let k = 0; k < 3; k++) seen.add(I.drawWord(tiny, [], used, (n) => n - 1).i);
  assert.equal(seen.size, 3);
  assert.equal(I.drawWord(tiny, [], used, () => 0).tema, 'x', 'recomeça quando acaba');
});

test('chute sem acento e sem artigo vale', () => {
  assert.equal(I.norm('O Pão de Queijo'), I.norm('pao queijo'));
  assert.equal(I.maxImpostors(4), 1);
  assert.equal(I.maxImpostors(7), 2);
});

test('impostor pego que sai ou não chuta: grupo vence, nova rodada só depois', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  const crew = t.ids.filter((id) => id !== imp);
  t.act('ana', 'openVote');
  for (const id of t.ids) t.act(id, 'vote', { target: id === imp ? crew[0] : imp });
  assert.throws(() => t.act('ana', 'start'), /Espere o impostor/);
  if (imp === 'ana') {
    t.act('ana', 'giveUp');
  } else {
    assert.throws(() => t.act(crew[1] === 'ana' ? crew[2] : crew[1], 'giveUp'), /organiza/);
    t.act(imp, '$leave', { player: imp });
  }
  assert.equal(t.view(crew[0]).outcome, 'grupo');
  assert.ok(t.view(crew[0]).word, 'palavra aparece no fim');
  t.act(t.d.roster.host().id, 'start');
  assert.equal(t.st.phase, 'word');
});

test('alguém do grupo sai na votação: some da lista e a votação fecha sem ele', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  const crew = t.ids.filter((id) => id !== imp && id !== 'ana');
  t.act('ana', 'openVote');
  const leaver = crew[0];
  const rest = t.ids.filter((id) => id !== leaver);
  for (const id of rest.slice(0, -1)) t.act(id, 'vote', { target: id === imp ? 'ana' : imp });
  t.act(leaver, '$leave', { player: leaver });
  assert.deepEqual(t.view('ana').gone, [leaver]);
  assert.equal(t.st.phase, 'vote');
  const last = rest[rest.length - 1];
  assert.throws(() => t.act(last, 'vote', { target: leaver }), /alguém da rodada/);
  t.act(last, 'vote', { target: last === imp ? 'ana' : imp });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.result.caught, true);
});

test('dois impostores: pegar um basta para ele chutar; outro segue escondido até a revelação', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio', 'Gil']);
  t.act('ana', 'settings', { impostors: 2 });
  t.act('ana', 'start');
  const [i1, i2] = t.st.round.impostors;
  assert.equal(t.view(i1).impostorCount, 2);
  assert.equal(t.view(i1).word, null);
  assert.equal(t.view(i2).word, null);
  t.act('ana', 'openVote');
  for (const id of t.ids) t.act(id, 'vote', { target: id === i1 ? i2 : i1 });
  assert.equal(t.st.result.top, i1);
  assert.deepEqual(t.view('ana').impostors.slice().sort(), [i1, i2].sort());
  t.act(i1, 'guess', { text: 'nada a ver' });
  assert.equal(t.view('ana').outcome, 'grupo');
});

test('versão acompanha as palavras', () => {
  const a = I.versionOf(TEMAS);
  const b = I.versionOf([{ ...TEMAS[0], palavras: [...TEMAS[0].palavras, 'Extra'] }, ...TEMAS.slice(1)]);
  assert.notEqual(a, b);
  assert.equal(GAME.version, a);
});
