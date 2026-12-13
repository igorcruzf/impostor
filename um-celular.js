// Impostor — um celular só, passando de mão em mão. Tudo fica neste aparelho (localStorage).
(() => {
  'use strict';

  const I = Impostor;
  const TEMAS = IMPOSTOR_TEMAS;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const KEY = 'impostor:um-celular';

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  };
  const S = Object.assign(
    { names: [], temas: [], impostors: 1, hint: true, used: [], phase: 'setup', round: null, idx: 0, shown: false, draft: '' },
    load() || {},
  );
  S.shown = false;
  if (!Array.isArray(S.names)) S.names = [];
  if (!Array.isArray(S.used)) S.used = [];
  S.temas = (Array.isArray(S.temas) ? S.temas : []).filter((id) => TEMAS.some((t) => t.id === id));
  // rodada salva que não bate mais com as palavras ou com a lista de pessoas: volta para o início
  const okRound = (r) => {
    const t = r && TEMAS.find((x) => x.id === r.tema);
    return !!(t && Number.isInteger(r.i) && r.i >= 0 && r.i < t.palavras.length && Array.isArray(r.impostors) && r.impostors.length
      && r.impostors.every((k) => Number.isInteger(k) && k < S.names.length) && Number.isInteger(r.starter) && r.starter < S.names.length
      && Number.isInteger(S.idx) && S.idx < S.names.length);
  };
  if (S.phase !== 'setup' && !okRound(S.round)) {
    S.phase = 'setup';
    S.round = null;
  }

  const save = () => {
    try {
      const { shown, draft, ...keep } = S;
      localStorage.setItem(KEY, JSON.stringify(keep));
    } catch {
      /* sem espaço */
    }
  };
  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  const phaseKey = () => null; // um celular só: nada muda enquanto a caixa está aberta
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
  const rnd = (n) => Math.floor(Math.random() * n);
  const temaOf = (id) => TEMAS.find((t) => t.id === id);

  function newRound() {
    const n = S.names.length;
    const k = Math.min(S.impostors, I.maxImpostors(n));
    const w = I.drawWord(TEMAS, S.temas, S.used, rnd);
    const idx = S.names.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    const impostors = idx.slice(0, k);
    const crew = S.names.map((_, i) => i).filter((i) => !impostors.includes(i));
    S.round = { tema: w.tema, i: w.i, impostors, starter: crew[rnd(crew.length)] };
    S.idx = 0;
    S.shown = false;
    S.phase = 'pass';
  }

  function setupView() {
    const n = S.names.length;
    const max = I.maxImpostors(Math.max(n, I.MIN_PLAYERS));
    return `
      <header class="hero small">
        <p class="kicker">um celular só · passando de mão em mão</p>
        <h1 class="logo">Impos<span>tor</span></h1>
      </header>
      <section class="card">
        <p class="label">Quem vai jogar <small>${n} pessoa${n === 1 ? '' : 's'}</small></p>
        <form class="add" data-form="add" novalidate>
          <input class="input" data-draft maxlength="16" autocomplete="off" placeholder="Nome de quem joga" value="${h(S.draft)}">
          <button class="btn btn-go" type="submit">Pôr</button>
        </form>
        <ol class="names">${S.names.map((nm, i) => `<li>${h(nm)}<button class="x" data-action="remove" data-i="${i}" aria-label="Tirar ${h(nm)}">✕</button></li>`).join('')}</ol>
      </section>
      <section class="opts card">
        <p class="label">Temas</p>
        <div class="chips">
          <button class="chip${S.temas.length ? '' : ' on'}" data-action="temasAll">Todos</button>
          ${TEMAS.map((t) => `<button class="chip${S.temas.includes(t.id) ? ' on' : ''}" data-action="tema" data-tema="${t.id}">${t.emoji} ${h(t.nome)}</button>`).join('')}
        </div>
        <p class="label">Impostores</p>
        <div class="chips">${[1, 2, 3].map((k) => `<button class="chip${S.impostors === k ? ' on' : ''}" data-action="impostors" data-k="${k}" ${k <= max ? '' : 'disabled'}>${k}</button>`).join('')}</div>
        <label class="switch"><input type="checkbox" data-hint ${S.hint ? 'checked' : ''}><span>Impostor sabe o tema</span></label>
      </section>
      <button class="btn btn-go big" data-action="start" ${n >= I.MIN_PLAYERS ? '' : 'disabled'}>${n >= I.MIN_PLAYERS ? 'Começar' : `Pelo menos ${I.MIN_PLAYERS} pessoas`}</button>
      <a class="alt-mode" href="./">Cada um tem celular? <b>Jogar em sala</b></a>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function passView() {
    const r = S.round;
    const who = S.names[S.idx];
    if (!S.shown) {
      return `
        <section class="stage pass">
          <p class="kicker">${S.idx + 1} de ${S.names.length}</p>
          <h2>Passe o celular para</h2>
          <p class="who">${h(who)}</p>
          <p class="hint">Só ${h(who)} pode olhar a próxima tela.</p>
          <button class="btn btn-go big" data-action="show">Sou ${h(who)}, ver minha palavra</button>
          <button class="link" data-action="setup">Voltar ao início</button>
        </section>`;
    }
    const imp = r.impostors.includes(S.idx);
    const tema = temaOf(r.tema);
    const last = S.idx === S.names.length - 1;
    return `
      <section class="stage pass">
        <p class="kicker">${h(who)}</p>
        <div class="card-secret open static${imp ? ' is-imp' : ''}">
          <div class="front">${imp
            ? `<p class="kicker">Você é</p><p class="secret imp">IMPOSTOR</p><p class="tema">${S.hint ? `Tema: ${tema.emoji} ${h(tema.nome)}` : 'Sem dica de tema'}</p>${r.impostors.length > 1 ? `<p class="tema">Tem ${r.impostors.length} impostores</p>` : ''}`
            : `<p class="kicker">A palavra é</p><p class="secret">${h(tema.palavras[r.i])}</p><p class="tema">${tema.emoji} ${h(tema.nome)}</p>`}</div>
        </div>
        <p class="hint">Guarde de cabeça e esconda antes de passar.</p>
        <button class="btn btn-go big" data-action="hide">${last ? 'Esconder: todo mundo já viu' : `Esconder e passar para ${h(S.names[S.idx + 1])}`}</button>
      </section>`;
  }

  function talkView() {
    const r = S.round;
    const order = S.names.map((_, k) => (r.starter + k) % S.names.length);
    return `
      <section class="stage">
        <h2>Falem as pistas</h2>
        <p class="hint"><b>${h(S.names[r.starter])}</b> começa. Cada um fala <b>uma palavra</b> ligada à secreta, na ordem. Pode dar mais de uma volta.</p>
        <ol class="order">${order.map((i, k) => `<li><i>${k + 1}</i>${h(S.names[i])}${k === 0 ? ' <small>começa</small>' : ''}</li>`).join('')}</ol>
        <p class="hint">Depois, todo mundo aponta no “3, 2, 1” para quem acha que é o impostor. O mais apontado se revela. Se for o impostor, ele ainda pode chutar a palavra: acertou, vence.</p>
        <button class="btn btn-go big" data-action="reveal">Revelar o impostor</button>
      </section>`;
  }

  function revealView() {
    const r = S.round;
    const tema = temaOf(r.tema);
    return `
      <section class="stage reveal">
        <p class="kicker">${r.impostors.length > 1 ? 'Os impostores eram' : 'O impostor era'}</p>
        <h2 class="win-imp">${r.impostors.map((i) => h(S.names[i])).join(' e ')}</h2>
        <div class="word-reveal"><small>A palavra era</small><b>${h(tema.palavras[r.i])}</b><span>${tema.emoji} ${h(tema.nome)}</span></div>
        <button class="btn btn-go big" data-action="again">Nova rodada</button>
        <button class="btn btn-line" data-action="setup">Mudar pessoas e temas</button>
      </section>`;
  }

  function render() {
    const views = { setup: setupView, pass: passView, talk: talkView, reveal: revealView };
    const focused = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-draft]');
    $app.innerHTML = (views[S.phase] || setupView)();
    document.body.dataset.screen = S.phase;
    if (focused) {
      const el = $app.querySelector('[data-draft]');
      if (el) el.focus();
    }
    save();
  }

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-draft]')) S.draft = e.target.value;
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-hint]')) {
      S.hint = e.target.checked;
      save();
    }
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const nm = S.draft.trim();
    if (!nm) return;
    if (S.names.some((x) => x.toLowerCase() === nm.toLowerCase())) return toast('Esse nome já está na lista.');
    if (S.names.length >= I.MAX_PLAYERS) return toast(`No máximo ${I.MAX_PLAYERS} pessoas.`);
    S.names.push(nm);
    S.draft = '';
    render();
  });
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    switch (el.dataset.action) {
      case 'remove':
        S.names.splice(Number(el.dataset.i), 1);
        S.impostors = Math.min(S.impostors, I.maxImpostors(Math.max(S.names.length, I.MIN_PLAYERS)));
        break;
      case 'temasAll':
        S.temas = [];
        break;
      case 'tema': {
        const id = el.dataset.tema;
        S.temas = S.temas.includes(id) ? S.temas.filter((x) => x !== id) : [...S.temas, id];
        break;
      }
      case 'impostors':
        S.impostors = Number(el.dataset.k);
        break;
      case 'start':
      case 'again':
        newRound();
        break;
      case 'show':
        S.shown = true;
        break;
      case 'hide':
        S.shown = false;
        if (S.idx < S.names.length - 1) S.idx += 1;
        else S.phase = 'talk';
        break;
      case 'reveal':
        if (!(await ask('Já votaram? Revelar o impostor para todo mundo?'))) return;
        S.phase = 'reveal';
        break;
      case 'setup':
        S.phase = 'setup';
        S.round = null;
        break;
      default:
        return;
    }
    window.scrollTo({ top: 0 });
    render();
  });

  render();
})();
