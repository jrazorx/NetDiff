// Tests de référence de l'analyseur lexical COBOL, tirés des règles d'IBM Enterprise COBOL for z/OS 6.5
// (Language Reference, « LR » ; Programming Guide, « PG »). COBOL synthétique uniquement (ADR-0002).

import { describe, expect, test } from 'vitest';
import { lexemes, sourceWords, words } from './lex.ts';

describe('format fixe (LR, Reference format)', () => {
  test('colonnes 1-6 : séquence ; colonne 7 : indicateur ; 8-72 : le code ; 73 et suivantes : identification', () => {
    const line = `001500 ${'    move ws-a to ws-b'.padEnd(65)}PGM0001A`;

    expect(lexemes(line)).toEqual([
      ['sequence', '001500'],
      ['indicator', ' '],
      ['whitespace', '    '],
      ['keyword', 'move'],
      ['whitespace', ' '],
      ['word', 'ws-a'],
      ['whitespace', ' '],
      ['keyword', 'to'],
      ['whitespace', ' '],
      ['word', 'ws-b'],
      ['whitespace', ' '.repeat(44)],
      ['identification', 'PGM0001A'],
    ]);
  });

  test('la zone de séquence accepte n’importe quel caractère, et une ligne courte n’a que les colonnes qu’elle atteint', () => {
    expect(lexemes("a'*==\"")).toEqual([['sequence', "a'*==\""]]);
    expect(lexemes('00010')).toEqual([['sequence', '00010']]);
    expect(lexemes('000100 ')).toEqual([['sequence', '000100'], ['indicator', ' ']]);
    expect(lexemes('')).toEqual([]);
  });
});

describe('lignes de commentaire (LR, Comment lines)', () => {
  test('un `*` ou un `/` en colonne 7 fait de toute la ligne un commentaire, colonne 7 comprise', () => {
    expect(lexemes("      * move 'ouvert to ws-a")).toEqual([
      ['sequence', '      '],
      ['comment', '*'],
      ['comment', " move 'ouvert to ws-a"],
    ]);
    expect(lexemes('      /')).toEqual([['sequence', '      '], ['comment', '/']]);
  });

  test('`*>` précédé d’un espace commente la fin de la ligne, en première position comme après du code', () => {
    expect(words('       *> une ligne de commentaire')).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['comment', '*> une ligne de commentaire'],
    ]);
    expect(words('           move ws-a to ws-b *> fin de ligne')).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['keyword', 'move'],
      ['word', 'ws-a'],
      ['keyword', 'to'],
      ['word', 'ws-b'],
      ['comment', '*> fin de ligne'],
    ]);
  });

  test('`*>` qui n’est pas précédé d’un espace n’est pas un commentaire', () => {
    expect(words('           compute ws-a = ws-b*>ws-c')).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['keyword', 'compute'],
      ['word', 'ws-a'],
      ['punctuation', '='],
      ['word', 'ws-b'],
      ['punctuation', '*'],
      ['punctuation', '>'],
      ['word', 'ws-c'],
    ]);
  });

  test('le commentaire s’arrête à la colonne 72 : la zone d’identification reste à part', () => {
    const line = `      *${' commentaire'.padEnd(65)}PGM0001A`;

    expect(lexemes(line)).toEqual([
      ['sequence', '      '],
      ['comment', '*'],
      ['comment', ' commentaire'.padEnd(65)],
      ['identification', 'PGM0001A'],
    ]);
  });
});

describe('littéraux (LR, Literals)', () => {
  test('un littéral alphanumérique va d’un délimiteur au même délimiteur ; un délimiteur doublé en fait partie', () => {
    expect(words(`           display 'l''as de "pique"' "dit ""non""" 'a'`)).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['keyword', 'display'],
      ['string', `'l''as de "pique"'`],
      ['string', '"dit ""non"""'],
      ['string', "'a'"],
    ]);
  });

  test('les littéraux hexadécimaux, à zéro final, DBCS, nationaux et UTF-8 gardent leur préfixe, en majuscules ou en minuscules', () => {
    for (const literals of [
      [`X'C1F0'`, `x"c1"`, `Z'FIN'`, `G'AB'`, `N'nat'`],
      [`nx"0041"`, `NX'0041'`, `U'café'`, `ux'C3A9'`],
    ]) {
      expect(words(`           move ${literals.join(' ')}`).slice(3)).toEqual(literals.map((literal) => ['string', literal]));
    }
  });

  test('un mot terminé par une de ces lettres, suivi d’un espace, n’est pas un préfixe', () => {
    expect(words(`           move ws-x 'a' to ws-n`).slice(2)).toEqual([
      ['keyword', 'move'],
      ['word', 'ws-x'],
      ['string', "'a'"],
      ['keyword', 'to'],
      ['word', 'ws-n'],
    ]);
  });

  test('ni `*>`, ni `==`, ni `:TAG:` ne comptent dans un littéral', () => {
    expect(words(`           display ' *> ==:TAG:== ' ws-a`).slice(2)).toEqual([
      ['keyword', 'display'],
      ['string', "' *> ==:TAG:== '"],
      ['word', 'ws-a'],
    ]);
  });
});

describe('littéraux continués (LR, Continuation lines)', () => {
  /** Une ligne dont le texte remplit les colonnes 8 à 72, blancs de fin compris. */
  const toColumn72 = (text: string) => `       ${text}`.padEnd(72);

  test('un littéral non fermé en colonne 72 se poursuit après le délimiteur qui ouvre la ligne de suite `-`', () => {
    const lines = [
      toColumn72(`    move 'debut d''un long litteral`),
      `      -    'suite et fin' to ws-a.`,
      `           display ws-a.`,
    ];

    expect(sourceWords(lines)).toEqual([
      [['sequence', '      '], ['indicator', ' '], ['keyword', 'move'], ['string', `'debut d''un long litteral`.padEnd(56)]],
      [['sequence', '      '], ['indicator', '-'], ['string', "'suite et fin'"], ['keyword', 'to'], ['word', 'ws-a'], ['punctuation', '.']],
      [['sequence', '      '], ['indicator', ' '], ['keyword', 'display'], ['word', 'ws-a'], ['punctuation', '.']],
    ]);
  });

  test('un délimiteur en colonne 72 : la ligne de suite commence par deux délimiteurs, et le littéral continue', () => {
    const lines = [`${toColumn72(`    move 'il a dit `).slice(0, 71)}'`, `      -    ''non'' puis' to ws-a.`];

    expect(sourceWords(lines)[1]).toEqual([
      ['sequence', '      '],
      ['indicator', '-'],
      ['string', `''non'' puis'`],
      ['keyword', 'to'],
      ['word', 'ws-a'],
      ['punctuation', '.'],
    ]);
  });

  test('un délimiteur en colonne 72 suivi d’une ligne ordinaire ferme simplement le littéral', () => {
    const lines = [`${toColumn72(`    move 'il a dit `).slice(0, 71)}'`, `           display 'oui'.`];

    expect(sourceWords(lines)[1]).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['keyword', 'display'],
      ['string', "'oui'"],
      ['punctuation', '.'],
    ]);
  });

  test('un littéral resté ouvert sans ligne de suite ne colore pas la suite du fichier comme une chaîne', () => {
    const lines = [`           move 'jamais ferme to ws-a`, `           display ws-a.`, `           goback.`];

    expect(sourceWords(lines).slice(1)).toEqual([
      [['sequence', '      '], ['indicator', ' '], ['keyword', 'display'], ['word', 'ws-a'], ['punctuation', '.']],
      [['sequence', '      '], ['indicator', ' '], ['keyword', 'goback'], ['punctuation', '.']],
    ]);
  });

  test('des lignes de commentaire et des lignes blanches entre la ligne continuée et sa suite ne l’interrompent pas', () => {
    const lines = [`${toColumn72(`    move 'il a dit `).slice(0, 71)}'`, `      * commentaire`, ``, `      -    ''non'' puis' to ws-a.`];

    expect(sourceWords(lines)[3]).toEqual([
      ['sequence', '      '],
      ['indicator', '-'],
      ['string', `''non'' puis'`],
      ['keyword', 'to'],
      ['word', 'ws-a'],
      ['punctuation', '.'],
    ]);
  });
});
