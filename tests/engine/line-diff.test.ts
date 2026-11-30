// Le diff ligne à ligne d'un change set : histogram, Myers de repli à coût borné, compaction.
// Les résultats attendus des scénarios viennent de la recherche (docs/research/diff-net-algorithme-
// et-cas-de-test.md, §4, familles G, H et I) et ont été vérifiés avec `git diff --histogram` (git 2.56).

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type Difference } from '../../src/engine/index.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';

function differences(before: readonly string[], after: readonly string[]): readonly Difference[] {
  return computeNetDiff({ changeSets: [{ before: text(before), after: text(after) }] }).differences;
}

function addition(baseAt: number, afterStart: number, afterEnd: number): Difference {
  return { kind: 'addition', base: { start: baseAt, end: baseAt }, after: { start: afterStart, end: afterEnd } };
}

/** Un bloc `IF … END-IF` qui signale une erreur, comme ceux de 2000-TRAITER. */
function errorBlock(condition: string, code: string): string[] {
  return [
    `           IF ${condition}`,
    `              MOVE '${code}' TO WS-ERR`,
    '              PERFORM 9000-ERREUR',
    '           END-IF',
  ];
}

describe('diff histogram', () => {
  test('les lignes rares servent d’ancres : un bloc supprimé et un paragraphe ajouté restent deux différences entières', () => {
    // Le Work Item supprime le premier bloc IF de 1100-TRAITER et ajoute ensuite un paragraphe
    // 1200-CONTROLER dont le bloc IF ressemble aux deux autres. Myers, qui minimise le nombre de lignes
    // changées, recoupe les trois blocs et entrelace trois modifications sans rapport avec le travail fait.
    const head = ['       PROCEDURE DIVISION.', '       1000-INIT.', '           MOVE SPACES TO WS-CLIENT', '           .', '      *'];
    const tail = ['       9000-ERREUR.', '           DISPLAY WS-ERR', '           .'];
    const before = [
      ...head,
      '       1100-TRAITER.',
      ...spacesCheck('WS-CLIENT', 'WS-LIB'),
      ...spacesCheck('WS-COMPTE', 'WS-COMPTE'),
      '           .',
      '      *',
      ...tail,
    ];
    const after = [
      ...head,
      '       1100-TRAITER.',
      ...spacesCheck('WS-COMPTE', 'WS-COMPTE'),
      '           .',
      '      *',
      '       1200-CONTROLER.',
      '           MOVE ZERO TO WS-TOTAL',
      ...spacesCheck('WS-COMPTE', 'WS-LIB'),
      '           .',
      '      *',
      ...tail,
    ];

    expect(differences(before, after)).toEqual([
      { kind: 'deletion', base: { start: 6, end: 10 }, after: { start: 6, end: 6 } },
      addition(15, 11, 19),
    ]);
  });
});

/** Un bloc `IF … END-IF` qui contrôle qu'une donnée est à blanc. */
function spacesCheck(name: string, cleared: string): string[] {
  return [
    `           IF ${name} = SPACES`,
    `              MOVE SPACES TO ${cleared}`,
    '              PERFORM 9000-ERREUR',
    '           END-IF',
  ];
}

describe('placement des différences sur des lignes répétitives', () => {
  test('G1 : un bloc IF inséré entre deux blocs semblables est placé après le premier END-IF', () => {
    const head = PGM0_LINES.slice(0, 13);
    const tail = PGM0_LINES.slice(17);
    const before = [...head, ...errorBlock('WS-CODE = SPACES', 'E001'), ...errorBlock('WS-MONTANT < ZERO', 'E002'), ...tail];
    const after = [
      ...head,
      ...errorBlock('WS-CODE = SPACES', 'E001'),
      ...errorBlock('WS-DATE = SPACES', 'E003'),
      ...errorBlock('WS-MONTANT < ZERO', 'E002'),
      ...tail,
    ];

    expect(differences(before, after)).toEqual([addition(17, 17, 21)]);
  });

  test('G2 : un paragraphe inséré devant un paragraphe de même forme commence à son séparateur et finit à son `*`', () => {
    const before = [...SEPARATED_HEAD, ...separatedParagraph('2000-A', 'SPACES'), ...separatedParagraph('3000-B', 'ZERO')];
    const after = [
      ...SEPARATED_HEAD,
      ...separatedParagraph('2000-A', 'SPACES'),
      ...separatedParagraph('2500-C', 'LOW-VALUE'),
      ...separatedParagraph('3000-B', 'ZERO'),
    ];

    // Le bloc pourrait aussi aller de `2500-C.` au séparateur de 3000-B : l'indentation, mesurée
    // depuis la colonne 7, désigne le séparateur comme début de paragraphe.
    expect(differences(before, after)).toEqual([addition(13, 13, 20)]);
  });

  test('G4 : dans le motif `* . * * * . * * *`, remplacer un `*` ne change qu’une ligne de chaque côté', () => {
    // Histogram s'ancre sur `* . * * *` et marque 4 lignes de chaque côté ; le glissement fusionne ces
    // groupes, qu'on re-diffe alors (git e417277, dans git 2.54).
    const before = [STAR, PERIOD, STAR, STAR, STAR, PERIOD, STAR, STAR, STAR];
    const after = [STAR, PERIOD, STAR, '           MOVE ZERO TO WS-X', STAR, PERIOD, STAR, STAR, STAR];

    expect(differences(before, after)).toEqual([
      { kind: 'modification', base: { start: 3, end: 4 }, after: { start: 3, end: 4 } },
    ]);
  });

  test('le re-diff des groupes déplacés vaut dans les deux sens, ajout comme suppression', () => {
    const block = ['           MOVE SPACES TO WS-LIB', '           MOVE ZERO TO WS-CPT', '           ADD 1 TO WS-CPT'];
    const before = [...block, ...block, ...block];
    const after = [
      ...block,
      '           MOVE SPACES TO WS-LIB-1',
      '           MOVE SPACES TO WS-LIB-2',
      '           MOVE SPACES TO WS-LIB-3',
      block[1],
      '           ADD 1 TO WS-TOTAL',
      ...block,
    ];
    const expected = (from: 'base' | 'after'): Difference[] => {
      const flip = (d: Difference): Difference =>
        from === 'base' ? d : { kind: d.kind, base: d.after, after: d.base };
      return [
        flip({ kind: 'modification', base: { start: 3, end: 4 }, after: { start: 3, end: 6 } }),
        flip({ kind: 'modification', base: { start: 5, end: 6 }, after: { start: 7, end: 8 } }),
      ];
    };

    expect(differences(before, after)).toEqual(expected('base'));
    expect(differences(after, before)).toEqual(expected('after'));
  });
});

const STAR = '      *';
const PERIOD = '           .';
const SEPARATOR = '      *----------------------------------------------------------------*';

const SEPARATED_HEAD = [
  '       PROCEDURE DIVISION.',
  '       0000-PRINCIPAL.',
  '           PERFORM 2000-A',
  '           GOBACK',
  '           .',
  '      *',
];

/** Un paragraphe encadré de séparateurs, suivi d'un commentaire vide. */
function separatedParagraph(name: string, value: string): string[] {
  return [
    SEPARATOR,
    `       ${name}.`,
    SEPARATOR,
    `           MOVE ${value} TO WS-LIB`,
    '           PERFORM 9000-ERREUR',
    '           .',
    '      *',
  ];
}
