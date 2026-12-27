// Impostor — cada um no seu celular. Cada tela mostra a palavra só para quem não é impostor.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js). O modo de um
// celular só fica em um-celular.html.
(() => {
  'use strict';

  const I = Impostor;
  const TEMAS = IMPOSTOR_TEMAS;
  const { TALK, play, label, secret, openCard, crowd, order, options, rules, howto } = ImpostorPieces;

  const { S, $app, h, list, ask, buzz, act, isHost, trocaBtn, resumeBox, homeForm, avatarBox, faceOf, start } = Base.game({
    game: I.definition(TEMAS),
    title: 'Impostor',
    live: ['word', 'vote', 'reveal'],
    avatar: true,
    view: (cur, online) => I.viewFor(cur.state, cur.me, cur.roster, online, TEMAS),
    results: I.results,
    own: () => ({ peek: false }), // segurando o cartão
    end: { ask: 'Encerrar a rodada? A mesa volta para a espera.', action: 'lobby' },
    box: 'card',
    home: homeView,
    rules,
    screen: (st) => ({ lobby: lobbyView, word: wordView, vote: voteView, reveal: revealView }[st.phase](st)),
    needsMe: (st) => (st.phase === 'vote' ? st.inRound && !st.myVote : st.guessing && st.result.top === st.me),
    before(st, moved) { if (moved) S.peek = false; },
    after(st, { moved }) { if (moved && st.phase === 'word') buzz(35); },
    action: (a, el, st) => (actions[a] ? actions[a](el, st) : act(a)),
  });

  // ---------- componentes ----------

  const nameOf = (st, id) => h(st.names[id]);
  /** O rosto do avatar. O fundo é igual para todo mundo: uma cor diferente pareceria pista. */
  const face = (p) => `<span class="dot">${faceOf(p)}</span>`;
  const faceIn = (st, id) => face({ id, name: st.names[id] });
  /** Quem está na rodada, na ordem de falar, sem quem saiu da sala. */
  const playing = (st) => st.order.filter((id) => !st.gone.includes(id));
  const speakers = (st) => order(playing(st).map((id) => st.names[id]), playing(st).indexOf(st.me), playing(st).map((id) => faceIn(st, id)));

  /** O cartão secreto. `mini`: numa linha só, embaixo da votação. */
  function secretCard(st, mini = false) {
    const back = mini
      ? '<span class="eye" aria-hidden="true">👁</span><b>Segure para ver sua palavra</b>'
      : '<span class="eye" aria-hidden="true">👁</span><b>Segure para ver</b><small>Solte e ela some de novo</small>';
    return `<button class="card-secret${mini ? ' mini' : ''}${S.peek ? ' open' : ''}" type="button" data-peek><div class="back">${back}</div>${secret(st.word, st.tema, st.impostorCount)}</button>`;
  }

  /** Quem pode ser o impostor. `cell` recebe o miolo pronto e devolve o botão (ou só o quadro, para quem assiste). */
  function targets(st, ids, cell) {
    const cols = ids.length > 8 ? 3 : 2;
    return `<div class="targets" style="--cols:${cols};--rows:${Math.ceil(ids.length / cols)}">${ids.map((id) => cell(id, `<span class="t-box${st.voted.includes(id) ? ' voted' : ''}">${faceIn(st, id)}<span class="t-name">${nameOf(st, id)}${st.voted.includes(id) ? '<small>já votou</small>' : ''}</span></span>`)).join('')}</div>`;
  }

  /** Os votos de cada um, do mais votado ao menos. */
  function tally(st) {
    const votes = (id) => st.result.counts[id] || 0;
    const ranked = st.order.slice().sort((a, b) => votes(b) - votes(a));
    return `<ol class="tally ${crowd(ranked.length)}">${ranked.map((id) => `<li${st.impostors.includes(id) ? ' class="imp"' : ''}>${faceIn(st, id)}<span>${nameOf(st, id)}</span><b>${votes(id)}<small> ${votes(id) === 1 ? 'voto' : 'votos'}</small></b></li>`).join('')}</ol>`;
  }

  // ---------- telas ----------

  function homeView() {
    return `
      <header class="hero">
        <p class="kicker">jogo de blefe · 3 pessoas ou mais</p>
        <h1 class="logo">Impos<span>tor</span></h1>
        <p class="tagline">Todo mundo sabe a palavra secreta. Quase todo mundo. Fale uma pista, descubra quem está blefando… ou blefe você.</p>
      </header>
      ${resumeBox()}
      ${homeForm()}
      ${avatarBox()}
      ${howto()}
      <a class="alt-mode" href="um-celular.html">Só tem um celular? <b>Jogar passando de mão em mão</b></a>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function lobbyView(st) {
    const present = st.players.filter((p) => !p.away).length;
    const missing = Math.max(0, I.MIN_PLAYERS - present);
    const host = st.players.find((p) => p.id === st.hostId);
    return `
      <section class="stage">
        <h2>Chame a turma</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="pair"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <ol class="names">${st.players.map((p) => `<li data-pessoa="${h(p.id)}">${face(p)}${h(p.name)}${p.id === st.hostId ? ' <small>organiza</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('')}</ol>
        <section class="opts">${options(st.settings, present, isHost(st))}</section>
        ${howto()}
      </section>
      <footer class="dock">${isHost(st)
        ? `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing ? `Falta${missing > 1 ? 'm' : ''} ${missing}` : 'Começar'}</button>`
        : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}</footer>`;
  }

  const LATE = 'Você entrou no meio: joga a partir da próxima rodada.';

  // Quem organiza pode ter entrado no meio da rodada: os botões dele valem mesmo só assistindo.
  function wordView(st) {
    const kicker = `Rodada ${st.rounds}`;
    const buttons = isHost(st)
      ? '<button class="btn btn-go" data-action="openVote">Todo mundo falou: votar</button>'
      : '<p class="hint center">Quem organiza abre a votação quando todo mundo tiver falado.</p>';
    if (!st.inRound) return play({ kicker, title: 'Rodada em andamento', lead: LATE, piece: speakers(st), buttons });
    const [first] = playing(st);
    return play({
      kicker,
      title: first === st.me ? 'Você começa!' : `${nameOf(st, first)} começa`,
      lead: TALK,
      piece: secretCard(st) + speakers(st),
      buttons,
    });
  }

  function voteView(st) {
    const players = playing(st);
    const kicker = `${st.voted.length} de ${players.length} votaram`;
    const close = isHost(st) ? `<button class="link" data-action="closeVote" ${st.voted.length ? '' : 'disabled'}>Encerrar a votação agora</button>` : '';
    if (!st.inRound) {
      return play({ kicker, title: 'Votação', lead: LATE, piece: targets(st, players, (id, text) => `<div class="target">${text}</div>`), buttons: close });
    }
    return play({
      kicker,
      title: 'Quem é o impostor?',
      lead: st.myVote ? `Você votou em <b>${nameOf(st, st.myVote)}</b>. Pode trocar até todo mundo votar.` : 'Toque em quem você acha que está blefando.',
      piece: targets(st, players.filter((id) => id !== st.me), (id, text) => `<button class="target" data-action="vote" data-id="${h(id)}" aria-pressed="${st.myVote === id}">${text}</button>`),
      buttons: secretCard(st, true) + close,
    });
  }

  /** O que a votação deu: o que se lê na revelação. */
  function verdict(st) {
    const r = st.result;
    const many = st.impostors.length > 1;
    const mine = r.top === st.me;
    const names = `Impostor${many ? 'es' : ''}: <b class="imp">${list(st.impostors.map((id) => nameOf(st, id)))}</b>`;
    if (r.void) return { kicker: `Rodada ${st.rounds}`, title: 'Rodada anulada', lead: `${r.why === 'impostor' ? 'O impostor saiu da sala.' : 'Ficou pouca gente na rodada.'} ${names}` };
    if (!r.caught) return { kicker: r.top ? `${nameOf(st, r.top)} era inocente` : 'Empate na votação', title: `<span class="win-imp">${many ? 'Os impostores venceram' : 'O impostor venceu'}</span>`, lead: names };
    const others = many ? ` ${names}` : '';
    if (st.guessing && mine) return { kicker: 'Pegaram você!', title: 'Última chance', lead: `Diga em voz alta qual é a palavra: se acertar, ${many ? 'os impostores vencem' : 'você vence'}.${others}` };
    const kicker = 'Pegaram!';
    const title = `${mine ? 'Você' : nameOf(st, r.top)} era impostor`;
    if (st.guessing) return { kicker, title, lead: `Mas ainda dá para virar: se chutar a palavra em voz alta e acertar, ${many ? 'os impostores vencem' : 'o impostor vence'}.${others}` };
    if (r.fled) return { kicker, title, lead: `${nameOf(st, r.top)} saiu sem chutar: venceu o grupo.${others}` };
    return { kicker, title, lead: `Se ${mine ? 'você' : nameOf(st, r.top)} acertou, ${many ? 'os impostores venceram' : 'o impostor venceu'}. Se errou, venceu o grupo.${others}` };
  }

  function revealView(st) {
    const mine = st.result.top === st.me;
    const closed = `<div class="card-secret"><div class="back"><b class="mark">?</b>${mine && st.tema ? `<p class="tema">Tema: ${label(st.tema)}</p>` : ''}</div></div>`;
    const next = isHost(st)
      ? `<button class="btn btn-go" data-action="start">Nova rodada</button>
        <div class="pair"><button class="btn btn-line" data-action="lobby">Mudar temas e opções</button>${trocaBtn('btn btn-line')}</div>`
      : `<p class="hint center">Quem organiza começa a próxima rodada.</p>${trocaBtn('btn btn-line')}`;
    const show = !mine && (st.inRound || isHost(st)) ? '<button class="btn btn-go" data-action="showWord">Mostrar a palavra</button>' : '';
    const { void: off, caught, top } = st.result;
    return play({
      ...verdict(st),
      faces: off ? '' : (caught ? [top] : st.impostors).map((id) => faceIn(st, id)).join(''),
      piece: (st.guessing ? closed : openCard(st.word, st.tema)) + (st.result.void ? '' : tally(st)),
      buttons: st.guessing ? show : next,
    });
  }

  // ---------- toques ----------

  const actions = {
    hint() {}, // vale no `change`, com o quadradinho já marcado
    temasAll() { act('settings', { temas: [] }); },
    tema(el, st) {
      const { id } = el.dataset;
      const { temas } = st.settings;
      act('settings', { temas: temas.includes(id) ? temas.filter((x) => x !== id) : [...temas, id] });
    },
    impostors(el) { act('settings', { impostors: Number(el.dataset.n) }); },
    vote(el) { act('vote', { target: el.dataset.id }); },
    async closeVote() {
      if (await ask('Encerrar a votação com os votos que já tem?', 'Encerrar')) act('closeVote');
    },
    async showWord(el, st) {
      if (await ask(`${st.names[st.result.top]} já disse o palpite? A palavra aparece para todo mundo.`, 'Mostrar')) act('showWord');
    },
  };

  document.addEventListener('change', (e) => {
    if (e.target.dataset.action === 'hint') act('settings', { hint: e.target.checked });
  });

  // segurar o cartão mostra a palavra; soltar esconde (sem redesenhar a tela toda)
  function setPeek(on) {
    S.peek = on;
    $app.querySelectorAll('[data-peek]').forEach((el) => el.classList.toggle('open', on));
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-peek]')) setPeek(true);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, (e) => {
    if (S.peek && (t !== 'pointerleave' || (e.target.matches && e.target.matches('[data-peek]')))) setPeek(false);
  }, true));
  document.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && e.target.closest && e.target.closest('[data-peek]')) setPeek(!S.peek);
  });
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-peek]')) e.preventDefault();
  });

  start();
})();
