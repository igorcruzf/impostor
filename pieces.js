// Impostor — as peças das duas páginas, a da sala (app.js) e a de um celular só (um-celular.js): a tela da partida, o
// cartão, a ordem de falar, as opções e o "Como se joga".
(() => {
  'use strict';

  const TEMAS = IMPOSTOR_TEMAS;
  const { h, plural } = Base;

  const TALK = 'Cada um fala <b>uma palavra</b> ligada à secreta, na ordem. Pode dar mais de uma volta.';

  /** Uma tela da partida: o que se lê, a peça e os botões. `faces`: os rostos de quem o título fala. */
  const play = ({ kicker, title, lead, faces, piece, buttons }) => `
    <section class="painel${faces ? ' with-faces' : ''}">
      ${faces ? `<div class="faces">${faces}</div>` : ''}
      <p class="kicker">${kicker}</p>
      <h2>${title}</h2>
      ${lead ? `<p class="hint">${lead}</p>` : ''}
    </section>
    <section class="palco">${piece}</section>
    ${buttons ? `<footer class="dock">${buttons}</footer>` : ''}`;

  /** Um texto do tamanho que couber: --len é quantas letras tem a linha maior, com ele em uma ou duas linhas. */
  function big(text, cls) {
    const halves = [...text.matchAll(/[\s-]/g)].map((m) => Math.max(m.index + (m[0] === '-' ? 1 : 0), text.length - m.index - 1));
    return `<p class="${cls}" style="--len:${Math.max(4, Math.min(text.length, ...halves))}">${h(text)}</p>`;
  }

  const label = (tema) => `${tema.emoji} ${h(tema.nome)}`;

  /** A frente do cartão. `notes`: as linhas pequenas embaixo da palavra. */
  const front = (kicker, word, ...notes) => `<div class="front"><p class="kicker">${kicker}</p>${big(word, 'secret')}${notes.map((t) => `<p class="tema">${t}</p>`).join('')}</div>`;

  /** O que o cartão de uma pessoa diz: a palavra ou, sem ela, que é impostor (e o tema, se ele puder saber). */
  function secret(word, tema, impostors) {
    if (word) return front('A palavra é', word, label(tema));
    const notes = [tema ? `Tema: ${label(tema)}` : 'Sem dica de tema'];
    if (impostors > 1) notes.push(`Tem ${impostors} impostores nesta rodada`);
    return front('Você é', 'IMPOSTOR', ...notes);
  }

  /** O cartão aberto para a mesa, no fim da rodada. */
  const openCard = (word, tema) => `<div class="card-secret open">${front('A palavra era', word, label(tema))}</div>`;

  /** As listas de gente mudam de colunas com o tamanho da mesa. */
  const crowd = (n) => (n <= 5 ? 'few' : n <= 10 ? 'some' : 'many');

  /** A ordem de falar. `me`: a posição de quem está olhando. `faces`: o rosto de cada um (num celular só, não tem). */
  const order = (names, me = -1, faces = []) => `<ol class="order ${crowd(names.length)}">${names.map((n, i) => `<li${i === me ? ' class="me"' : ''}><i>${i + 1}</i>${faces[i] || ''}<span>${h(n)}</span></li>`).join('')}</ol>`;

  /** Temas, quantos impostores e a dica. `n`: quantos vão jogar. Quem não pode mexer (`edit`) só vê. */
  function options({ temas, impostors, hint }, n, edit = true) {
    const max = Impostor.maxImpostors(Math.max(n, Impostor.MIN_PLAYERS));
    const chip = (text, on, attrs, off = !edit) => `<button class="chip" type="button" aria-pressed="${on}" ${attrs} ${off ? 'disabled' : ''}>${text}</button>`;
    return `
      <p class="label">Temas</p>
      <div class="chips">
        ${chip('Todos', !temas.length, 'data-action="temasAll"')}
        ${TEMAS.map((t) => chip(label(t), temas.includes(t.id), `data-action="tema" data-id="${t.id}"`)).join('')}
      </div>
      <p class="label">Impostores</p>
      <div class="chips">${[1, 2, 3].map((k) => chip(k, impostors === k, `data-action="impostors" data-n="${k}"`, !edit || k > max)).join('')}</div>
      ${impostors > max ? `<p class="hint small">Com ${plural(n, 'pessoa', 'pessoas')}, vai ${plural(max, 'impostor', 'impostores')}.</p>` : ''}
      <label class="switch"><input type="checkbox" data-action="hint" ${hint ? 'checked' : ''} ${edit ? '' : 'disabled'}><span>Impostor sabe o tema</span></label>
      ${edit ? '' : '<p class="hint small">Quem organiza escolhe as opções.</p>'}`;
  }

  /** As regras: na tela inicial, na sala de espera e no meio da partida (aba "Mesa", ou "Regras" num celular só). */
  const rules = () => `
      <ol>
        <li>Todo mundo recebe a mesma palavra secreta. Menos o <b>impostor</b>: ele só sabe que é impostor (e, se quiserem, o tema).</li>
        <li>Na ordem que aparece, cada um fala <b>uma palavra</b> ligada à secreta. Nem óbvia demais (o impostor descobre), nem estranha demais (vão achar que é você).</li>
        <li>O impostor finge que sabe e tenta descobrir a palavra pelas pistas dos outros. Dá para fazer mais de uma volta.</li>
        <li>Votação: todo mundo aponta quem acha que é o impostor. O mais votado é revelado.</li>
        <li>Pegaram o impostor? Ele ainda pode chutar a palavra em voz alta: se acertar, vence mesmo assim. Não pegaram? Impostor vence.</li>
      </ol>`;
  const howto = () => `<details class="howto"><summary>Como se joga</summary>${rules()}</details>`;

  window.ImpostorPieces = { TALK, play, big, label, secret, openCard, crowd, order, options, rules, howto };
})();
