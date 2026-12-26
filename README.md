# Impostor

Jogo de blefe para 3 pessoas ou mais. Todo mundo recebe a mesma palavra secreta, menos o impostor (ou
os impostores), que só sabe que é impostor e, se a mesa quiser, o tema.

Jogue em **https://igorcruzf.github.io/impostor/**.

## Como se joga

1. Cada um vê a palavra no celular. O impostor vê "Você é o impostor".
2. Na ordem sorteada, cada um fala **uma palavra** ligada à secreta: nem óbvia demais (o impostor
   descobre), nem estranha demais (vão achar que é você). Dá para fazer mais de uma volta.
3. Todo mundo vota em quem acha que é o impostor. O mais votado é revelado; empate não pega ninguém.
4. Pegaram o impostor? Ele ainda pode chutar a palavra em voz alta: se acertar, vence mesmo assim.
   Depois do chute, alguém toca em "Mostrar a palavra". Não pegaram? O impostor vence.

## Dois jeitos de jogar

- **Cada um no seu celular** (`index.html`): quem organiza cria a sala e manda o código ou o link.
  Segure o cartão para ver a palavra; soltou, ela some. A votação é pelo app.
- **Um celular só** (`um-celular.html`): ponha os nomes e passe o aparelho de mão em mão. Cada um vê
  a palavra, esconde e passa. A votação é apontando, no "3, 2, 1".

Opções: escolher temas, de 1 a 3 impostores (até 5 pessoas vai 1, até 8 vão 2) e se o impostor
sabe o tema.

## Palavras

`palavras.js` tem 15 temas com quase 500 palavras, escritas para este jogo. A versão da sala é
calculada a partir das palavras: se mudar a lista, celulares com a versão antiga recebem o aviso
para recarregar.

## Rodando

```
npm test        # regras (node --test)
npm start       # servidor local em http://localhost:3000
```

A sala usa `vendor/salas.js` (log de eventos replicado por um retransmissor). `pieces.js` tem o que é
igual nos dois jeitos de jogar: o cartão, a ordem de falar, as opções.

`/mesa.js` (a aba "Mesa"), `/avatar.js` (o avatar de cada pessoa) e `/base.js` (a sala, os toques e a arrumação das telas) são da
[Igoteca](https://github.com/igorcruzf/igorcruzf.github.io), os mesmos em todos os jogos. Vêm da pasta
`igorcruzf.github.io`, se ela estiver ao lado desta, ou do site.
