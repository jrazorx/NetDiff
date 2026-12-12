// L'outline de chaque côté du diff net : ses divisions, ses sections et ses paragraphes, dans l'ordre du
// texte, avec la portée de chaque nœud (glossaire, Paragraphe et Outline ; ADR-0008). Et les deux lectures
// que la page en fait : le nœud le plus profond qui contient une ligne, et la place d'une différence ou d'un
// chevauchement d'un côté.
// COBOL synthétique uniquement (ADR-0002) : colonnes 1-6 à blanc, indicateur en colonne 7, zone A en
// colonne 8, instructions en colonne B (la colonne 12).

import { describe, expect, test } from 'vitest';
import { computeNetDiff, deepestNode, placeOn, type NetDiff, type NetDiffTarget, type Outline } from '../../src/engine/index.ts';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';

/** Un programme fictif complet : ses quatre divisions, des sections dans les trois dernières. */
const PGMOUT_LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMOUT.',
  '       REMARKS. PROGRAMME FICTIF.',
  '       ENVIRONMENT DIVISION.',
  '       CONFIGURATION SECTION.',
  '       SOURCE-COMPUTER. IBM-370.',
  '       INPUT-OUTPUT SECTION.',
  '       FILE-CONTROL.',
  '           SELECT FIC-CLI ASSIGN TO FICCLI.',
  '       DATA DIVISION.',
  '       FILE SECTION.',
  '       FD  FIC-CLI.',
  '       01  ENR-CLI PIC X(80).',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT PIC 9(4).',
  '       01  WS-ERR PIC X(4).',
  '       LINKAGE SECTION.',
  '       01  LK-PARM PIC X(8).',
  '       PROCEDURE DIVISION USING LK-PARM.',
  '       0000-DEBUT.',
  '           PERFORM 2000-TRAITER',
  '           GOBACK.',
  '       TRAITEMENT SECTION.',
  '       2000-TRAITER.',
  '           ADD 1 TO WS-CPT',
  '           .',
  '       3000-CONTROLER.',
  '           IF WS-CPT > 10 PERFORM 9000-ERREUR END-IF',
  '           .',
  '       ERREURS SECTION.',
  '       9000-ERREUR.',
  "           MOVE 'E001' TO WS-ERR",
  '           .',
] as const;

/** Le diff net d'un change set qui ne change rien : son Avant et son Après valent `lines`. */
function netDiffOf(lines: readonly string[]): NetDiff {
  return computeNetDiff({ changeSets: [{ before: text(lines), after: text(lines) }] });
}

/**
 * L'outline en clair, un nœud par ligne, indenté sous son parent : son genre, son libellé, puis sa ligne
 * d'en-tête et la fin de sa portée (exclue), en indices à partir de 0.
 */
function tree(outline: Outline): string[] {
  const depths: number[] = [];
  return outline.map(({ kind, label, line, end, parent }, index) => {
    depths[index] = parent === null ? 0 : depths[parent]! + 1;
    return `${'  '.repeat(depths[index])}${kind} ${label} [${line}, ${end})`;
  });
}

describe('les nœuds de l’outline', () => {
  test('l’outline de l’Après liste la PROCEDURE DIVISION et ses paragraphes, dans l’ordre du texte', () => {
    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: PGM0 }] });

    expect(tree(result.outlines.after)).toEqual([
      'division PROCEDURE DIVISION [0, 23)',
      '  paragraph 0000-PRINCIPAL [1, 7)',
      '  paragraph 1000-INIT [7, 12)',
      '  paragraph 2000-TRAITER [12, 20)',
      '  paragraph 9000-ERREUR [20, 23)',
    ]);
  });

  test('les quatre divisions et leurs sections, celles de l’ENVIRONMENT et de la DATA DIVISION comprises', () => {
    const result = netDiffOf(PGMOUT_LINES);

    expect(tree(result.outlines.after)).toEqual([
      'division IDENTIFICATION DIVISION [0, 3)',
      'division ENVIRONMENT DIVISION [3, 9)',
      '  section CONFIGURATION SECTION [4, 6)',
      '  section INPUT-OUTPUT SECTION [6, 9)',
      'division DATA DIVISION [9, 18)',
      '  section FILE SECTION [10, 13)',
      '  section WORKING-STORAGE SECTION [13, 16)',
      '  section LINKAGE SECTION [16, 18)',
      'division PROCEDURE DIVISION [18, 33)',
      '  paragraph 0000-DEBUT [19, 22)',
      '  section TRAITEMENT SECTION [22, 29)',
      '    paragraph 2000-TRAITER [23, 26)',
      '    paragraph 3000-CONTROLER [26, 29)',
      '  section ERREURS SECTION [29, 33)',
      '    paragraph 9000-ERREUR [30, 33)',
    ]);
  });

  test('les DECLARATIVES sont un nœud de la PROCEDURE DIVISION qui contient leurs sections, jusqu’à END DECLARATIVES', () => {
    const result = netDiffOf([
      '       PROCEDURE DIVISION.',
      '       DECLARATIVES.',
      '       ERR-FIC SECTION.',
      '           USE AFTER ERROR PROCEDURE ON FIC-CLI.',
      '       ERR-FIC-AFFICHER.',
      "           DISPLAY 'ERREUR FICHIER'.",
      '       END DECLARATIVES.',
      '      *',
      '       PRINCIPAL SECTION.',
      '       0000-DEBUT.',
      '           GOBACK.',
    ]);

    expect(tree(result.outlines.after)).toEqual([
      'division PROCEDURE DIVISION [0, 11)',
      '  declaratives DECLARATIVES [1, 7)',
      '    section ERR-FIC SECTION [2, 6)',
      '      paragraph ERR-FIC-AFFICHER [4, 6)',
      '  section PRINCIPAL SECTION [8, 11)',
      '    paragraph 0000-DEBUT [9, 11)',
    ]);
  });

  test('un libellé est écrit comme dans la source, jusqu’au mot DIVISION ou SECTION, sans USING ni le point', () => {
    const result = netDiffOf([
      '       procedure division using lk-parm lk-retour.',
      '       Principal   Section.',
      '       p0100-debut.',
      '           goback.',
    ]);

    expect(result.outlines.after.map((node) => node.label)).toEqual(['procedure division', 'Principal   Section', 'p0100-debut']);
  });

  test('les paragraphes de l’IDENTIFICATION et de l’ENVIRONMENT DIVISION ne sont pas des nœuds', () => {
    const outline = netDiffOf(PGMOUT_LINES.slice(0, 9)).outlines.after;

    expect(outline.map((node) => node.label)).toEqual([
      'IDENTIFICATION DIVISION',
      'ENVIRONMENT DIVISION',
      'CONFIGURATION SECTION',
      'INPUT-OUTPUT SECTION',
    ]);
  });

  test('un en-tête dans une ligne de commentaire, ou hors de la zone A, n’est pas un nœud', () => {
    const result = netDiffOf([
      '       PROCEDURE DIVISION.',
      '      *1000-INIT.',
      '      *TRAITEMENT SECTION.',
      '      D 2000-DEBUG.',
      '           2000-TRAITER.',
      '       3000-CONTROLER.',
      '           GOBACK.',
    ]);

    expect(tree(result.outlines.after)).toEqual(['division PROCEDURE DIVISION [0, 7)', '  paragraph 3000-CONTROLER [5, 7)']);
  });

  test('une copy de procédure, sans division, montre ses sections et ses paragraphes au premier niveau', () => {
    const result = netDiffOf([
      '      * COPY FICTIVE DE PROCÉDURE',
      '       :PFX:-INIT.',
      '           MOVE ZERO TO :PFX:-CPT.',
      '       :PFX:-CALCUL SECTION.',
      '       :PFX:-AJOUTER.',
      '           ADD 1 TO :PFX:-CPT.',
    ]);

    expect(tree(result.outlines.after)).toEqual([
      'paragraph :PFX:-INIT [1, 3)',
      'section :PFX:-CALCUL SECTION [3, 6)',
      '  paragraph :PFX:-AJOUTER [4, 6)',
    ]);
  });

  test('une copy de données n’a aucun nœud', () => {
    const result = netDiffOf([
      '      * COPY FICTIVE DE DONNÉES',
      '       01  :PFX:-ENR.',
      '           05  :PFX:-CODE    PIC X(4).',
      '           05  :PFX:-MONTANT PIC S9(7)V99 COMP-3.',
    ]);

    expect(result.outlines.after).toEqual([]);
  });
});

describe('la portée d’un nœud', () => {
  const BOXED = [
    '       CBL NOSEQ',
    '      ******************************************',
    '      * PROGRAMME FICTIF                       *',
    '      ******************************************',
    '       PROCEDURE DIVISION.',
    '       1000-INIT.',
    '           MOVE ZERO TO WS-CPT.',
    '      ******************************************',
    '      * 2000-TRAITER : TRAITE UN ENREGISTREMENT *',
    '      ******************************************',
    '       2000-TRAITER.',
    '           ADD 1 TO WS-CPT.',
    '      *',
    '',
  ];

  test('la boîte de commentaires au-dessus d’un en-tête appartient au nœud qui précède, le dernier va jusqu’à la fin de la source', () => {
    const result = netDiffOf(BOXED);

    expect(tree(result.outlines.after)).toEqual([
      'division PROCEDURE DIVISION [4, 14)',
      '  paragraph 1000-INIT [5, 10)',
      '  paragraph 2000-TRAITER [10, 14)',
    ]);
  });

  test('les lignes qui précèdent le premier en-tête ne sont dans aucun nœud', () => {
    const outline = netDiffOf(BOXED).outlines.after;

    expect(outline.filter((node) => node.line < 4 || node.end <= 4)).toEqual([]);
  });

  test('l’outline de chaque côté suit son propre texte : la base reconstituée a la sienne', () => {
    const after = [...PGM0_LINES.slice(0, 7), '       1500-CONTROLER.', '           GOBACK.', ...PGM0_LINES.slice(7)];

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: text(after) }] });

    expect(result.outlines.reconstructedBase.map((node) => node.label)).toEqual([
      'PROCEDURE DIVISION',
      '0000-PRINCIPAL',
      '1000-INIT',
      '2000-TRAITER',
      '9000-ERREUR',
    ]);
    expect(tree(result.outlines.after).slice(1, 4)).toEqual([
      '  paragraph 0000-PRINCIPAL [1, 7)',
      '  paragraph 1500-CONTROLER [7, 9)',
      '  paragraph 1000-INIT [9, 14)',
    ]);
  });

  test('sans change set complet, les deux outlines sont vides', () => {
    const result = computeNetDiff({ changeSets: [{ before: PGM0 }] });

    expect(result.outlines).toEqual({ reconstructedBase: [], after: [] });
  });
});

describe('le nœud le plus profond qui contient une ligne', () => {
  /** Le libellé du nœud le plus profond qui contient la ligne `line` de `outline`, ou null s'il n'y en a aucun. */
  function labelAt(outline: Outline, line: number | null): string | null {
    const node = deepestNode(outline, line);
    return node === null ? null : outline[node]!.label;
  }

  test('le paragraphe plutôt que sa section, la WORKING-STORAGE SECTION pour ses données, la division pour une ligne hors section', () => {
    const outline = netDiffOf(PGMOUT_LINES).outlines.after;

    expect(labelAt(outline, 24), 'ADD 1 TO WS-CPT').toBe('2000-TRAITER');
    expect(labelAt(outline, 22), 'l’en-tête de la section').toBe('TRAITEMENT SECTION');
    expect(labelAt(outline, 14), '01 WS-CPT').toBe('WORKING-STORAGE SECTION');
    expect(labelAt(outline, 18), 'l’en-tête de la division').toBe('PROCEDURE DIVISION');
    expect(labelAt(outline, 2), 'REMARKS, qui n’est pas un paragraphe').toBe('IDENTIFICATION DIVISION');
    expect(labelAt(outline, 32), 'la dernière ligne').toBe('9000-ERREUR');
  });

  test('la boîte de commentaires au-dessus d’un en-tête est au nœud qui précède ; avant le premier en-tête, aucun nœud', () => {
    const outline = netDiffOf([
      '       CBL NOSEQ',
      '      * PROGRAMME FICTIF',
      '       PROCEDURE DIVISION.',
      '       1000-INIT.',
      '           MOVE ZERO TO WS-CPT.',
      '      ******************************************',
      '      * 2000-TRAITER : TRAITE UN ENREGISTREMENT *',
      '      ******************************************',
      '       2000-TRAITER.',
      '           ADD 1 TO WS-CPT.',
    ]).outlines.after;

    expect(labelAt(outline, 6)).toBe('1000-INIT');
    expect(labelAt(outline, 8)).toBe('2000-TRAITER');
    expect(labelAt(outline, 0)).toBeNull();
    expect(labelAt(outline, 1)).toBeNull();
    expect(labelAt(outline, null), 'aucune ligne').toBeNull();
  });

  test('la ligne END DECLARATIVES est aux DECLARATIVES, la suivante retombe dans la PROCEDURE DIVISION', () => {
    const outline = netDiffOf([
      '       PROCEDURE DIVISION.',
      '       DECLARATIVES.',
      '       ERR-FIC SECTION.',
      '           USE AFTER ERROR PROCEDURE ON FIC-CLI.',
      '       END DECLARATIVES.',
      '      *',
      '       0000-DEBUT.',
      '           GOBACK.',
    ]).outlines.after;

    expect(labelAt(outline, 3)).toBe('ERR-FIC SECTION');
    expect(labelAt(outline, 4)).toBe('DECLARATIVES');
    expect(labelAt(outline, 5)).toBe('PROCEDURE DIVISION');
  });
});

describe('la place d’une différence ou d’un chevauchement d’un côté', () => {
  /** La place, en clair : l'indice de sa ligne de ce côté et son texte, ou null. */
  function placed(netDiff: NetDiff, side: 'base' | 'after', target: NetDiffTarget): string | null {
    const line = placeOn(netDiff, side, target);
    return line === null ? null : `${line} ${(side === 'base' ? netDiff.reconstructedBase : netDiff.after)[line]!.trim()}`;
  }

  // Le change set 1 ajoute MOVE SPACES TO WS-LIB, que le change set 2 réintroduit ; le change set 2 remet
  // MOVE 'E001' qu'un tiers avait changé ; un tiers a réécrit une ligne du Work Item (INITIALIZE WS-TOTAL),
  // et en a supprimé une autre (DISPLAY 'TRACE', un bandeau avant la fin).
  const result = computeNetDiff({ changeSets: OVERLAP_CHAIN });

  test('une différence : sa première ligne de chaque côté, ou, pour un ajout vu depuis la base, la ligne juste au-dessus', () => {
    expect(placed(result, 'after', { difference: 0 })).toBe('8 MOVE SPACES TO WS-LIB');
    expect(placed(result, 'base', { difference: 0 }), 'l’ajout se place sous l’en-tête de 1000-INIT').toBe('7 1000-INIT.');
    expect(placed(result, 'base', { difference: 1 })).toBe("14 MOVE 'E101' TO WS-ERR");
    expect(placed(result, 'after', { difference: 1 })).toBe("15 MOVE 'E001' TO WS-ERR");
  });

  test('une suppression vue depuis l’Après : la ligne juste au-dessus ; une différence en tête de source : aucune ligne', () => {
    const after = ['      * EN-TETE FICTIF', ...PGM0_LINES.slice(0, 8), ...PGM0_LINES.slice(10)];
    const deleted = computeNetDiff({ changeSets: [{ before: PGM0, after: text(after) }] });

    expect(placed(deleted, 'base', { difference: 0 }), 'un ajout en tête de source, vu depuis la base').toBeNull();
    expect(placed(deleted, 'after', { difference: 0 })).toBe('0 * EN-TETE FICTIF');
    expect(placed(deleted, 'base', { difference: 1 })).toBe('8 MOVE SPACES TO WS-LIB');
    expect(placed(deleted, 'after', { difference: 1 }), 'la suppression se place sous l’en-tête de 1000-INIT').toBe('8 1000-INIT.');
  });

  test('un chevauchement sur des lignes de contexte : sa première ligne de chaque côté', () => {
    expect(placed(result, 'base', { overlap: 1 })).toBe('9 INITIALIZE WS-TOTAL');
    expect(placed(result, 'after', { overlap: 1 })).toBe('10 INITIALIZE WS-TOTAL');
  });

  test('un chevauchement sur les lignes d’une différence : de l’autre côté, la ligne juste au-dessus de la différence', () => {
    // La réintroduction, sur la ligne ajoutée de l'Après.
    expect(placed(result, 'after', { overlap: 0 })).toBe('8 MOVE SPACES TO WS-LIB');
    expect(placed(result, 'base', { overlap: 0 })).toBe('7 1000-INIT.');
    // L'écrasement probable, sur la ligne de la base d'une modification.
    expect(placed(result, 'base', { overlap: 2 })).toBe("14 MOVE 'E101' TO WS-ERR");
    expect(placed(result, 'after', { overlap: 2 })).toBe('14 IF WS-CODE = SPACES');
  });

  test('un bandeau : de chaque côté, la ligne juste au-dessus de l’endroit où il se place', () => {
    expect(placed(result, 'base', { overlap: 3 })).toBe('21 DISPLAY WS-ERR');
    expect(placed(result, 'after', { overlap: 3 })).toBe('22 DISPLAY WS-ERR');
  });
});
