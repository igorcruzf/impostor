// Impostor — um celular só, passando de mão em mão. Tudo fica neste aparelho (localStorage).
// Os toques, as perguntas e a arrumação da tela vêm da Igoteca (/base.js).
(() => {
  'use strict';

  const I = Impostor;
  const TEMAS = IMPOSTOR_TEMAS;
  const { h, plural, list, ask, toast, rest, resting } = Base;
  const { TALK, play, big, secret, openCard, order, options, rules, howto } = ImpostorPieces;
  const $app = document.getElementById('app');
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

  // ---------- telas ----------

  function setupView() {
    const n = S.names.length;
    const enough = n >= I.MIN_PLAYERS;
    return `
      <header class="hero small">
        <p class="kicker">um celular só · passando de mão em mão</p>
        <h1 class="logo">Impos<span>tor</span></h1>
      </header>
      <section class="card">
        <p class="label">Quem vai jogar <small>${plural(n, 'pessoa', 'pessoas')}</small></p>
        <form class="add" data-form="add" novalidate>
          <input class="input" data-draft maxlength="16" autocomplete="off" placeholder="Nome de quem joga" value="${h(S.draft)}">
          <button class="btn btn-go" type="submit">Pôr</button>
        </form>
        <ol class="names">${S.names.map((nm, i) => `<li>${h(nm)}<button class="x" data-action="remove" data-i="${i}" data-id="${h(nm)}" aria-label="Tirar ${h(nm)}">✕</button></li>`).join('')}</ol>
      </section>
      <section class="card opts">${options(S, n)}</section>
      ${howto()}
      <a class="alt-mode" href="./">Cada um tem celular? <b>Jogar em sala</b></a>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>
      <footer class="dock"><button class="btn btn-go" data-action="start" ${enough ? '' : 'disabled'}>${enough ? 'Começar' : `Pelo menos ${I.MIN_PLAYERS} pessoas`}</button></footer>`;
  }

  function passView() {
    const r = S.round;
    const who = S.names[S.idx];
    const kicker = `${S.idx + 1} de ${S.names.length}`;
    if (!S.shown) {
      return play({
        kicker,
        title: 'Passe o celular para',
        piece: `${big(who, 'who')}<p class="hint center">Só ${h(who)} pode olhar a próxima tela.</p>`,
        buttons: `<button class="btn btn-go" data-action="show">Sou ${h(who)}, ver minha palavra</button><button class="link" data-action="setup">Voltar ao início</button>`,
      });
    }
    const imp = r.impostors.includes(S.idx);
    const tema = temaOf(r.tema);
    const next = S.names[S.idx + 1];
    return play({
      kicker,
      title: h(who),
      lead: 'Guarde de cabeça e esconda antes de passar.',
      piece: `<div class="card-secret open">${secret(imp ? null : tema.palavras[r.i], imp && !S.hint ? null : tema, r.impostors.length)}</div>`,
      buttons: `<button class="btn btn-go" data-action="hide">${next ? `Esconder e passar para ${h(next)}` : 'Esconder: todo mundo já viu'}</button>`,
    });
  }

  function talkView() {
    const { starter } = S.round;
    return play({
      kicker: 'Falem as pistas',
      title: `${h(S.names[starter])} começa`,
      lead: TALK,
      piece: order([...S.names.slice(starter), ...S.names.slice(0, starter)]),
      buttons: `<p class="hint center">Depois, todo mundo aponta no “3, 2, 1”. O mais apontado se revela: se for o impostor, ele ainda pode chutar a palavra. Acertou, vence.</p>
        <button class="btn btn-go" data-action="reveal">Revelar o impostor</button>`,
    });
  }

  function revealView() {
    const r = S.round;
    const tema = temaOf(r.tema);
    return play({
      kicker: r.impostors.length > 1 ? 'Os impostores eram' : 'O impostor era',
      title: `<span class="win-imp">${list(r.impostors.map((i) => h(S.names[i])))}</span>`,
      piece: openCard(tema.palavras[r.i], tema),
      buttons: '<button class="btn btn-go" data-action="again">Nova rodada</button><button class="btn btn-line" data-action="setup">Mudar pessoas e temas</button>',
    });
  }

  let screen = '';
  function render() {
    const views = { setup: setupView, pass: passView, talk: talkView, reveal: revealView };
    const typing = document.activeElement?.matches('[data-draft]');
    const before = screen;
    screen = `${S.phase}:${S.idx}:${S.shown}`;
    $app.innerHTML = (views[S.phase] || setupView)();
    const root = document.documentElement;
    root.dataset.screen = S.phase === 'setup' ? 'home' : 'game';
    root.dataset.phase = S.phase;
    window.Mesa?.regras?.(S.phase === 'setup' ? null : rules()); // durante a partida, elas abrem numa aba na borda da tela
    if (before && before !== screen) {
      rest();
      window.scrollTo({ top: 0 });
      $app.querySelector('.hero, .palco').classList.add('enter');
    }
    if (typing) $app.querySelector('[data-draft]')?.focus();
    save();
  }

  // ---------- toques ----------

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-draft]')) S.draft = e.target.value;
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset.action === 'hint') {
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
    if (!el || el.disabled || resting()) return;
    switch (el.dataset.action) {
      case 'remove':
        S.names.splice(Number(el.dataset.i), 1);
        S.impostors = Math.min(S.impostors, I.maxImpostors(Math.max(S.names.length, I.MIN_PLAYERS)));
        break;
      case 'temasAll':
        S.temas = [];
        break;
      case 'tema': {
        const { id } = el.dataset;
        S.temas = S.temas.includes(id) ? S.temas.filter((x) => x !== id) : [...S.temas, id];
        break;
      }
      case 'impostors':
        S.impostors = Number(el.dataset.n);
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
        if (!(await ask('Já votaram? Revelar o impostor para todo mundo?', 'Revelar'))) return;
        S.phase = 'reveal';
        break;
      case 'setup':
        S.phase = 'setup';
        S.round = null;
        break;
      default:
        return;
    }
    render();
  });

  render();
})();
