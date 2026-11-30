// Tests de référence de l'analyseur lexical COBOL, tirés des règles d'IBM Enterprise COBOL for z/OS 6.5
// (Language Reference, « LR » ; Programming Guide, « PG »). COBOL synthétique uniquement (ADR-0002).

import { describe, expect, test } from 'vitest';
import { isReservedKind } from '../../src/cobol-lexer/index.ts';
import { codeWords, lexemes, sourceWords, stateAfter, words, type Lexeme } from './lex.ts';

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

  test('un littéral resté ouvert sans ligne de suite ne colore pas la suite de la source comme une chaîne', () => {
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

describe('littéraux numériques (LR, Numeric literals)', () => {
  test('chiffres, signe en tête, point décimal ailleurs qu’en dernière position, exposant d’un flottant', () => {
    expect(words('           compute ws-a = -1.5 + .25 * +3 - ws-b - 1').slice(2)).toEqual([
      ['keyword', 'compute'],
      ['word', 'ws-a'],
      ['punctuation', '='],
      ['number', '-1.5'],
      ['punctuation', '+'],
      ['number', '.25'],
      ['punctuation', '*'],
      ['number', '+3'],
      ['punctuation', '-'],
      ['word', 'ws-b'],
      ['punctuation', '-'],
      ['number', '1'],
    ]);
    expect(words('           move -1.5E+3 to ws-f move 0.54e-78 to ws-g').slice(2)).toEqual([
      ['keyword', 'move'],
      ['number', '-1.5E+3'],
      ['keyword', 'to'],
      ['word', 'ws-f'],
      ['keyword', 'move'],
      ['number', '0.54e-78'],
      ['keyword', 'to'],
      ['word', 'ws-g'],
    ]);
  });

  test('le point qui suit un nombre et un espace termine la phrase ; un mot qui commence par des chiffres reste un mot', () => {
    expect(words('           add 12 to ws-a.').slice(2)).toEqual([
      ['keyword', 'add'],
      ['number', '12'],
      ['keyword', 'to'],
      ['word', 'ws-a'],
      ['punctuation', '.'],
    ]);
    expect(words('           move 12. perform 1000-init').slice(2)).toEqual([
      ['keyword', 'move'],
      ['number', '12'],
      ['punctuation', '.'],
      ['keyword', 'perform'],
      ['word', '1000-init'],
    ]);
  });

  test('avec DECIMAL-POINT IS COMMA, la virgule décimale fait partie du nombre ; sans, c’est un séparateur', () => {
    const program = (statement: string, special: string[]) => [
      '       ENVIRONMENT DIVISION.',
      '       CONFIGURATION SECTION.',
      '       SPECIAL-NAMES.',
      ...special,
      '       PROCEDURE DIVISION.',
      statement,
    ];
    const statement = '           compute ws-a = 1,5 * ws-b';

    expect(sourceWords(program(statement, ['           decimal-point is comma.'])).at(-1)!.slice(5)).toEqual([
      ['number', '1,5'],
      ['punctuation', '*'],
      ['word', 'ws-b'],
    ]);
    expect(sourceWords(program(statement, ['           DECIMAL-POINT', '           COMMA.'])).at(-1)!.slice(5)).toEqual([
      ['number', '1,5'],
      ['punctuation', '*'],
      ['word', 'ws-b'],
    ]);
    expect(sourceWords(program(statement, ['      *    DECIMAL-POINT IS COMMA.'])).at(-1)!.slice(5)).toEqual([
      ['number', '1'],
      ['punctuation', ','],
      ['number', '5'],
      ['punctuation', '*'],
      ['word', 'ws-b'],
    ]);
  });
});

describe('lignes de débogage (LR, Debugging lines ; SOURCE-COMPUTER, WITH DEBUGGING MODE)', () => {
  const program = (sourceComputer: string[]) => [
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMDBG1.',
    '       ENVIRONMENT DIVISION.',
    '       CONFIGURATION SECTION.',
    ...sourceComputer,
    '       PROCEDURE DIVISION.',
    '      D    display ws-a.',
    '      d    display ws-b.',
  ];
  const debugLines = (lines: string[]) => sourceWords(lines).slice(-2);

  test('sans clause WITH DEBUGGING MODE, une ligne `D` ou `d` est un commentaire, colonne 7 comprise', () => {
    expect(debugLines(program(['       SOURCE-COMPUTER. IBM-3090.']))).toEqual([
      [['sequence', '      '], ['comment', 'D'], ['comment', '    display ws-a.']],
      [['sequence', '      '], ['comment', 'd'], ['comment', '    display ws-b.']],
    ]);
  });

  test('avec la clause, une ligne `D` ou `d` est du code', () => {
    const code = (indicator: string, name: string) => [
      ['sequence', '      '],
      ['debug-indicator', indicator],
      ['keyword', 'display'],
      ['word', name],
      ['punctuation', '.'],
    ];

    for (const sourceComputer of [
      ['       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.'],
      ['       source-computer. ibm-3090 debugging mode.'],
      ['       SOURCE-COMPUTER. IBM-3090', '           WITH DEBUGGING', '           MODE.'],
    ]) {
      expect(debugLines(program(sourceComputer))).toEqual([code('D', 'ws-a'), code('d', 'ws-b')]);
    }
  });

  test('une clause commentée, ou écrite sur une ligne `D`, ne compte pas', () => {
    for (const sourceComputer of [
      ['       SOURCE-COMPUTER. IBM-3090', '      *    WITH DEBUGGING MODE', '           .'],
      ['       SOURCE-COMPUTER. IBM-3090', '      D    WITH DEBUGGING MODE', '           .'],
      ['       SOURCE-COMPUTER. IBM-3090 *> WITH DEBUGGING MODE', '           .'],
    ]) {
      expect(debugLines(program(sourceComputer))[0]).toEqual([['sequence', '      '], ['comment', 'D'], ['comment', '    display ws-a.']]);
    }
  });

  test('une copy, sans ENVIRONMENT DIVISION, n’a jamais la clause : ses lignes `D` sont des commentaires', () => {
    expect(sourceWords(['       01  WS-REC.', '      D    05  WS-TRACE PIC X.'])[1]).toEqual([
      ['sequence', '      '],
      ['comment', 'D'],
      ['comment', '    05  WS-TRACE PIC X.'],
    ]);
  });

  test('une ligne `D` blanche est une ligne blanche, et une ligne `D` de 7 caractères ne pose aucun problème', () => {
    expect(sourceWords([...program(['       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.']), '      D    ', '      D']).slice(-2)).toEqual([
      [['sequence', '      '], ['debug-indicator', 'D']],
      [['sequence', '      '], ['debug-indicator', 'D']],
    ]);
  });
});

describe('niveaux (LR, Level-numbers)', () => {
  /** Le premier jeton du code de chaque ligne. */
  const firstWords = (lines: string[]) => lines.map((_, index) => codeWords(lines, index)[1]);

  test('01 à 49, 66, 77 et 88, en tête d’une entrée, en zone A ou en zone B', () => {
    const lines = [
      '       DATA DIVISION.',
      '       WORKING-STORAGE SECTION.',
      '       01  WS-REC.',
      '           05  WS-CODE        VALUE SPACES.',
      '           5   ws-montant     value 10.',
      '               49  WS-FIN     VALUE ZERO.',
      '           88  WS-OK          VALUE 1 2',
      '               3 4.',
      '       77  WS-CPT             VALUE 0.',
      '       66  WS-ALIAS RENAMES WS-CODE.',
      '           50  WS-NON         VALUE 0.',
    ];

    expect(firstWords(lines).slice(2)).toEqual([
      ['level', '01'],
      ['level', '05'],
      ['level', '5'],
      ['level', '49'],
      ['level', '88'],
      ['number', '3'],
      ['level', '77'],
      ['level', '66'],
      ['number', '50'],
    ]);
  });

  test('une entrée qui suit une autre entrée sur la même ligne commence aussi par un niveau', () => {
    expect(codeWords(['       01  WS-A VALUE 1. 01 WS-B VALUE 2.'], 0)).toEqual([
      ['indicator', ' '],
      ['level', '01'],
      ['word', 'WS-A'],
      ['keyword', 'VALUE'],
      ['number', '1'],
      ['punctuation', '.'],
      ['level', '01'],
      ['word', 'WS-B'],
      ['keyword', 'VALUE'],
      ['number', '2'],
      ['punctuation', '.'],
    ]);
  });

  test('une copy sans DATA DIVISION a ses niveaux', () => {
    expect(firstWords(['       01  :PFX:-REC.', '           05  :PFX:-CODE VALUE 1.'])).toEqual([
      ['level', '01'],
      ['level', '05'],
    ]);
  });
});

describe('noms de paragraphes et de sections (LR, Sections and paragraphs)', () => {
  test('un nom en zone A suivi d’un point est un nom de paragraphe, en minuscules, avec `_`, ou tout en chiffres', () => {
    const lines = [
      '       PROCEDURE DIVISION.',
      '       0000-PRINCIPAL.',
      '       2000-traiter.',
      '       p_fin.',
      '       1000.',
      '       10.',
      '        P2. move 1 to ws-a.',
    ];

    expect(lines.slice(1).map((_, index) => codeWords(lines, index + 1)[1])).toEqual([
      ['paragraph-name', '0000-PRINCIPAL'],
      ['paragraph-name', '2000-traiter'],
      ['paragraph-name', 'p_fin'],
      ['paragraph-name', '1000'],
      ['paragraph-name', '10'],
      ['paragraph-name', 'P2'],
    ]);
  });

  test('un nom suivi de SECTION est un nom de section, même tout en chiffres et avec un numéro de priorité', () => {
    const lines = ['       PROCEDURE DIVISION.', '       1000-INIT SECTION.', '       9000 section 50.'];

    expect([codeWords(lines, 1), codeWords(lines, 2)]).toEqual([
      [['indicator', ' '], ['section-name', '1000-INIT'], ['keyword', 'SECTION'], ['punctuation', '.']],
      [['indicator', ' '], ['section-name', '9000'], ['keyword', 'section'], ['number', '50'], ['punctuation', '.']],
    ]);
  });

  test('un nom cité dans une instruction, ou un mot réservé en zone A, n’est pas un nom de paragraphe', () => {
    const lines = [
      '       IDENTIFICATION DIVISION.',
      '       PROGRAM-ID. PGMPARA.',
      '       DATA DIVISION.',
      '       WORKING-STORAGE SECTION.',
      '       PROCEDURE DIVISION.',
      '           PERFORM 1000-INIT THRU 1000-EXIT',
      '           MOVE WS-A TO WS-B.',
    ];

    expect(lines.map((_, index) => codeWords(lines, index).slice(1))).toEqual([
      [['keyword', 'IDENTIFICATION'], ['keyword', 'DIVISION'], ['punctuation', '.']],
      [['keyword', 'PROGRAM-ID'], ['punctuation', '.'], ['word', 'PGMPARA'], ['punctuation', '.']],
      [['keyword', 'DATA'], ['keyword', 'DIVISION'], ['punctuation', '.']],
      [['keyword', 'WORKING-STORAGE'], ['keyword', 'SECTION'], ['punctuation', '.']],
      [['keyword', 'PROCEDURE'], ['keyword', 'DIVISION'], ['punctuation', '.']],
      [['keyword', 'PERFORM'], ['word', '1000-INIT'], ['keyword', 'THRU'], ['word', '1000-EXIT']],
      [['keyword', 'MOVE'], ['word', 'WS-A'], ['keyword', 'TO'], ['word', 'WS-B'], ['punctuation', '.']],
    ]);
  });

  test('une copy de procédure, sans PROCEDURE DIVISION, a ses noms de paragraphes', () => {
    expect(codeWords(['       9100-CONTROLER.', '           CONTINUE.'], 0)).toEqual([
      ['indicator', ' '],
      ['paragraph-name', '9100-CONTROLER'],
      ['punctuation', '.'],
    ]);
  });
});

describe('clause PICTURE (LR, PICTURE clause ; PICTURE character-strings)', () => {
  const clause = (line: string) => words(line).slice(4);

  test('le motif suit PIC ou PICTURE [IS] ; le point final de la clause, suivi d’un espace, n’en fait pas partie', () => {
    expect(clause('           05  WS-MONTANT PIC S9(7)V99 COMP-3.')).toEqual([
      ['keyword', 'PIC'],
      ['picture', 'S9(7)V99'],
      ['keyword', 'COMP-3'],
      ['punctuation', '.'],
    ]);
    expect(clause('           05  ws-lib     pic x(10).')).toEqual([['keyword', 'pic'], ['picture', 'x(10)'], ['punctuation', '.']]);
    expect(clause('           05  WS-TAUX    PICTURE IS 9.99.')).toEqual([
      ['keyword', 'PICTURE'],
      ['keyword', 'IS'],
      ['picture', '9.99'],
      ['punctuation', '.'],
    ]);
    expect(clause('           05  WS-ED      PIC $$$,$$9.99- VALUE ZERO.')).toEqual([
      ['keyword', 'PIC'],
      ['picture', '$$$,$$9.99-'],
      ['keyword', 'VALUE'],
      ['keyword', 'ZERO'],
      ['punctuation', '.'],
    ]);
    expect(clause('           05  WS-C       PIC X(5), VALUE "A".')).toEqual([
      ['keyword', 'PIC'],
      ['picture', 'X(5)'],
      ['punctuation', ','],
      ['keyword', 'VALUE'],
      ['string', '"A"'],
      ['punctuation', '.'],
    ]);
  });

  test('avec DECIMAL-POINT IS COMMA, la virgule décimale et le point d’insertion restent dans le motif', () => {
    const lines = [
      '       ENVIRONMENT DIVISION.',
      '       CONFIGURATION SECTION.',
      '       SPECIAL-NAMES. DECIMAL-POINT IS COMMA.',
      '       DATA DIVISION.',
      '       01  WS-MONTANT PIC ZZ.ZZ9,99 VALUE 1,5.',
    ];

    expect(codeWords(lines, 4).slice(3)).toEqual([
      ['keyword', 'PIC'],
      ['picture', 'ZZ.ZZ9,99'],
      ['keyword', 'VALUE'],
      ['number', '1,5'],
      ['punctuation', '.'],
    ]);
  });

  test('le motif peut être sur la ligne suivante', () => {
    expect(sourceWords(['           05  WS-A PIC', '               X(5).'])[1]).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['picture', 'X(5)'],
      ['punctuation', '.'],
    ]);
  });
});

describe('COPY … REPLACING, pseudo-texte et marqueurs :XXXXXX: (LR, COPY statement ; REPLACE statement)', () => {
  test('le marqueur :XXXXXX: d’une partie de mot est un jeton à part, collé au reste du mot', () => {
    const tagged = (line: string) => codeWords([line], 0).slice(1);

    expect(tagged('       01  :TAG:-REC.')).toEqual([['level', '01'], ['copy-tag', ':TAG:'], ['word', '-REC'], ['punctuation', '.']]);
    expect(tagged('           05  A:BCDEFG: PIC X.')).toEqual([
      ['level', '05'],
      ['word', 'A'],
      ['copy-tag', ':BCDEFG:'],
      ['keyword', 'PIC'],
      ['picture', 'X'],
      ['punctuation', '.'],
    ]);
    expect(tagged('           move ws-:suf: to :pfx:-cpt')).toEqual([
      ['keyword', 'move'],
      ['word', 'ws-'],
      ['copy-tag', ':suf:'],
      ['keyword', 'to'],
      ['copy-tag', ':pfx:'],
      ['word', '-cpt'],
    ]);
  });

  test('un nom de paragraphe qui porte un marqueur reste un nom de paragraphe', () => {
    expect(codeWords(['       :PFX:-INIT.'], 0).slice(1)).toEqual([
      ['copy-tag', ':PFX:'],
      ['paragraph-name', '-INIT'],
      ['punctuation', '.'],
    ]);
  });

  test('les deux-points d’une référence partielle ne forment pas un marqueur', () => {
    expect(words('           move ws-a(1:5) to ws-b(ws-i:ws-l)').slice(2)).toEqual([
      ['keyword', 'move'],
      ['word', 'ws-a'],
      ['punctuation', '('],
      ['number', '1'],
      ['punctuation', ':'],
      ['number', '5'],
      ['punctuation', ')'],
      ['keyword', 'to'],
      ['word', 'ws-b'],
      ['punctuation', '('],
      ['word', 'ws-i'],
      ['punctuation', ':'],
      ['word', 'ws-l'],
      ['punctuation', ')'],
    ]);
  });

  test('le pseudo-texte va d’un `==` au suivant ; les littéraux et les marqueurs qu’il contient gardent leur catégorie', () => {
    expect(words('           COPY PAYLIB REPLACING ==:TAG:== BY ==Payroll==.').slice(2)).toEqual([
      ['keyword', 'COPY'],
      ['word', 'PAYLIB'],
      ['keyword', 'REPLACING'],
      ['pseudo-text', '=='],
      ['copy-tag', ':TAG:'],
      ['pseudo-text', '=='],
      ['keyword', 'BY'],
      ['pseudo-text', '=='],
      ['pseudo-text', 'Payroll'],
      ['pseudo-text', '=='],
      ['punctuation', '.'],
    ]);
  });

  test('le pseudo-texte peut s’étendre sur plusieurs lignes, et le pseudo-texte vide ==== est permis', () => {
    const lines = ["           REPLACE ==MOVE 'A'", '               TO WS-B== BY ====.', '           MOVE 1 TO WS-C.'];

    expect(lines.map((_, index) => codeWords(lines, index).slice(1))).toEqual([
      [['keyword', 'REPLACE'], ['pseudo-text', '=='], ['pseudo-text', 'MOVE'], ['string', "'A'"]],
      [['pseudo-text', 'TO'], ['pseudo-text', 'WS-B'], ['pseudo-text', '=='], ['keyword', 'BY'], ['pseudo-text', '=='], ['pseudo-text', '=='], ['punctuation', '.']],
      [['keyword', 'MOVE'], ['number', '1'], ['keyword', 'TO'], ['word', 'WS-C'], ['punctuation', '.']],
    ]);
  });

  test('LEADING et TRAILING remplacent une partie de mot', () => {
    expect(words('           COPY CPYCLI REPLACING LEADING ==WS-== BY ==LK-==').slice(4)).toEqual([
      ['keyword', 'REPLACING'],
      ['keyword', 'LEADING'],
      ['pseudo-text', '=='],
      ['pseudo-text', 'WS-'],
      ['pseudo-text', '=='],
      ['keyword', 'BY'],
      ['pseudo-text', '=='],
      ['pseudo-text', 'LK-'],
      ['pseudo-text', '=='],
    ]);
    expect(words('               TRAILING ==-IN== BY ==-OUT==.').slice(2, 4)).toEqual([
      ['keyword', 'TRAILING'],
      ['pseudo-text', '=='],
    ]);
  });
});

describe('directives de compilation (LR, Compiler-directing statements ; Compiler directives)', () => {
  test('une directive `>>` occupe toute la ligne', () => {
    expect(words('       >>CALLINTERFACE DYNAMIC').slice(2)).toEqual([
      ['directive', '>>CALLINTERFACE'],
      ['directive', 'DYNAMIC'],
    ]);
  });

  test('CBL ou PROCESS avant l’IDENTIFICATION DIVISION : la ligne d’options, dès la colonne 8 ou dès la colonne 1', () => {
    expect(sourceWords(['       PROCESS NODYNAM,APOST', '       cbl xref', 'CBL XREF,MAP', '       IDENTIFICATION DIVISION.']).slice(0, 3)).toEqual([
      [['sequence', '      '], ['indicator', ' '], ['directive', 'PROCESS'], ['directive', 'NODYNAM,APOST']],
      [['sequence', '      '], ['indicator', ' '], ['directive', 'cbl'], ['directive', 'xref']],
      [['sequence', 'CBL XR'], ['directive', 'E'], ['directive', 'F,MAP']],
    ]);
  });

  test('PROCESS n’est pas un mot réservé : après l’en-tête de division, c’est un nom', () => {
    expect(codeWords(['       IDENTIFICATION DIVISION.', '       PROCEDURE DIVISION.', '       PROCESS.'], 2)).toEqual([
      ['indicator', ' '],
      ['paragraph-name', 'PROCESS'],
      ['punctuation', '.'],
    ]);
  });

  test('*CBL ou *CONTROL, dès la colonne 7, est une directive et non un commentaire', () => {
    expect(words('      *CBL NOSOURCE')).toEqual([['sequence', '      '], ['directive', '*'], ['directive', 'CBL'], ['directive', 'NOSOURCE']]);
    expect(words('           *control nolist.').slice(2)).toEqual([['directive', '*control'], ['directive', 'nolist'], ['punctuation', '.']]);
    expect(words('      *CBLX')).toEqual([['sequence', '      '], ['comment', '*'], ['comment', 'CBLX']]);
  });

  test('EJECT, SKIP1 à SKIP3 et TITLE sont des directives, seules sur leur ligne', () => {
    expect(words('           EJECT').slice(2)).toEqual([['directive', 'EJECT']]);
    expect(words('       skip2.').slice(2)).toEqual([['directive', 'skip2'], ['punctuation', '.']]);
    expect(words("           TITLE 'Etat des comptes'.").slice(2)).toEqual([
      ['directive', 'TITLE'],
      ['string', "'Etat des comptes'"],
      ['punctuation', '.'],
    ]);
  });

  test('une directive entre deux entrées de données ne les empêche pas de commencer par un niveau', () => {
    const lines = ['       01  WS-A VALUE 1.', '           EJECT', "           TITLE 'Suite'", '       >>DATA 31', '       01  WS-B VALUE 2.'];

    expect(codeWords(lines, 4)[1]).toEqual(['level', '01']);
  });
});

describe('mots dépendant du contexte (LR, Context-sensitive words)', () => {
  test('ils sont réservés dans leur construction', () => {
    const lines = [
      '       PROCEDURE DIVISION.',
      '           EXIT PARAGRAPH',
      '           EXIT PERFORM CYCLE',
      '           ACCEPT WS-DATE FROM DATE YYYYMMDD',
      '           ACCEPT WS-JOUR FROM DAY',
      '               YYYYDDD',
      "           JSON GENERATE WS-DOC FROM WS-REC NAME OF WS-A IS 'id'.",
    ];

    expect([codeWords(lines, 1).at(-1), codeWords(lines, 2).at(-1), codeWords(lines, 3).at(-1), codeWords(lines, 5).at(-1)]).toEqual([
      ['keyword', 'PARAGRAPH'],
      ['keyword', 'CYCLE'],
      ['keyword', 'YYYYMMDD'],
      ['keyword', 'YYYYDDD'],
    ]);
    expect(codeWords(lines, 6)[6]).toEqual(['keyword', 'NAME']);
  });

  test('ailleurs, ce sont des noms, comme les mots qu’IBM pourrait réserver un jour', () => {
    const lines = [
      '       PROCEDURE DIVISION.',
      '           ACCEPT WS-DATE FROM DATE',
      '           MOVE YYYYMMDD TO NAME.',
      '           MOVE CURSOR TO CONSTANT.',
    ];

    expect([codeWords(lines, 2), codeWords(lines, 3)]).toEqual([
      [['indicator', ' '], ['keyword', 'MOVE'], ['word', 'YYYYMMDD'], ['keyword', 'TO'], ['word', 'NAME'], ['punctuation', '.']],
      [['indicator', ' '], ['keyword', 'MOVE'], ['word', 'CURSOR'], ['keyword', 'TO'], ['word', 'CONSTANT'], ['punctuation', '.']],
    ]);
  });
});

describe('entrées de commentaire (LR, IDENTIFICATION DIVISION, Optional paragraphs)', () => {
  test('après AUTHOR., INSTALLATION., DATE-WRITTEN., DATE-COMPILED. ou SECURITY., la zone B est un commentaire, jusqu’à la prochaine ligne écrite en zone A', () => {
    const lines = [
      '       IDENTIFICATION DIVISION.',
      '       PROGRAM-ID. PGMAUT.',
      `       AUTHOR. J. D'ARC, equipe "facturation".`,
      '                 suite du commentaire 01 MOVE.',
      '       DATE-WRITTEN. 01/02/26.',
      '       ENVIRONMENT DIVISION.',
    ];

    expect(lines.slice(2).map((_, index) => codeWords(lines, index + 2).slice(1))).toEqual([
      [['keyword', 'AUTHOR'], ['punctuation', '.'], ['comment', `J. D'ARC, equipe "facturation".`]],
      [['comment', 'suite du commentaire 01 MOVE.']],
      [['keyword', 'DATE-WRITTEN'], ['punctuation', '.'], ['comment', '01/02/26.']],
      [['keyword', 'ENVIRONMENT'], ['keyword', 'DIVISION'], ['punctuation', '.']],
    ]);
  });
});

describe('blocs EXEC … END-EXEC (PG, Coding SQL statements ; Coding CICS statements)', () => {
  const lines = [
    '       PROCEDURE DIVISION.',
    '           EXEC SQL',
    '               DELETE FROM TCLIENT',
    "               WHERE ID = 1000 AND LIB = 'a'",
    '      *        commentaire dans le bloc',
    '           END-EXEC.',
    '           EXEC DLI GU USING PCB(1) END-EXEC',
    '       1000-SUITE.',
  ];

  test('EXEC, le langage et END-EXEC sont des mots réservés ; les règles COBOL ne s’appliquent pas dans le bloc', () => {
    expect(lines.slice(1).map((_, index) => codeWords(lines, index + 1).slice(1))).toEqual([
      [['keyword', 'EXEC'], ['keyword', 'SQL']],
      [['sql-keyword', 'DELETE'], ['sql-keyword', 'FROM'], ['word', 'TCLIENT']],
      [
        ['sql-keyword', 'WHERE'],
        ['word', 'ID'],
        ['punctuation', '='],
        ['number', '1000'],
        ['sql-keyword', 'AND'],
        ['word', 'LIB'],
        ['punctuation', '='],
        ['string', "'a'"],
      ],
      [['comment', '        commentaire dans le bloc']],
      [['keyword', 'END-EXEC'], ['punctuation', '.']],
      [
        ['keyword', 'EXEC'],
        ['keyword', 'DLI'],
        ['word', 'GU'],
        ['word', 'USING'],
        ['word', 'PCB'],
        ['punctuation', '('],
        ['number', '1'],
        ['punctuation', ')'],
        ['keyword', 'END-EXEC'],
      ],
      [['paragraph-name', '1000-SUITE'], ['punctuation', '.']],
    ]);
  });

  test('l’état dit quel bloc EXEC est ouvert, d’une ligne à l’autre', () => {
    expect(stateAfter(lines.slice(0, 3)).exec).toBe('sql');
    expect(stateAfter(lines.slice(0, 6)).exec).toBe('none');
    expect(stateAfter(['           EXEC CICS', '               SEND MAP']).exec).toBe('cics');
    expect(stateAfter(['           EXEC SQLIMS']).exec).toBe('other');
  });
});

/** Les jetons, sans les blancs ni la colonne 7, de chaque ligne d'un bloc EXEC ouvert en PROCEDURE DIVISION. */
function execWords(block: readonly string[]): Lexeme[][] {
  const lines = ['       PROCEDURE DIVISION.', ...block];
  return block.map((_, index) => codeWords(lines, index + 1).slice(1));
}

describe('EXEC SQL : les mots de Db2 13 for z/OS (SQL Reference)', () => {
  test('mots réservés, mots-clés des instructions et types de données sont des mots SQL ; tables, colonnes et curseurs sont des noms', () => {
    expect(
      execWords([
        '           EXEC SQL',
        '               DECLARE C-CLI CURSOR WITH HOLD FOR',
        '               SELECT NOM, ADRESSE FROM TCLIENT',
        '               WHERE ID BETWEEN 1 AND 99',
        '               ORDER BY NOM DESC FETCH FIRST 10 ROWS ONLY',
        '               WITH UR',
        '           END-EXEC',
      ]),
    ).toEqual([
      [['keyword', 'EXEC'], ['keyword', 'SQL']],
      [['sql-keyword', 'DECLARE'], ['word', 'C-CLI'], ['sql-keyword', 'CURSOR'], ['sql-keyword', 'WITH'], ['sql-keyword', 'HOLD'], ['sql-keyword', 'FOR']],
      [['sql-keyword', 'SELECT'], ['word', 'NOM'], ['punctuation', ','], ['word', 'ADRESSE'], ['sql-keyword', 'FROM'], ['word', 'TCLIENT']],
      [['sql-keyword', 'WHERE'], ['word', 'ID'], ['sql-keyword', 'BETWEEN'], ['number', '1'], ['sql-keyword', 'AND'], ['number', '99']],
      [
        ['sql-keyword', 'ORDER'],
        ['sql-keyword', 'BY'],
        ['word', 'NOM'],
        ['sql-keyword', 'DESC'],
        ['sql-keyword', 'FETCH'],
        ['sql-keyword', 'FIRST'],
        ['number', '10'],
        ['sql-keyword', 'ROWS'],
        ['sql-keyword', 'ONLY'],
      ],
      [['sql-keyword', 'WITH'], ['sql-keyword', 'UR']],
      [['keyword', 'END-EXEC']],
    ]);
  });

  test('les mots SQL sont insensibles à la casse, et les types d’une table déclarée en sont (DECLARE TABLE, DCLGEN)', () => {
    const lines = [
      '       WORKING-STORAGE SECTION.',
      '           exec sql declare tclient table',
      '           ( id integer not null,',
      '             nom varchar(30),',
      '             maj timestamp with default',
      '           ) end-exec.',
    ];

    expect(lines.slice(1).map((_, index) => codeWords(lines, index + 1).slice(1))).toEqual([
      [['keyword', 'exec'], ['keyword', 'sql'], ['sql-keyword', 'declare'], ['word', 'tclient'], ['sql-keyword', 'table']],
      [['punctuation', '('], ['word', 'id'], ['sql-keyword', 'integer'], ['sql-keyword', 'not'], ['sql-keyword', 'null'], ['punctuation', ',']],
      [['word', 'nom'], ['sql-keyword', 'varchar'], ['punctuation', '('], ['number', '30'], ['punctuation', ')'], ['punctuation', ',']],
      [['word', 'maj'], ['sql-keyword', 'timestamp'], ['sql-keyword', 'with'], ['sql-keyword', 'default']],
      [['punctuation', ')'], ['keyword', 'end-exec'], ['punctuation', '.']],
    ]);
  });

  test('une variable hôte est le deux-points et le nom COBOL qui le suit, qualifié ou non, avec son indicateur (Db2, host-variable)', () => {
    expect(
      execWords([
        '           EXEC SQL SELECT NOM, ADRESSE',
        '               INTO :WS-NOM:WS-NOM-IND, :WS-ADR INDICATOR :WS-ADR-IND',
        '               FROM TCLIENT WHERE ID = :WS-CLIENT.WS-ID',
        '           END-EXEC',
      ]).slice(1, 3),
    ).toEqual([
      [
        ['sql-keyword', 'INTO'],
        ['host-variable', ':WS-NOM'],
        ['host-variable', ':WS-NOM-IND'],
        ['punctuation', ','],
        ['host-variable', ':WS-ADR'],
        ['sql-keyword', 'INDICATOR'],
        ['host-variable', ':WS-ADR-IND'],
      ],
      [['sql-keyword', 'FROM'], ['word', 'TCLIENT'], ['sql-keyword', 'WHERE'], ['word', 'ID'], ['punctuation', '='], ['host-variable', ':WS-CLIENT.WS-ID']],
    ]);
  });

  test('un marqueur :XXXXXX: reste un marqueur de copy dans le bloc, et peut entrer dans le nom d’une variable hôte', () => {
    // :TAG: suivi d'un tiret ou d'un séparateur est un marqueur (LR, COPY statement) ; suivi d'une lettre,
    // c'est une variable hôte et son indicateur (:WS-NOM:WS-IND).
    expect(
      execWords([
        '           EXEC SQL SELECT :PFX:-NOM, COL-:PFX: FROM :PFX:-TABLE',
        '               INTO :WS-:PFX:-NOM, ::PFX:-ADR END-EXEC',
        '           MOVE :PFX:-NOM TO WS-NOM',
      ]),
    ).toEqual([
      [
        ['keyword', 'EXEC'],
        ['keyword', 'SQL'],
        ['sql-keyword', 'SELECT'],
        ['copy-tag', ':PFX:'],
        ['word', '-NOM'],
        ['punctuation', ','],
        ['word', 'COL-'],
        ['copy-tag', ':PFX:'],
        ['sql-keyword', 'FROM'],
        ['copy-tag', ':PFX:'],
        ['word', '-TABLE'],
      ],
      [
        ['sql-keyword', 'INTO'],
        ['host-variable', ':WS-'],
        ['copy-tag', ':PFX:'],
        ['host-variable', '-NOM'],
        ['punctuation', ','],
        ['host-variable', ':'],
        ['copy-tag', ':PFX:'],
        ['host-variable', '-ADR'],
        ['keyword', 'END-EXEC'],
      ],
      [['keyword', 'MOVE'], ['copy-tag', ':PFX:'], ['word', '-NOM'], ['keyword', 'TO'], ['word', 'WS-NOM']],
    ]);
  });

  test('-- précédé d’un espace commence un commentaire SQL jusqu’à la fin de la ligne (Db2, SQL comments : « In COBOL, a space must precede the two hyphens »)', () => {
    expect(
      execWords([
        '           EXEC SQL',
        "               -- l'adresse du client",
        '               SELECT ADRESSE INTO :WS-ADR -- et rien d’autre',
        '               FROM TCLIENT WHERE ID IN (1, 2)-- sans espace',
        '           END-EXEC',
      ]),
    ).toEqual([
      [['keyword', 'EXEC'], ['keyword', 'SQL']],
      [['comment', "-- l'adresse du client"]],
      [['sql-keyword', 'SELECT'], ['word', 'ADRESSE'], ['sql-keyword', 'INTO'], ['host-variable', ':WS-ADR'], ['comment', '-- et rien d’autre']],
      [
        ['sql-keyword', 'FROM'],
        ['word', 'TCLIENT'],
        ['sql-keyword', 'WHERE'],
        ['word', 'ID'],
        ['sql-keyword', 'IN'],
        ['punctuation', '('],
        ['number', '1'],
        ['punctuation', ','],
        ['number', '2'],
        ['punctuation', ')'],
        ['punctuation', '-'],
        ['punctuation', '-'],
        ['word', 'sans'],
        ['word', 'espace'],
      ],
      [['keyword', 'END-EXEC']],
    ]);
  });

  test('EXEC SQL INCLUDE, l’équivalent d’un COPY (PG, Using SQL INCLUDE) : INCLUDE et SQLCA sont des mots SQL, le membre un nom ; le COBOL reprend après END-EXEC', () => {
    const lines = [
      '       WORKING-STORAGE SECTION.',
      '           EXEC SQL INCLUDE SQLCA END-EXEC.',
      '           EXEC SQL',
      '               INCLUDE CPYCLI',
      '           END-EXEC.',
      '       01  WS-A  PIC X.',
    ];

    expect(lines.slice(1).map((_, index) => codeWords(lines, index + 1).slice(1))).toEqual([
      [['keyword', 'EXEC'], ['keyword', 'SQL'], ['sql-keyword', 'INCLUDE'], ['sql-keyword', 'SQLCA'], ['keyword', 'END-EXEC'], ['punctuation', '.']],
      [['keyword', 'EXEC'], ['keyword', 'SQL']],
      [['sql-keyword', 'INCLUDE'], ['word', 'CPYCLI']],
      [['keyword', 'END-EXEC'], ['punctuation', '.']],
      [['level', '01'], ['word', 'WS-A'], ['keyword', 'PIC'], ['picture', 'X'], ['punctuation', '.']],
    ]);
  });

  test('un bloc sur plusieurs lignes est suivi par l’état : lignes de commentaire, commentaires SQL et littéral continué (Db2 : mêmes règles qu’en COBOL)', () => {
    const update = "               UPDATE TCLIENT SET LIB = 'debut d''un libelle continue".padEnd(72);
    const block = [
      '           EXEC SQL',
      "      *        l'état reste celui du bloc",
      update,
      "      -        'fin' -- WHERE est sur la ligne suivante",
      '               WHERE ID = :WS-ID',
      '           END-EXEC',
      '           MOVE ZERO TO WS-ID.',
    ];

    expect(execWords(block).slice(2)).toEqual([
      [
        ['sql-keyword', 'UPDATE'],
        ['word', 'TCLIENT'],
        ['sql-keyword', 'SET'],
        ['word', 'LIB'],
        ['punctuation', '='],
        // Resté ouvert, le littéral va jusqu'à la colonne 72, blancs compris.
        ['string', update.slice(update.indexOf("'"))],
      ],
      [['string', "'fin'"], ['comment', '-- WHERE est sur la ligne suivante']],
      [['sql-keyword', 'WHERE'], ['word', 'ID'], ['punctuation', '='], ['host-variable', ':WS-ID']],
      [['keyword', 'END-EXEC']],
      [['keyword', 'MOVE'], ['keyword', 'ZERO'], ['keyword', 'TO'], ['word', 'WS-ID'], ['punctuation', '.']],
    ]);
    expect(block.map((_, index) => stateAfter(['       PROCEDURE DIVISION.', ...block.slice(0, index + 1)]).exec)).toEqual([
      'sql',
      'sql',
      'sql',
      'sql',
      'sql',
      'none',
      'none',
    ]);
  });
});

describe('EXEC CICS : les commandes et options de CICS TS 6.x (API Reference, System Programming Reference)', () => {
  test('commandes et options sont des mots CICS ; leurs arguments, entre parenthèses, des littéraux et des noms', () => {
    expect(
      execWords([
        "           EXEC CICS READ FILE('CLIENTS') INTO(WS-CLIENT)",
        '                RIDFLD(WS-CLE) UPDATE RESP(WS-RESP)',
        '           END-EXEC',
        "           EXEC CICS SEND MAP('MAP1') MAPSET('SET1') ERASE END-EXEC",
      ]),
    ).toEqual([
      [
        ['keyword', 'EXEC'],
        ['keyword', 'CICS'],
        ['cics-keyword', 'READ'],
        ['cics-keyword', 'FILE'],
        ['punctuation', '('],
        ['string', "'CLIENTS'"],
        ['punctuation', ')'],
        ['cics-keyword', 'INTO'],
        ['punctuation', '('],
        ['word', 'WS-CLIENT'],
        ['punctuation', ')'],
      ],
      [
        ['cics-keyword', 'RIDFLD'],
        ['punctuation', '('],
        ['word', 'WS-CLE'],
        ['punctuation', ')'],
        ['cics-keyword', 'UPDATE'],
        ['cics-keyword', 'RESP'],
        ['punctuation', '('],
        ['word', 'WS-RESP'],
        ['punctuation', ')'],
      ],
      [['keyword', 'END-EXEC']],
      [
        ['keyword', 'EXEC'],
        ['keyword', 'CICS'],
        ['cics-keyword', 'SEND'],
        ['cics-keyword', 'MAP'],
        ['punctuation', '('],
        ['string', "'MAP1'"],
        ['punctuation', ')'],
        ['cics-keyword', 'MAPSET'],
        ['punctuation', '('],
        ['string', "'SET1'"],
        ['punctuation', ')'],
        ['cics-keyword', 'ERASE'],
        ['keyword', 'END-EXEC'],
      ],
    ]);
  });

  test('un argument est une valeur COBOL, sur une ou plusieurs lignes : ses noms restent des noms, même homonymes d’une option, et LENGTH OF, ADDRESS OF sont des mots réservés COBOL', () => {
    expect(
      execWords([
        "           EXEC CICS LINK PROGRAM('PGMB') COMMAREA(COMMAREA)",
        '                LENGTH(LENGTH OF',
        '                       COMMAREA) SET(ADDRESS OF LK-ZONE)',
        '           END-EXEC',
      ]).slice(1, 3),
    ).toEqual([
      [['cics-keyword', 'LENGTH'], ['punctuation', '('], ['keyword', 'LENGTH'], ['keyword', 'OF']],
      [
        ['word', 'COMMAREA'],
        ['punctuation', ')'],
        ['cics-keyword', 'SET'],
        ['punctuation', '('],
        ['keyword', 'ADDRESS'],
        ['keyword', 'OF'],
        ['word', 'LK-ZONE'],
        ['punctuation', ')'],
      ],
    ]);
    expect(execWords(["           EXEC CICS ASKTIME ABSTIME(ABSTIME) END-EXEC"])[0]!.slice(2)).toEqual([
      ['cics-keyword', 'ASKTIME'],
      ['cics-keyword', 'ABSTIME'],
      ['punctuation', '('],
      ['word', 'ABSTIME'],
      ['punctuation', ')'],
      ['keyword', 'END-EXEC'],
    ]);
  });

  test('les conditions de HANDLE CONDITION, les touches de HANDLE AID et les commandes système en sont aussi ; un mot que CICS ignore reste un nom', () => {
    expect(
      execWords([
        '           EXEC CICS HANDLE CONDITION NOTFND(9000-ABS) ERROR(9999-ERR)',
        '           END-EXEC',
        '           EXEC CICS HANDLE AID PF3(8000-FIN) CLEAR(8000-FIN) END-EXEC',
        '           EXEC CICS INQUIRE PROGRAM(WS-PGM) STATUS(WS-STATUT) END-EXEC',
        '           exec cics xctl program(ws-pgm) mapp end-exec',
      ]).map((line) => line.filter(([kind]) => kind !== 'punctuation').slice(2)),
    ).toEqual([
      [['cics-keyword', 'HANDLE'], ['cics-keyword', 'CONDITION'], ['cics-keyword', 'NOTFND'], ['word', '9000-ABS'], ['cics-keyword', 'ERROR'], ['word', '9999-ERR']],
      [],
      [['cics-keyword', 'HANDLE'], ['cics-keyword', 'AID'], ['cics-keyword', 'PF3'], ['word', '8000-FIN'], ['cics-keyword', 'CLEAR'], ['word', '8000-FIN'], ['keyword', 'END-EXEC']],
      [['cics-keyword', 'INQUIRE'], ['cics-keyword', 'PROGRAM'], ['word', 'WS-PGM'], ['cics-keyword', 'STATUS'], ['word', 'WS-STATUT'], ['keyword', 'END-EXEC']],
      [['cics-keyword', 'xctl'], ['cics-keyword', 'program'], ['word', 'ws-pgm'], ['word', 'mapp'], ['keyword', 'end-exec']],
    ]);
  });
});

describe('mots réservés de tous les langages (ADR-0005 : l’appariement les ignore)', () => {
  test('les mots réservés COBOL, SQL et CICS le sont ; une variable hôte est un nom, comme un marqueur ou un nom COBOL', () => {
    const kinds = ['keyword', 'sql-keyword', 'cics-keyword', 'host-variable', 'word', 'copy-tag'] as const;

    expect(kinds.filter((kind) => isReservedKind(kind))).toEqual(['keyword', 'sql-keyword', 'cics-keyword']);
  });
});
