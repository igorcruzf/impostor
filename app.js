// Impostor — cada um no seu celular. A sala é compartilhada (vendor/salas.js); cada tela mostra a
// palavra só para quem não é impostor. O modo de um celular só fica em um-celular.html.
(() => {
  'use strict';

  const I = Impostor;
  const TEMAS = IMPOSTOR_TEMAS;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);

  const S = {
    room: null,
    state: null,
    joining: null,
    claim: null,
    drafts: { name: localStorage.getItem('impostor:nome') || '', code: (params.get('sala') || '').toUpperCase().slice(0, 4), guess: '' },
    homeMode: params.get('sala') ? 'join' : 'create',
    homeError: '',
    screenKey: '',
    peopleOpen: false,
    peek: false,
  };

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  const phaseKey = () => (S.state ? S.state.step : null);
  // Confirmação dentro da página: o confirm() nativo é bloqueado em alguns navegadores embutidos
  // (link aberto dentro de outro app) e a pergunta some sem a pessoa conseguir responder.
  // A resposta só vale para o momento da pergunta: se a partida andou enquanto a caixa estava
  // aberta, o "Sim" não faz nada (a ação sairia carimbada com a fase nova).
  // anyPhase: perguntas que não dependem da fase (sair, tirar alguém, coisas só deste celular).
  function ask(message, okLabel = 'Sim', { anyPhase = false } = {}) {
    const at = phaseKey();
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (typeof d.showModal !== 'function') return resolve(confirm(message)); // navegador sem <dialog>
      d.className = 'ask-dialog';
      d.innerHTML = '<p class="ask-msg"></p><div class="ask-actions"><button class="btn btn-line" type="button" value="no">Cancelar</button><button class="btn btn-go" type="button" value="yes"></button></div>';
      d.querySelector('.ask-msg').textContent = message;
      d.querySelector('[value=yes]').textContent = okLabel;
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) return d.close(b.value);
        const r = d.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) d.close('no'); // tocou fora da caixa
      });
      d.addEventListener('close', () => {
        d.remove();
        const yes = d.returnValue === 'yes';
        const moved = !anyPhase && phaseKey() !== at;
        if (yes && moved) toast('A partida andou enquanto você decidia. Confira e tente de novo.');
        resolve(yes && !moved);
      });
      document.body.append(d);
      d.showModal();
      d.querySelector('[value=no]').focus(); // Enter sem querer não confirma nada destrutivo
    });
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }
  const basePath = location.pathname.replace(/index\.html$/, '');
  const passaBtn = (id) => (window.Mesa ? Mesa.botaoPassa(id, 'kick-btn') : ''); // "Passar a organização", só para quem organiza
  const trocaBtn = (cls) => (window.Mesa ? Mesa.botao(cls) : ''); // "Trocar de jogo"
  const inviteUrl = (code) => `${location.origin}${basePath}?sala=${code}`;

  function act(type, data) {
    if (!S.room) return false;
    try {
      S.room.act(type, { step: S.state ? S.state.step : 0, ...data });
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }

  // ---------- sala ----------

  const GAME = I.definition(TEMAS);
  const RESUME_MS = 12 * 60 * 60 * 1000;

  function roomOptions() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return {};
    const opts = {};
    if (params.get('brokers')) opts.brokers = params.get('brokers').split(',');
    if (params.get('away')) opts.awayAfterMs = Number(params.get('away')) * 1000;
    return opts;
  }

  function openRoom(code, joining) {
    closeRoom();
    const room = new Salas.Room(GAME, code, roomOptions());
    S.room = room;
    S.joining = joining || null;
    room.subscribe(onRoomChange);
    if (window.Mesa) Mesa.conecta(GAME.id, room, { convite: inviteUrl(room.code) });
    room.start().catch((e) => {
      if (S.room === room) goHome('', e.message);
    });
    const keep = ['brokers', 'away'].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join('');
    history.replaceState(null, '', `${basePath}?sala=${room.code}${keep}`);
    onRoomChange();
    return room;
  }
  function closeRoom() {
    if (window.Mesa) Mesa.desconecta();
    if (S.room) S.room.close();
    Object.assign(S, { room: null, state: null, joining: null, claim: null, peopleOpen: false });
  }
  function goHome(code, error) {
    closeRoom();
    S.homeMode = code ? 'join' : 'create';
    S.drafts.code = code || '';
    S.homeError = error || '';
    history.replaceState(null, '', basePath);
    render();
  }
  function onRoomChange() {
    const room = S.room;
    if (!room || S.creating) return;
    const cur = room.current;
    if (!cur.player && S.joining) {
      if (cur.found === 'found') {
        const { name } = S.joining;
        S.joining = null;
        try {
          room.join(name);
          return;
        } catch (e) {
          if (e.code === 'name_taken' && e.player) S.claim = e.player;
          else return goHome(room.code, e.message);
        }
      } else if (cur.found === 'missing') {
        return goHome(room.code, 'Sala não encontrada. Confira o código.');
      }
    } else if (!cur.player && cur.removed) {
      return goHome('', cur.removed === 'kicked' ? 'A mesa votou para tirar você desta sala.' : 'Você saiu desta sala em outro aparelho.');
    } else if (!cur.player && !S.claim && cur.found === 'found') {
      return goHome(room.code, room.playerId ? 'Você não está mais nessa sala. Entre de novo.' : '');
    } else if (!cur.player && !S.claim && cur.found === 'missing') {
      return goHome('', 'Essa sala não existe mais. Crie uma nova.');
    }
    S.state = cur.player && cur.state ? { ...I.viewFor(cur.state, cur.me, cur.roster, (id) => room.isOnline(id), TEMAS), code: room.code } : null;
    render();
  }
  function createRoom(name, code = Salas.newCode()) {
    const room = openRoom(code);
    S.creating = true;
    try {
      room.create(name, {});
    } finally {
      S.creating = false;
    }
    onRoomChange();
  }
  function lastRoom() {
    const r = Salas.recentRooms(GAME.id)[0];
    return r && r.playerId && Date.now() - r.at < RESUME_MS ? r : null;
  }

  // ---------- componentes ----------

  const nameOf = (st, id) => h(st.names[id] || (st.players.find((p) => p.id === id) || {}).name || 'Alguém');
  const isHost = (st) => st.me === st.hostId;

  function settingsBlock(st) {
    const s = st.settings;
    const n = st.players.filter((p) => !p.away).length;
    const max = I.maxImpostors(Math.max(n, I.MIN_PLAYERS));
    const edit = isHost(st);
    const dis = edit ? '' : 'disabled';
    return `
      <section class="opts">
        <p class="label">Temas</p>
        <div class="chips">
          <button class="chip${s.temas.length ? '' : ' on'}" data-action="temasAll" ${dis}>Todos</button>
          ${TEMAS.map((t) => `<button class="chip${s.temas.includes(t.id) ? ' on' : ''}" data-action="tema" data-tema="${t.id}" ${dis}>${t.emoji} ${h(t.nome)}</button>`).join('')}
        </div>
        <p class="label">Impostores</p>
        <div class="chips">${[1, 2, 3].map((k) => `<button class="chip${s.impostors === k ? ' on' : ''}" data-action="impostors" data-k="${k}" ${edit && k <= max ? '' : 'disabled'}>${k}</button>`).join('')}</div>
        ${s.impostors > max ? `<p class="hint small">Com ${n} pessoas, vai ${max === 1 ? '1 impostor' : `${max} impostores`}.</p>` : ''}
        <label class="switch"><input type="checkbox" data-action="hint" ${s.hint ? 'checked' : ''} ${dis}><span>Impostor sabe o tema</span></label>
        ${edit ? '' : '<p class="hint small">Quem organiza escolhe as opções.</p>'}
      </section>`;
  }

  function secretCard(st) {
    const imp = st.role === 'impostor';
    const inside = imp
      ? `<p class="kicker">Você é</p><p class="secret imp">IMPOSTOR</p>${st.tema ? `<p class="tema">Tema: ${st.tema.emoji} ${h(st.tema.nome)}</p>` : '<p class="tema">Sem dica de tema</p>'}${st.impostorCount > 1 ? `<p class="tema">Tem ${st.impostorCount} impostores nesta rodada</p>` : ''}`
      : `<p class="kicker">A palavra é</p><p class="secret">${h(st.word)}</p><p class="tema">${st.tema.emoji} ${h(st.tema.nome)}</p>`;
    return `
      <button class="card-secret${S.peek ? ' open' : ''}${imp ? ' is-imp' : ''}" data-peek aria-label="Segure para ver sua palavra">
        <div class="back"><span class="eye" aria-hidden="true">👁</span><b>Segure para ver</b><small>Solte e ela some de novo</small></div>
        <div class="front">${inside}</div>
      </button>`;
  }

  // ---------- telas ----------

  function resumeView() {
    const r = lastRoom();
    if (!r) return '';
    return `<div class="card resume"><p>Você estava na sala <b>${h(r.code)}</b>${r.name ? ` como <b>${h(r.name)}</b>` : ''}.</p><button class="btn btn-go" data-action="resume" data-code="${h(r.code)}">Voltar para a sala</button></div>`;
  }

  function howto() {
    return `
      <details class="howto">
        <summary>Como se joga</summary>
        <ol>
          <li>Todo mundo recebe a mesma palavra secreta. Menos o <b>impostor</b>: ele só sabe que é impostor (e, se quiserem, o tema).</li>
          <li>Na ordem que aparece, cada um fala <b>uma palavra</b> ligada à secreta. Nem óbvia demais (o impostor descobre), nem estranha demais (vão achar que é você).</li>
          <li>O impostor finge que sabe e tenta descobrir a palavra pelas pistas dos outros. Dá para fazer mais de uma volta.</li>
          <li>Votação: todo mundo aponta quem acha que é o impostor. O mais votado é revelado.</li>
          <li>Pegaram o impostor? Ele ainda pode chutar a palavra: se acertar, vence mesmo assim. Não pegaram? Impostor vence.</li>
        </ol>
      </details>`;
  }

  function homeView() {
    const d = S.drafts;
    const join = S.homeMode === 'join';
    return `
      <header class="hero">
        <p class="kicker">jogo de blefe · de 3 a 20 pessoas</p>
        <h1 class="logo">Impos<span>tor</span></h1>
        <p class="tagline">Todo mundo sabe a palavra secreta. Quase todo mundo. Fale uma pista, descubra quem está blefando… ou blefe você.</p>
      </header>
      ${resumeView()}
      <form class="card" data-form="home" novalidate>
        <label class="field"><span>Seu nome</span><input class="input" data-draft="name" maxlength="16" autocomplete="nickname" placeholder="Como te chamam?" value="${h(d.name)}"></label>
        ${join ? `<label class="field"><span>Código da sala</span><input class="input input-code" data-draft="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${h(d.code)}"></label>` : ''}
        ${S.homeError ? `<p class="err" role="alert">${h(S.homeError)}</p>` : ''}
        <button class="btn btn-go" type="submit">${join ? 'Entrar na sala' : 'Criar sala'}</button>
        <button class="btn btn-line" type="button" data-action="mode" data-mode="${join ? 'create' : 'join'}">${join ? 'Criar uma sala nova' : 'Entrar com código'}</button>
      </form>
      <a class="alt-mode" href="um-celular.html">Só tem um celular? <b>Jogar passando de mão em mão</b></a>
      ${howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function claimView() {
    const p = S.claim;
    return `
      <section class="stage">
        <h2>Já tem ${h(p.name)} nessa sala</h2>
        <p class="hint">É você em outro celular (ou abriu o site de novo)? Dá para continuar de onde parou.</p>
        <button class="btn btn-go" data-action="claim">Sou eu, continuar como ${h(p.name)}</button>
        <button class="btn btn-line" data-action="claimCancel">Não sou eu, usar outro nome</button>
      </section>`;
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
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <ol class="names">${st.players.map((p) => `<li>${h(p.name)}${p.id === st.hostId ? ' <small>organiza</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('')}</ol>
        ${settingsBlock(st)}
        ${isHost(st)
          ? `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing ? `Falta${missing > 1 ? 'm' : ''} ${missing}` : 'Começar'}</button>`
          : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}
        ${howto()}
      </section>`;
  }

  function orderList(st) {
    return `<ol class="order">${st.order.map((id, i) => `<li class="${id === st.me ? 'me' : ''}"><i>${i + 1}</i>${nameOf(st, id)}${i === 0 ? ' <small>começa</small>' : ''}</li>`).join('')}</ol>`;
  }

  function wordView(st) {
    // Quem organiza pode ter entrado no meio da rodada: os botões dele valem mesmo só assistindo.
    const abreVoto = isHost(st) ? '<button class="btn btn-go" data-action="openVote">Todo mundo falou: votar</button>' : '<p class="hint center">Quem organiza abre a votação quando todo mundo tiver falado.</p>';
    if (!st.inRound) return `<section class="stage"><h2>Rodada em andamento</h2><p class="hint">Você entrou no meio: joga a partir da próxima rodada.</p>${orderList(st)}${abreVoto}</section>`;
    return `
      <section class="stage">
        <p class="kicker">Rodada ${st.rounds}</p>
        ${secretCard(st)}
        <p class="hint">${st.starter === st.me ? '<b>Você começa!</b> ' : `<b>${nameOf(st, st.starter)}</b> começa. `}Cada um fala <b>uma palavra</b> ligada à secreta, na ordem. Pode dar mais de uma volta.</p>
        ${orderList(st)}
        ${abreVoto}
      </section>`;
  }

  function voteView(st) {
    const players = st.order.filter((id) => !st.gone.includes(id));
    const total = players.length;
    const fechaVoto = isHost(st) ? `<button class="link" data-action="closeVote" ${st.voted.length ? '' : 'disabled'}>Encerrar a votação agora</button>` : '';
    if (!st.inRound) return `<section class="stage"><h2>Votação</h2><p class="hint">${st.voted.length} de ${total} votaram.</p>${fechaVoto}</section>`;
    return `
      <section class="stage">
        <h2>Quem é o impostor?</h2>
        <p class="hint">${st.myVote ? `Você votou em <b>${nameOf(st, st.myVote)}</b>. Pode trocar até todo mundo votar.` : 'Toque em quem você acha que está blefando.'}</p>
        <div class="targets">${players.filter((id) => id !== st.me).map((id) => `<button class="target${st.myVote === id ? ' on' : ''}" data-action="vote" data-id="${h(id)}">${nameOf(st, id)}${st.voted.includes(id) ? '<small>já votou</small>' : ''}</button>`).join('')}</div>
        <p class="status">${st.voted.length} de ${total} votaram</p>
        ${fechaVoto}
        <details class="peek-again"><summary>Ver minha palavra de novo</summary>${secretCard(st)}</details>
      </section>`;
  }

  function revealView(st) {
    const r = st.result;
    const imps = st.impostors || [];
    const word = st.word ? `<div class="word-reveal"><small>A palavra era</small><b>${h(st.word)}</b><span>${st.tema ? `${st.tema.emoji} ${h(st.tema.nome)}` : ''}</span></div>` : '';
    let head;
    if (r.void) {
      head = `<h2>Rodada anulada</h2><p class="hint">${r.why === 'impostor' ? 'O impostor saiu da sala.' : 'Ficou pouca gente na rodada.'}</p>`;
    } else if (!r.caught) {
      head = `<p class="kicker">${r.top ? `${nameOf(st, r.top)} era inocente` : 'Empate na votação'}</p><h2 class="win-imp">${imps.length > 1 ? 'Os impostores venceram' : 'O impostor venceu'}</h2>`;
    } else if (!st.guess) {
      head = `<p class="kicker">Pegaram!</p><h2>${nameOf(st, r.top)} era impostor</h2><p class="hint">Mas ainda dá para virar: se ${st.me === r.top ? 'você acertar' : 'acertar'} a palavra, o impostor vence.</p>`;
    } else {
      head = st.guess.gaveUp
        ? `<p class="kicker">${nameOf(st, r.top)} era impostor e não chutou</p><h2 class="win-group">O grupo venceu</h2>`
        : `<p class="kicker">${nameOf(st, r.top)} chutou “${h(st.guess.text)}”</p><h2 class="${st.guess.right ? 'win-imp' : 'win-group'}">${st.guess.right ? 'Acertou! Impostor vence' : 'Errou! O grupo venceu'}</h2>`;
    }
    const guessing = r.caught && !st.guess && st.me === r.top
      ? `<form class="card" data-form="guess" novalidate><label class="field"><span>Qual era a palavra?</span><input class="input" data-draft="guess" maxlength="40" autocomplete="off" placeholder="Seu chute"></label><button class="btn btn-go" type="submit">Chutar</button></form>`
      : r.caught && !st.guess ? `<p class="status">Esperando ${nameOf(st, r.top)} chutar a palavra…</p>${isHost(st) ? '<button class="link" data-action="giveUp">Não vai chutar? Encerrar sem chute</button>' : ''}` : '';
    const counts = r.counts || {};
    const ranked = st.order.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
    return `
      <section class="stage reveal">
        ${head}
        ${guessing}
        ${st.guess || !r.caught ? word : ''}
        ${imps.length ? `<p class="imps">${imps.length > 1 ? 'Impostores' : 'Impostor'}: ${imps.map((id) => `<b>${nameOf(st, id)}</b>`).join(' e ')}</p>` : ''}
        ${!r.void ? `<ol class="tally">${ranked.map((id) => `<li class="${imps.includes(id) ? 'imp' : ''}"><span>${nameOf(st, id)}</span><b>${counts[id] || 0} voto${counts[id] === 1 ? '' : 's'}</b></li>`).join('')}</ol>` : ''}
        ${isHost(st) && !(r.caught && !st.guess) ? '<button class="btn btn-go" data-action="start">Nova rodada</button><button class="btn btn-line" data-action="lobby">Mudar temas e opções</button>' : '<p class="hint center">Quem organiza começa a próxima rodada.</p>'}
        ${trocaBtn('btn btn-line')}
      </section>`;
  }

  function gameView(st) {
    const offline = S.room && S.room.status !== 'online';
    const views = { lobby: lobbyView, word: wordView, vote: voteView, reveal: revealView };
    return `
      <header class="topbar">
        <button class="roomchip" data-action="share">Sala <b>${h(st.code)}</b></button>
        ${offline ? '<span class="conn">Reconectando…</span>' : ''}
        <span class="top-actions"><button class="leave" data-action="people">Pessoas</button><button class="leave" data-action="leave">Sair</button></span>
      </header>
      ${S.room && S.room.current.outdated ? '<div class="banner"><span>Este celular está com outra versão do jogo.</span> <button class="link" data-action="reload">Recarregar</button></div>' : ''}
      ${kickBanners(st)}
      ${(views[st.phase] || lobbyView)(st)}
      ${S.peopleOpen ? peopleSheet(st) : ''}`;
  }

  function kickBanners(st) {
    if (!S.room) return '';
    return st.players
      .filter((p) => p.id !== st.me)
      .map((p) => ({ p, k: S.room.kickStatus(p.id) }))
      .filter(({ k }) => k.votes > 0 && !k.mine)
      .map(({ p, k }) => `<div class="banner"><span>Votação para tirar <b>${h(p.name)}</b> da sala: ${k.votes} de ${k.needed}.</span> <button class="link" data-action="kick" data-id="${h(p.id)}" data-vote="true">Votar também</button></div>`)
      .join('');
  }
  function peopleSheet(st) {
    const others = st.players.filter((p) => p.id !== st.me);
    const fresh = S.peopleFresh;
    S.peopleFresh = false;
    return `
      <div class="sheet-bg" data-action="peopleClose"></div>
      <section class="sheet${fresh ? ' fresh' : ''}" role="dialog" aria-label="Pessoas na sala">
        <h3>Pessoas na sala</h3>
        <p class="sheet-lead">Alguém foi embora ou o celular sumiu? A mesa vota: a pessoa sai com os votos de metade da mesa (pelo menos 2).</p>
        <ul class="kick-list">
          ${others.length ? others.map((p) => {
            const k = S.room.kickStatus(p.id);
            const status = [p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ');
            return `<li><span class="kick-name">${h(p.name)}${status ? `<small>${status}</small>` : ''}${k.votes ? `<small>${k.votes} de ${k.needed} votos para sair</small>` : ''}</span><button class="kick-btn${k.mine ? ' on' : ''}" data-action="kick" data-id="${h(p.id)}" data-vote="${!k.mine}">${k.mine ? 'Desfazer voto' : 'Votar para tirar'}</button>${passaBtn(p.id)}</li>`;
          }).join('') : '<li class="kick-empty">Só você por aqui.</li>'}
        </ul>
        <button class="btn btn-line" data-action="peopleClose">Fechar</button>
      </section>`;
  }

  function needsMe(st) {
    if (!st || !st.inRound) return false;
    if (st.phase === 'vote') return !st.myVote;
    if (st.phase === 'reveal') return !!(st.result && st.result.caught && !st.guess && st.result.top === st.me);
    return false;
  }

  function render() {
    const st = S.state;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.draft : null;
    let key;
    let html;
    if (!S.room) {
      key = 'home';
      html = homeView();
    } else if (S.claim) {
      key = 'claim';
      html = claimView();
    } else if (!st) {
      key = 'loading';
      html = `<div class="loading"><p>${S.room.found === 'searching' ? 'Procurando a sala' : 'Entrando na sala'}…</p><button class="btn btn-line" data-action="cancelSearch">Cancelar</button></div>`;
    } else {
      key = `${st.phase}:${st.step}`;
      if (key !== S.screenKey) {
        S.peek = false;
        if (st.phase === 'reveal') S.drafts.guess = '';
      }
      html = gameView(st);
    }
    const changed = key !== S.screenKey;
    S.screenKey = key;
    $app.innerHTML = html;
    document.body.dataset.screen = st ? st.phase : 'home';
    if (changed) {
      const stage = $app.querySelector('.stage, .hero');
      if (stage) stage.classList.add('enter');
      window.scrollTo({ top: 0 });
    }
    $app.querySelectorAll('[data-draft]').forEach((el) => {
      if (S.drafts[el.dataset.draft] != null) el.value = S.drafts[el.dataset.draft];
    });
    if (focusKey) {
      const el = $app.querySelector(`[data-draft="${focusKey}"]`);
      if (el) el.focus({ preventScroll: true });
    }
    const need = needsMe(st);
    document.title = st ? (need ? '• Sua vez — Impostor' : `Sala ${st.code} — Impostor`) : 'Impostor';
    if (changed && st && (st.phase === 'word' || need) && navigator.vibrate) navigator.vibrate(35);
  }

  // ---------- eventos ----------

  // segurar o cartão mostra a palavra; soltar esconde (sem redesenhar a tela toda)
  function setPeek(on) {
    S.peek = on;
    $app.querySelectorAll('.card-secret').forEach((el) => el.classList.toggle('open', on));
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-peek]')) setPeek(true);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, (e) => {
    if (S.peek && (t !== 'pointerleave' || (e.target.matches && e.target.matches('[data-peek]')))) setPeek(false);
  }, true));
  document.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('[data-peek]')) setPeek(!S.peek);
  });
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-peek]')) e.preventDefault();
  });

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.draft;
    if (!k) return;
    if (k === 'code') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
    }
    S.drafts[k] = e.target.value;
  });

  document.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.action === 'hint') act('settings', { hint: e.target.checked });
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.dataset.form === 'guess') {
      const text = (S.drafts.guess || '').trim();
      if (!text) return toast('Escreva o seu chute.');
      act('guess', { text });
      return;
    }
    const name = (S.drafts.name || '').trim();
    if (!name) {
      S.homeError = 'Escreva seu nome para entrar.';
      return render();
    }
    localStorage.setItem('impostor:nome', name);
    try {
      if (S.homeMode === 'join') {
        const code = Salas.normalizeCode(S.drafts.code || '');
        if (code.length !== 4) throw new Error('O código tem 4 letras.');
        openRoom(code, { name });
      } else {
        createRoom(name);
      }
      S.homeError = '';
    } catch (err) {
      closeRoom();
      S.homeError = err.message;
    }
    render();
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const st = S.state;
    switch (a) {
      case 'hint':
        return;
      case 'mode':
        S.homeMode = el.dataset.mode;
        S.homeError = '';
        render();
        break;
      case 'share': {
        if (window.Mesa && Mesa.convite()) return;
        const url = inviteUrl(st.code);
        if (navigator.share) {
          try { await navigator.share({ title: 'Impostor', text: `Bora jogar? Sala ${st.code}`, url }); return; } catch { /* cancelado */ }
        }
        try {
          await navigator.clipboard.writeText(url);
          toast('Link do convite copiado.');
        } catch {
          toast(url);
        }
        break;
      }
      case 'leave': {
        if (!(await ask('Sair desta sala?', 'Sim', { anyPhase: true }))) return;
        const room = S.room;
        S.room = null;
        try { room.leave(); } catch { /* já tinha saído */ }
        room.close();
        goHome();
        break;
      }
      case 'people':
        S.peopleOpen = !S.peopleOpen;
        S.peopleFresh = S.peopleOpen;
        render();
        break;
      case 'peopleClose':
        S.peopleOpen = false;
        render();
        break;
      case 'kick': {
        const p = st.players.find((x) => x.id === el.dataset.id);
        if (!p) return;
        const yes = el.dataset.vote === 'true';
        if (yes && !(await ask(`Votar para tirar ${p.name} da sala?`))) return;
        try {
          if (S.room.voteKick(p.id, yes)) toast(`${p.name} saiu da sala.`);
        } catch (err) {
          toast(err.message);
        }
        break;
      }
      case 'cancelSearch':
        goHome(S.room ? S.room.code : '');
        break;
      case 'reload':
        location.reload();
        break;
      case 'resume':
        openRoom(el.dataset.code);
        break;
      case 'claim':
        try {
          S.room.claim(S.claim.id);
          S.claim = null;
          onRoomChange();
        } catch (err) {
          goHome(S.room.code, err.message);
        }
        break;
      case 'claimCancel':
        goHome(S.room.code, 'Escolha outro nome para entrar.');
        break;
      case 'temasAll':
        act('settings', { temas: [] });
        break;
      case 'tema': {
        const id = el.dataset.tema;
        const cur = st.settings.temas;
        act('settings', { temas: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
        break;
      }
      case 'impostors':
        act('settings', { impostors: Number(el.dataset.k) });
        break;
      case 'vote':
        act('vote', { target: el.dataset.id });
        break;
      case 'closeVote':
        if (await ask('Encerrar a votação com os votos que já tem?')) act('closeVote');
        break;
      default:
        act(a);
    }
  });

  let wakeLock = null;
  async function keepAwake() {
    if (!S.state || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { /* sem permissão */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);

  const urlCode = Salas.normalizeCode(params.get('sala') || '');
  if (urlCode && Salas.recentRooms(GAME.id).some((r) => r.code === urlCode && r.playerId)) openRoom(urlCode);
  // Senão, a turma pode ter vindo de outro jogo da Igoteca: entra direto na sala nova (mesa.js).
  else if (!window.Mesa || !Mesa.recebe(GAME.id, {
    cria: (nome, code) => createRoom(nome, code),
    entra: (nome, code) => openRoom(code, { name: nome }),
    erro: goHome,
  })) render();
})();
