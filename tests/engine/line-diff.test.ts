// Le diff ligne à ligne d'un change set : histogram, Myers de repli à coût borné, compaction.
// Les résultats attendus des scénarios viennent de la recherche (docs/research/diff-net-algorithme-
// et-cas-de-test.md, §4, familles G, H et I) et ont été vérifiés avec `git diff --histogram` (git 2.56).

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type Difference } from '../../src/engine/index.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { drawLines, editProgram, seededRandom, syntheticProgram } from '../cobol/synthetic.ts';
import { expectValidDiff, minimalChangeCount } from './diff-checks.ts';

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

  test('le début et la fin communs sont mis de côté : préfixer les deux textes d’un paragraphe inchangé n’ajoute que du contexte', () => {
    // Le Work Item insère un paragraphe de quatre blocs IF devant 1001-ECRIRE-FICHIER, dont il retire la fin.
    // Sans mise de côté du début commun, le préfixe allongerait la suite commune du début, et histogram la
    // prendrait pour ancre à la place de 1001-ECRIRE-FICHIER (JGit et imara-diff la mettent de côté ; git, non).
    const ifBlock = ['           IF WS-MONTANT = SPACES', '              INITIALIZE WS-MONTANT', '              PERFORM 9000-ERREUR', '           END-IF'];
    const before = [
      '       PROCEDURE DIVISION.',
      '      *',
      '       1001-ECRIRE-FICHIER.',
      '           IF WS-CLIENT = SPACES',
      '              MOVE SPACES TO WS-CPT',
      '              PERFORM 9000-ERREUR',
      '           END-IF',
      '           .',
    ];
    const after = [
      ...before.slice(0, 2),
      '       1002-LIRE-DATE.',
      ...ifBlock,
      ...ifBlock,
      ...ifBlock,
      ...ifBlock,
      '           .',
      '      *',
      ...before.slice(2, 5),
      '           .',
    ];
    const prefix = ['       0500-PREFIXE.', "           MOVE 'PREFIXE' TO WS-PREFIXE.", '      *----------------------------------------*'];

    const expected: Difference[] = [addition(1, 1, 20), { kind: 'deletion', base: { start: 5, end: 7 }, after: { start: 24, end: 24 } }];
    expect(differences(before, after)).toEqual(expected);
    expect(differences([...prefix, ...before], [...prefix, ...after])).toEqual(
      expected.map((d) => ({ ...d, base: { start: d.base.start + 3, end: d.base.end + 3 }, after: { start: d.after.start + 3, end: d.after.end + 3 } })),
    );
  });
});

describe('validité', () => {
  test('pour toute paire de textes, les lignes hors des différences se correspondent une à une, dans l’ordre', () => {
    // Petits alphabets : beaucoup de lignes identiques, de groupes qui glissent et de fusions.
    const vocabulary = [STAR, PERIOD, '           END-IF', '           PERFORM 9000-ERREUR', '       P1.', '       P2.'];
    for (let seed = 1; seed <= 3_000; seed++) {
      const random = seededRandom(seed);
      const words = vocabulary.slice(0, 1 + Math.floor(random() * vocabulary.length));
      const before = drawLines(random, words, Math.floor(random() * 40));
      const after = drawLines(random, words, Math.floor(random() * 40));

      expectValidDiff(before, after, differences(before, after));
    }
  });

  test('une source modifiée en de nombreux endroits donne un diff valide', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = seededRandom(seed);
      const before = syntheticProgram(random, 300);
      const after = editProgram(random, before, 1 + Math.floor(random() * 20));

      expectValidDiff(before, after, differences(before, after));
    }
  });
});

describe('repli Myers', () => {
  test('quand toutes les lignes communes apparaissent plus de 64 fois, le diff reste valide et minimal', () => {
    const vocabulary = [STAR, PERIOD, '           END-IF'];
    for (let seed = 1; seed <= 20; seed++) {
      const random = seededRandom(seed);
      const drawn = drawLines(random, vocabulary, 240);
      const edited = editProgram(random, drawn, 12).map((line) => (vocabulary.includes(line) ? line : PERIOD));
      // Les deux textes n'ont ni début ni fin communs, mis de côté avant histogram : toutes leurs lignes
      // communes apparaissent bien plus de 64 fois dans la région qu'il voit.
      const before = ['       1000-AVANT.', ...drawn, '           GOBACK.'];
      const after = ['       1000-APRES.', ...edited, '           STOP RUN.'];

      const changed = expectValidDiff(before, after, differences(before, after));

      expect(changed, `graine ${seed}`).toBe(minimalChangeCount(before, after));
    }
  });

  test('une source très répétitive largement réécrite garde des différences locales, près du minimum', () => {
    // 40 000 lignes tirées de 4 lignes, dont 3 000 remplacées : plus de 6 000 lignes changées, bien
    // au-delà de la borne de coût. Le repli trouve un diff valide qui ne marque pas tout le milieu.
    const vocabulary = [STAR, PERIOD, '           END-IF', '           MOVE SPACES TO WS-LIB'];
    const random = seededRandom(7);
    const before = drawLines(random, vocabulary, 40_000);
    const after = [...before];
    for (let k = 0; k < 3_000; k++) after[Math.floor(random() * after.length)] = '           MOVE ZERO TO WS-CPT';

    const changed = expectValidDiff(before, after, differences(before, after));

    expect(changed).toBeLessThanOrEqual(2 * 6_000);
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

  test('l’indentation se mesure depuis la colonne 7 : des numéros de séquence ne changent pas le placement', () => {
    // Mesurée sur la ligne brute, l'indentation de toutes les lignes numérotées vaudrait 0.
    const number = (lines: readonly string[], step: number) =>
      lines.map((line, index) => String((index + 1) * step).padStart(6, '0') + line.slice(6));
    const before = [...SEPARATED_HEAD, ...separatedParagraph('2000-A', 'SPACES'), ...separatedParagraph('3000-B', 'ZERO')];
    const after = [
      ...SEPARATED_HEAD,
      ...separatedParagraph('2000-A', 'SPACES'),
      ...separatedParagraph('2500-C', 'LOW-VALUE'),
      ...separatedParagraph('3000-B', 'ZERO'),
    ];

    expect(differences(number(before, 100), number(after, 10))).toEqual([addition(13, 13, 20)]);
  });

  test('e8 : un paragraphe inséré entre deux paragraphes séparés par `*` est placé comme git le place', () => {
    const read = (name: string, file: string) => [`       ${name}.`, `           READ ${file}`, PERIOD, STAR];
    const before = ['       PROCEDURE DIVISION.', STAR, ...read('2100-LIRE-A', 'FA'), ...read('2200-LIRE-B', 'FB')];
    const after = ['       PROCEDURE DIVISION.', STAR, ...read('2100-LIRE-A', 'FA'), ...read('2150-LIRE-C', 'FC'), ...read('2200-LIRE-B', 'FB')];

    // `*` est un commentaire, pas une ligne blanche : le bloc va de `*` au point final, comme dans git.
    expect(differences(before, after)).toEqual([addition(5, 5, 9)]);
  });

  test('G3 : parmi six paires `MOVE SPACES TO WS-LIB` / `.`, seule la 4ᵉ, modifiée, est marquée', () => {
    const pair = (value: string) => [`           MOVE ${value} TO WS-LIB`, PERIOD];
    const before = ['       1000-INIT.', ...[1, 2, 3, 4, 5, 6].flatMap(() => pair('SPACES'))];
    const after = ['       1000-INIT.', ...[1, 2, 3, 4, 5, 6].flatMap((n) => pair(n === 4 ? 'LOW-VALUE' : 'SPACES'))];

    expect(differences(before, after)).toEqual([
      { kind: 'modification', base: { start: 7, end: 8 }, after: { start: 7, end: 8 } },
    ]);
  });

  test('H1 : un paragraphe déplacé en fin de source, c’est le plus petit bloc qui change de place', () => {
    // Le Work Item déplace 2000-TRAITER (8 lignes avec son `*`) après 9000-ERREUR (4 lignes).
    const after = [...PGM0_LINES.slice(0, 12), ...PGM0_LINES.slice(20), PGM0_LINES[19], ...PGM0_LINES.slice(12, 19)];

    expect(differences(PGM0_LINES, after)).toEqual([
      addition(11, 11, 15),
      { kind: 'deletion', base: { start: 19, end: 23 }, after: { start: 23, end: 23 } },
    ]);
  });

  test('I1 : une réécriture complète ne garde en contexte que des lignes de structure, sans entrelacer `.` et `*`', () => {
    const after = [
      '       PROCEDURE DIVISION.',
      '       0000-PRINCIPAL.',
      '           PERFORM 1500-NOUVEAU',
      '           GOBACK',
      PERIOD,
      STAR,
      '       1500-NOUVEAU.',
      '           INITIALIZE WS-ZONES',
      PERIOD,
    ];

    expect(differences(PGM0_LINES, after)).toEqual([
      { kind: 'modification', base: { start: 2, end: 4 }, after: { start: 2, end: 3 } },
      { kind: 'modification', base: { start: 7, end: 22 }, after: { start: 6, end: 8 } },
    ]);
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
