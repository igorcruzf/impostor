// Impostor — regras. Todo mundo recebe a mesma palavra secreta, menos o impostor (ou os impostores),
// que só sabe que é impostor (e, se a mesa quiser, o tema). Cada um fala uma palavra ligada à
// secreta; depois todo mundo vota em quem acha que é o impostor. Pego, o impostor ainda pode chutar a
// palavra em voz alta: se acertar, vence mesmo assim. Quem ouve é a mesa; o jogo só mostra a palavra
// depois do chute, quando alguém toca.
//
// `definition` é a versão em sala (vendor/salas.js): um log de eventos que todo celular aplica igual;
// toda ação leva `step` e toque de fase passada é recusado. `drawWord` serve também ao modo de um
// celular só.
(function (root) {
  'use strict';

  const MIN_PLAYERS = 3;
  const RULES = 3;

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };

  /** Quantos impostores cabem na mesa: 1 até 5 pessoas, 2 até 8, 3 a partir de 9. */
  const maxImpostors = (n) => (n <= 5 ? 1 : n <= 8 ? 2 : 3);

  /**
   * Sorteia tema e palavra entre os temas escolhidos (todos, se nenhum), sem repetir as já usadas.
   * `used` é um array de chaves "tema:índice"; quando acabam as palavras, ele é esvaziado.
   * `randomInt(n)` devolve um inteiro em [0, n).
   */
  function drawWord(temas, ids, used, randomInt) {
    const pool = temas.filter((t) => !ids || !ids.length || ids.includes(t.id));
    const list = pool.length ? pool : temas;
    let free = [];
    for (const t of list) t.palavras.forEach((_, i) => !used.includes(`${t.id}:${i}`) && free.push([t.id, i]));
    if (!free.length) {
      const keys = new Set(list.map((t) => t.id));
      for (let k = used.length - 1; k >= 0; k--) if (keys.has(used[k].split(':')[0])) used.splice(k, 1);
      for (const t of list) t.palavras.forEach((_, i) => free.push([t.id, i]));
    }
    const [tema, i] = free[randomInt(free.length)];
    used.push(`${tema}:${i}`);
    return { tema, i };
  }

  /** Um número que muda quando os temas ou as palavras mudam. */
  function bankPrint(temas) {
    const s = JSON.stringify(temas.map((t) => [t.id, t.palavras]));
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 100000;
  }

  /** Pegaram um impostor, e a palavra ainda não foi mostrada: ele pode chutar. */
  const lastChance = (st) => st.phase === 'reveal' && !!st.result.caught && !st.shown;

  function definition(TEMAS) {
    const byId = (id) => TEMAS.find((t) => t.id === id);
    const next = (st, phase) => {
      st.phase = phase;
      st.step += 1;
    };
    const gone = (ctx, id) => !ctx.roster.get(id) || ctx.roster.get(id).left;
    const live = (st, ctx) => (st.round ? st.round.players.filter((id) => !gone(ctx, id)) : []);

    function resolve(st) {
      const counts = {};
      for (const t of Object.values(st.votes)) counts[t] = (counts[t] || 0) + 1;
      const max = Math.max(0, ...Object.values(counts));
      const tops = Object.keys(counts).filter((id) => counts[id] === max);
      const top = max > 0 && tops.length === 1 ? tops[0] : null;
      st.result = { counts, top, tie: tops.length > 1, caught: !!top && st.round.impostors.includes(top) };
      next(st, 'reveal');
    }
    function voidRound(st, why) {
      st.result = { void: true, why };
      next(st, 'reveal');
    }
    function showWord(st) {
      st.shown = true;
      st.step += 1;
    }
    function maybeResolve(st, ctx) {
      const voters = live(st, ctx);
      if (voters.length && voters.every((id) => st.votes[id])) resolve(st);
    }

    return {
      id: 'impostor',
      // suba RULES quando mudar o resultado de algum evento (celulares com versões diferentes
      // divergiriam). Mudar os temas ou as palavras também muda a versão, sozinho.
      version: RULES * 100000 + bankPrint(TEMAS),
      // sem maxPlayers: entra quem quiser

      setup() {
        return { phase: 'lobby', step: 0, settings: { temas: [], impostors: 1, hint: true }, used: [], round: null, votes: {}, result: null, shown: false, rounds: 0 };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        const hostId = () => ctx.roster.host()?.id;
        switch (ev.type) {
          case '$join':
          case '$rename':
          case '$back':
          case '$away':
            return;
          case '$leave': {
            const id = d.player;
            if (!st.round || !st.round.players.includes(id)) return;
            if (lastChance(st) && st.result.top === id) {
              st.result.fled = true; // saiu sem chutar
              return showWord(st);
            }
            delete st.votes[id];
            for (const [v, t] of Object.entries(st.votes)) if (t === id) delete st.votes[v];
            if (st.phase !== 'word' && st.phase !== 'vote') return;
            if (st.round.impostors.includes(id)) return voidRound(st, 'impostor');
            if (live(st, ctx).length < MIN_PLAYERS) return voidRound(st, 'poucos');
            if (st.phase === 'vote') maybeResolve(st, ctx);
            return;
          }
        }
        if (d.step !== st.step) fail('Essa fase já passou.');
        const inRound = st.round && st.round.players.includes(pid);
        switch (ev.type) {
          case 'settings': {
            if (pid !== hostId()) fail('Só quem organiza muda as opções.');
            if (st.phase !== 'lobby' && st.phase !== 'reveal') fail('Agora não.');
            if (d.temas !== undefined) {
              if (!Array.isArray(d.temas) || !d.temas.every((id) => byId(id))) fail('Tema inválido.');
              st.settings.temas = [...new Set(d.temas)];
            }
            if (d.impostors !== undefined) {
              if (![1, 2, 3].includes(d.impostors)) fail('Escolha de 1 a 3 impostores.');
              st.settings.impostors = d.impostors;
            }
            if (d.hint !== undefined) st.settings.hint = !!d.hint;
            return;
          }
          case 'start': {
            if (pid !== hostId()) fail('Só quem organiza começa a rodada.');
            if (st.phase !== 'lobby' && st.phase !== 'reveal') fail('A rodada já começou.');
            if (lastChance(st)) fail('Espere o impostor chutar a palavra.');
            const players = ctx.roster.present().map((p) => p.id);
            if (players.length < MIN_PLAYERS) fail(`Precisa de pelo menos ${MIN_PLAYERS} pessoas.`);
            const k = Math.min(st.settings.impostors, maxImpostors(players.length));
            const w = drawWord(TEMAS, st.settings.temas, st.used, ctx.randomInt);
            const impostors = ctx.shuffle(players.slice()).slice(0, k);
            const crew = players.filter((id) => !impostors.includes(id));
            const starter = crew[ctx.randomInt(crew.length)];
            const s = players.indexOf(starter);
            st.round = { tema: w.tema, i: w.i, players, impostors, starter, order: [...players.slice(s), ...players.slice(0, s)], hint: st.settings.hint };
            st.votes = {};
            st.result = null;
            st.shown = false;
            st.rounds += 1;
            return next(st, 'word');
          }
          case 'openVote': {
            if (st.phase !== 'word') fail('Agora não.');
            if (pid !== hostId()) fail('Quem organiza abre a votação.');
            return next(st, 'vote');
          }
          case 'vote': {
            if (st.phase !== 'vote') fail('A votação não está aberta.');
            if (!inRound) fail('Você não está nesta rodada.');
            const t = d.target;
            if (!st.round.players.includes(t) || gone(ctx, t)) fail('Vote em alguém da rodada.');
            if (t === pid) fail('Não dá para votar em você mesmo.');
            st.votes[pid] = t;
            return maybeResolve(st, ctx);
          }
          case 'closeVote': {
            if (st.phase !== 'vote') fail('Agora não.');
            if (pid !== hostId()) fail('Quem organiza encerra a votação.');
            if (!Object.keys(st.votes).length) fail('Ninguém votou ainda.');
            return resolve(st);
          }
          case 'showWord': {
            if (!lastChance(st)) fail('Agora não.');
            if (pid === st.result.top) fail('Quem foi pego só chuta: outra pessoa mostra a palavra.');
            if (!inRound && pid !== hostId()) fail('Você não está nesta rodada.');
            return showWord(st);
          }
          case 'lobby': {
            if (pid !== hostId()) fail('Só quem organiza.');
            if (st.phase === 'lobby') fail('Agora não.');
            st.round = null;
            st.votes = {};
            st.result = null;
            st.shown = false;
            return next(st, 'lobby');
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  /**
   * Não pegaram: vencem os impostores. Pegaram: vence o grupo, quando a palavra aparece. O último palpite é falado e quem julga é
   * a mesa, então, se o impostor pego acertou, só ela sabe: aqui fica como vitória do grupo.
   */
  function results(st) {
    if (st.phase !== 'reveal' || st.result.void || lastChance(st)) return null;
    const { players, impostors } = st.round;
    return { by: Object.fromEntries(players.map((id) => [id, impostors.includes(id) === !st.result.caught ? 'won' : 'lost'])) };
  }

  /**
   * O que cada celular vê: a palavra (ou que é impostor); votos e impostores só na revelação. Enquanto o impostor
   * pego pode chutar, a palavra continua só com o grupo.
   */
  function viewFor(st, pid, roster, isOnline, TEMAS) {
    const host = roster.host();
    const r = st.round;
    const reveal = st.phase === 'reveal';
    const guessing = lastChance(st);
    const open = reveal && !guessing;
    const mine = r && r.players.includes(pid);
    const isImp = !!(mine && r.impostors.includes(pid));
    const tema = r ? TEMAS.find((t) => t.id === r.tema) : null;
    return {
      me: pid,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
      players: roster.active().map((p) => ({ id: p.id, name: p.name, away: p.away, online: isOnline(p.id) })),
      names: Object.fromEntries((r ? r.players : []).map((id) => [id, roster.get(id) ? roster.get(id).name : 'Alguém'])),
      settings: st.settings,
      rounds: st.rounds,
      inRound: !!mine,
      word: r && ((mine && !isImp) || open) ? tema.palavras[r.i] : null,
      tema: r && ((mine && (!isImp || r.hint)) || open) ? { id: tema.id, nome: tema.nome, emoji: tema.emoji } : null,
      impostorCount: r ? r.impostors.length : 0,
      order: r ? r.order : [],
      gone: r ? r.players.filter((id) => !roster.get(id) || roster.get(id).left) : [],
      voted: Object.keys(st.votes),
      myVote: st.votes[pid] || null,
      impostors: reveal && r ? r.impostors : null,
      result: reveal ? st.result : null,
      guessing,
    };
  }

  const api = { definition, results, viewFor, drawWord, maxImpostors, MIN_PLAYERS, GameError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Impostor = api;
})(typeof window !== 'undefined' ? window : globalThis);
