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
    get word() { return TEMAS.find((x) => x.id === t.st.round.tema).palavras[t.st.round.i]; },
  };
  return t;
}

/** Uma rodada em que a mesa inteira vota no primeiro impostor. */
function caught(names, settings) {
  const t = table(names);
  if (settings) t.act('ana', 'settings', settings);
  t.act('ana', 'start');
  const [imp] = t.st.round.impostors;
  const crew = t.ids.filter((id) => !t.st.round.impostors.includes(id));
  t.act('ana', 'openVote');
  for (const id of t.ids) t.act(id, 'vote', { target: id === imp ? crew[0] : imp });
  return Object.assign(t, { imp, crew });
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
  assert.ok(t.view(imp[0]).tema, 'dica de tema ligada por padrão');
  assert.ok(crew.includes(t.st.round.starter), 'quem começa não é o impostor');
  assert.equal(t.view(crew[0]).impostors, null);
});

test('votação pega o impostor: a palavra só chega a ele quando alguém mostra', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  const crew = t.ids.filter((id) => id !== imp);
  assert.throws(() => t.act(crew[0], 'vote', { target: imp }), /não está aberta/);
  t.act('ana', 'openVote');
  assert.throws(() => t.act(crew[0], 'vote', { target: crew[0] }), /você mesmo/);
  for (const id of crew) t.act(id, 'vote', { target: imp });
  assert.equal(t.view(crew[0]).result, null, 'votos escondidos até todos votarem');
  assert.throws(() => t.act(crew[0], 'showWord'), /Agora não/);
  t.act(imp, 'vote', { target: crew[0] });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.result.caught, true);

  assert.equal(t.view(imp).guessing, true);
  assert.equal(t.view(imp).word, null, 'ele ainda vai chutar');
  assert.ok(t.view(imp).tema, 'o tema ele já sabia');
  assert.equal(t.view(crew[0]).word, t.word);
  assert.throws(() => t.act('ana', 'start'), /Espere o impostor/);
  assert.throws(() => t.act(imp, 'showWord'), /outra pessoa/);

  const { step } = t.st;
  t.act(crew[1], 'showWord');
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.step, step + 1);
  for (const id of t.ids) {
    assert.equal(t.view(id).guessing, false);
    assert.equal(t.view(id).word, t.word);
  }
  assert.throws(() => t.act(crew[2], 'showWord', { step }), /já passou/, 'dois tocaram ao mesmo tempo');
  assert.throws(() => t.act(crew[2], 'showWord'), /Agora não/);
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'word');
  assert.equal(t.st.shown, false);
});

test('sem a dica, o impostor pego também não recebe o tema até a palavra aparecer', () => {
  const t = caught(['Ana', 'Bia', 'Caio', 'Duda'], { hint: false });
  assert.equal(t.view(t.imp).tema, null);
  t.act(t.crew[0], 'showWord');
  assert.equal(t.view(t.imp).tema.id, t.st.round.tema);
});

test('quem só assiste não recebe nem mostra a palavra, a não ser que organize', () => {
  const t = caught(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('zoe', '$join', { name: 'Zoe' });
  assert.equal(t.view('zoe').word, null);
  assert.equal(t.view('zoe').tema, null);
  assert.throws(() => t.act('zoe', 'showWord'), /não está nesta rodada/);
  t.act('ana', '$host', { player: 'zoe' });
  t.act('zoe', 'showWord');
  assert.equal(t.view('zoe').word, t.word);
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
  assert.equal(t.st.result.caught, false);
  for (const id of t.ids) assert.equal(t.view(id).word, t.word, 'sem chute, a palavra aparece na hora');
  assert.throws(() => t.act('bia', 'showWord'), /Agora não/);
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'word');
});

test('impostor sai: rodada anulada; menos de 3: anulada; palavras não repetem', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const imp = t.st.round.impostors[0];
  t.act(imp, '$leave', { player: imp });
  assert.equal(t.st.phase, 'reveal');
  const other = imp === 'ana' ? 'bia' : 'ana';
  assert.equal(t.view(other).result.void, true);
  assert.equal(t.view(other).guessing, false);
  assert.equal(t.view(other).word, t.word);

  const used = [];
  const seen = new Set();
  const tiny = [{ id: 'x', palavras: ['a', 'b', 'c'] }];
  for (let k = 0; k < 3; k++) seen.add(I.drawWord(tiny, [], used, (n) => n - 1).i);
  assert.equal(seen.size, 3);
  assert.equal(I.drawWord(tiny, [], used, () => 0).tema, 'x', 'recomeça quando acaba');
});

test('quantos impostores cabem na mesa', () => {
  assert.equal(I.maxImpostors(4), 1);
  assert.equal(I.maxImpostors(7), 2);
});

test('impostor pego sai antes de a palavra aparecer: ela aparece na hora', () => {
  const t = caught(['Ana', 'Bia', 'Caio', 'Duda']);
  const { step } = t.st;
  t.act(t.imp, '$leave', { player: t.imp });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.step, step + 1, 'quem estava para mostrar vê que a partida andou');
  assert.equal(t.view(t.crew[0]).guessing, false);
  assert.equal(t.view(t.crew[0]).word, t.word);
  assert.equal(t.view(t.crew[0]).result.fled, true, 'a tela conta que saiu sem chutar');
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

test('dois impostores: pegar um basta; o outro também espera a palavra, e pode mostrar', () => {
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
  assert.equal(t.view(i2).word, null, 'poderia soprar para o outro');
  t.act(i2, 'showWord');
  assert.equal(t.view(i1).word, t.word);
});

test('quem organiza encerra a rodada em qualquer fase, e a mesa volta para a espera', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  const back = () => {
    assert.throws(() => t.act('bia', 'lobby'), /organiza/);
    t.act('ana', 'lobby');
    assert.equal(t.st.phase, 'lobby');
    assert.equal(t.st.round, null);
    assert.equal(t.view('bia').word, null);
  };
  assert.throws(() => t.act('ana', 'lobby'), /Agora não/);
  t.act('ana', 'start');
  back();
  t.act('ana', 'start');
  t.act('ana', 'openVote');
  t.act('bia', 'vote', { target: 'caio' });
  back();
  t.act('ana', 'start');
  t.act('ana', 'openVote');
  const [imp] = t.st.round.impostors;
  for (const id of t.ids) t.act(id, 'vote', { target: id === imp ? t.ids.find((x) => x !== imp) : imp });
  assert.equal(t.view('ana').guessing, true);
  back();
  t.act('ana', 'start');
  assert.deepEqual(t.st.votes, {});
});

test('mudar os temas ou as palavras muda a versão do jogo', () => {
  const version = (temas) => I.definition(temas).version;
  assert.equal(version(TEMAS), version(structuredClone(TEMAS)));
  assert.notEqual(version(TEMAS), version([{ ...TEMAS[0], palavras: [...TEMAS[0].palavras, 'Extra'] }, ...TEMAS.slice(1)]));
  assert.notEqual(version(TEMAS), version(TEMAS.slice(1)));
});
