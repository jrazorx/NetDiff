// La chaîne de change sets et le diff net (ADR-0003) : les scénarios du catalogue de la recherche
// (docs/research/diff-net-algorithme-et-cas-de-test.md, §4), hors chevauchements, avec les résultats
// attendus mis à jour selon les ADR : diff affiché direct de la base reconstituée vers l'Après n,
// exception R10, code du Work Item déplacé par un tiers réattribué.
// Repères dans PGM0 (indices à partir de 0) : 4 GOBACK, 8 MOVE SPACES TO WS-LIB, 9 MOVE ZERO TO WS-CPT,
// 16 END-IF, 17 ADD 1 TO WS-CPT, 21 DISPLAY WS-ERR.

import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { chainOf, changes, inserted, nested, overlapsOf, replaced, zoneB } from './chain-notation.ts';

/** Un paragraphe qu'un tiers ajoute en fin de source. */
const TRACER = ['      *', '       8000-TRACER.', "           DISPLAY 'TRACE' WS-CPT", '           .'];

/** PGM0 après le change set le plus courant des scénarios : `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = replaced(PGM0_LINES, 17, zoneB('ADD 2 TO WS-CPT'));

/** Un change set « éloigné » : une modification sans rapport, `GOBACK` devient `STOP RUN`. */
function stopRun(lines: readonly string[]): string[] {
  return lines.map((line) => (line === zoneB('GOBACK') ? zoneB('STOP RUN') : line));
}

describe('A. cas de base', () => {
  test('A1 : un seul change set donne le diff de son Avant vers son Après', () => {
    const after1 = replaced(PGM0_LINES, 14, nested("MOVE 'E010' TO WS-ERR"));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1));

    expect(result.reconstructedBase).toEqual(PGM0_LINES);
    expect(changes(result)).toEqual(["-MOVE 'E001' TO WS-ERR", "+MOVE 'E010' TO WS-ERR"]);
  });

  test('A2 : deux change sets connectés donnent le diff de l’Avant 1 vers l’Après 2, sur la base Avant 1', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const after2 = replaced(after1, 18, zoneB('ADD 1 TO WS-CPT WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, after1, after2));

    expect(result.reconstructedBase).toEqual(PGM0_LINES);
    expect(changes(result)).toEqual(['+MOVE ZERO TO WS-TOTAL', '-ADD 1 TO WS-CPT', '+ADD 1 TO WS-CPT WS-TOTAL']);
  });

  test('A3 : un Avant 1 vide donne une base vide : toute la source est un ajout du Work Item', () => {
    const after1 = PGM0_LINES.slice(0, 7);

    const result = computeNetDiff(chainOf([], after1));

    expect(result.reconstructedBase).toEqual([]);
    expect(changes(result)).toHaveLength(7);
    expect(changes(result).every((line) => line.startsWith('+'))).toBe(true);
  });

  test('A4 : sur un Avant 1 vide, la seule ligne d’un tiers forme la base et reste du contexte', () => {
    const after1 = PGM0_LINES.slice(0, 7);
    const before2 = [...after1, '      *AJOUT TIERS'];
    const after2 = inserted(before2, 5, zoneB('DISPLAY WS-LIB'));

    const result = computeNetDiff(chainOf([], after1, before2, after2));

    expect(result.reconstructedBase).toEqual(['      *AJOUT TIERS']);
    expect(changes(result)).toEqual([
      '+PROCEDURE DIVISION.',
      '+0000-PRINCIPAL.',
      '+PERFORM 1000-INIT',
      '+PERFORM 2000-TRAITER',
      '+GOBACK',
      '+DISPLAY WS-LIB',
      '+.',
      '+*',
    ]);
  });

  test('A5 : un change set vide au milieu de la chaîne ne change rien', () => {
    const before2 = [...ADD_2, ...TRACER];
    const after3 = replaced(before2, 21, zoneB('DISPLAY WS-ERR WS-CODE'));

    const withEmpty = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, before2, before2, after3));
    const without = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after3));

    expect(withEmpty.reconstructedBase).toEqual(without.reconstructedBase);
    expect(withEmpty.differences).toEqual(without.differences);
    expect(withEmpty.reconstructedBase).toEqual([...PGM0_LINES, ...TRACER]);
    expect(changes(withEmpty)).toEqual(['-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT', '-DISPLAY WS-ERR', '+DISPLAY WS-ERR WS-CODE']);
  });

  test('A6 : des change sets tous vides ne montrent rien, et la base est l’Après n', () => {
    const before2 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TIERS'));

    const result = computeNetDiff(chainOf(PGM0_LINES, PGM0_LINES, before2, before2));

    expect(result.reconstructedBase).toEqual(before2);
    expect(result.differences).toEqual([]);
  });
});

describe('source supprimée par le Work Item : un dernier Après vide', () => {
  test('un seul change set à Après vide : toute la base est une suppression', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, []));

    expect(result.reconstructedBase).toEqual(PGM0_LINES);
    expect(result.after).toEqual([]);
    expect(result.differences).toEqual([{ kind: 'deletion', base: { start: 0, end: PGM0_LINES.length }, after: { start: 0, end: 0 } }]);
  });

  test('une suppression après un écart tiers : toute la base reconstituée est supprimée, avec la ligne d’avant le Work Item et le paragraphe du tiers', () => {
    const before2 = [...ADD_2, ...TRACER];

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, []));

    expect(result.reconstructedBase).toEqual([...PGM0_LINES, ...TRACER]);
    expect(result.after).toEqual([]);
    expect(result.differences).toEqual([{ kind: 'deletion', base: { start: 0, end: PGM0_LINES.length + TRACER.length }, after: { start: 0, end: 0 } }]);
    expect(changes(result)).toContain('-ADD 1 TO WS-CPT');
    expect(changes(result)).not.toContain('-ADD 2 TO WS-CPT');
    // Le Work Item supprime le paragraphe du tiers avec le reste : un chevauchement.
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: "-* / 8000-TRACER. / DISPLAY 'TRACE' WS-CPT / .", events: ["(iii) change set 2 : * / 8000-TRACER. / DISPLAY 'TRACE' WS-CPT / ."] },
    ]);
  });

  test('limite (ADR-0007) : une suppression suivie d’une recréation, lue comme une seule paire, donne le même diff net', () => {
    // Le change set 2 supprime la source, le change set 3 la recrée : entre les deux, l'écart tiers est
    // vide (la source n'existe pas), et les deux change sets connectés valent leur seule paire.
    const recreated = stopRun(PGM0_LINES);

    const chain = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, [], [], recreated));
    const read = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, recreated));

    expect(chain.reconstructedBase).toEqual(read.reconstructedBase);
    expect(chain.differences).toEqual(read.differences);
    expect(changes(read)).toEqual(['-GOBACK', '+STOP RUN']);
  });
});

describe('B. écarts tiers sans chevauchement', () => {
  test('B1 : un paragraphe ajouté par un tiers entre dans la base, et reste du contexte, jamais un ajout', () => {
    const before2 = [...ADD_2, ...TRACER];
    const after2 = inserted(before2, 10, zoneB('MOVE ZERO TO WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    expect(result.reconstructedBase).toEqual([...PGM0_LINES, ...TRACER]);
    expect(changes(result)).toEqual(['+MOVE ZERO TO WS-TOTAL', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  test('B2 : une ligne modifiée par un tiers n’est ni supprimée ni ajoutée : la base montre sa version tierce', () => {
    const before2 = replaced(ADD_2, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE')));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  test('B3 : une ligne supprimée par un tiers est absente des deux côtés', () => {
    const before2 = replaced(ADD_2, 8);

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 8));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  test('B4 : une ligne insérée par un tiers juste après une ligne du Work Item reste du contexte', () => {
    const after1 = inserted(PGM0_LINES, 18, zoneB('ADD 1 TO WS-TOTAL'));
    const before2 = inserted(after1, 19, zoneB('ADD 1 TO WS-TIERS'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(inserted(PGM0_LINES, 18, zoneB('ADD 1 TO WS-TIERS')));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '+ADD 1 TO WS-TOTAL']);
  });

  test('B5 : une ligne du Work Item garde sa place sous une ligne voisine modifiée par un tiers', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 9, zoneB('INITIALIZE WS-CPT'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 9, zoneB('INITIALIZE WS-CPT')));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '+MOVE ZERO TO WS-TOTAL']);
    expect(result.after.slice(9, 11)).toEqual([zoneB('INITIALIZE WS-CPT'), zoneB('MOVE ZERO TO WS-TOTAL')]);
  });
});

describe('F. travail annulé', () => {
  test('F1 : une ligne ajoutée puis retirée par le Work Item n’apparaît pas', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, after1, PGM0_LINES));

    expect(result.differences).toEqual([]);
  });

  test('F2 : une ligne modifiée deux fois ne montre que sa version finale', () => {
    const after2 = replaced(PGM0_LINES, 17, zoneB('ADD 3 TO WS-CPT'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, after2));

    expect(changes(result)).toEqual(['-ADD 1 TO WS-CPT', '+ADD 3 TO WS-CPT']);
  });

  test('F3 : ADD 1 → ADD 2 → ADD 1 ne montre rien', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, PGM0_LINES));

    expect(result.differences).toEqual([]);
  });

  test('F4 : une ligne supprimée puis rétablie par le Work Item ne montre rien, à côté d’une modification tierce', () => {
    const after1 = replaced(PGM0_LINES, 8);
    const before2 = replaced(after1, 20, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const after2 = inserted(before2, 8, PGM0_LINES[8]);

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE')));
    expect(result.differences).toEqual([]);
  });

  test('F5 : quand le Work Item retire son paragraphe, la ligne qu’un tiers y avait modifiée reste seule en suppression', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.map((line) => line.replace("'E002'", "'E099'"));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, PGM0_LINES));

    expect(result.reconstructedBase).toEqual([...PGM0_LINES, nested("MOVE 'E099' TO WS-ERR")]);
    expect(changes(result)).toEqual(["-MOVE 'E099' TO WS-ERR"]);
  });

  test('F6 : une ligne du Work Item qu’il modifie ensuite n’apparaît que dans sa version finale', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const after2 = inserted(PGM0_LINES, 10, zoneB('INITIALIZE WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, after1, after2));

    expect(changes(result)).toEqual(['+INITIALIZE WS-TOTAL']);
  });
});

/** Le paragraphe que le Work Item ajoute en fin de source, avec un appel après PERFORM 2000-TRAITER. */
const PARA_3000 = [
  '      *',
  '       3000-CONTROLER.',
  '           IF WS-MONTANT < ZERO',
  nested("MOVE 'E002' TO WS-ERR"),
  nested('PERFORM 9000-ERREUR'),
  '           END-IF',
  '           .',
];

describe('G. lignes répétitives', () => {
  test('G5 : deux lignes identiques ajoutées l’une par le Work Item, l’autre par un tiers, gardent chacune leur origine', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('PERFORM 9000-ERREUR'));
    const before2 = inserted(after1, 23, zoneB('PERFORM 9000-ERREUR'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(inserted(PGM0_LINES, 22, zoneB('PERFORM 9000-ERREUR')));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '+PERFORM 9000-ERREUR']);
    expect(result.differences.at(-1)!.after).toEqual({ start: 10, end: 11 });
  });

  test('G8 : un END-IF supprimé par un tiers n’est pas confondu avec celui d’un bloc ajouté par le Work Item', () => {
    const block = ['           IF WS-CPT > 100', nested('PERFORM 9000-ERREUR'), '           END-IF'];
    const after1 = inserted(PGM0_LINES, 17, ...block);
    const before2 = replaced(after1, 16);

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 16));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '+IF WS-CPT > 100', '+PERFORM 9000-ERREUR', '+END-IF']);
  });

  test('G9 : une ligne insérée par un tiers là où le Work Item a supprimé une ligne se place après la ligne supprimée', () => {
    const after1 = replaced(PGM0_LINES, 8);
    const before2 = inserted(after1, 8, zoneB('MOVE LOW-VALUE TO WS-LIB2'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase.slice(7, 11)).toEqual([
      '       1000-INIT.',
      zoneB('MOVE SPACES TO WS-LIB'),
      zoneB('MOVE LOW-VALUE TO WS-LIB2'),
      zoneB('MOVE ZERO TO WS-CPT'),
    ]);
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-MOVE SPACES TO WS-LIB']);
  });

  test('une ligne insérée par un tiers juste au-dessus d’une ligne modifiée par le Work Item reste au-dessus, et la modification d’un seul tenant', () => {
    // Comme dans linelog : les lignes d'une modification s'insèrent avant la première ligne remplacée.
    const before2 = inserted(ADD_2, 17, zoneB('ADD 1 TO WS-TIERS'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(inserted(PGM0_LINES, 17, zoneB('ADD 1 TO WS-TIERS')));
    expect(result.differences.at(-1)).toEqual({ kind: 'modification', base: { start: 18, end: 19 }, after: { start: 18, end: 19 } });
  });
});

describe('H. code déplacé', () => {
  test('H2 : un paragraphe déplacé par un tiers garde son identité, et la modification du Work Item y reste', () => {
    // Le tiers déplace 2000-TRAITER (8 lignes) après 9000-ERREUR : histogram garde le gros bloc en
    // place et voit 9000-ERREUR (3 lignes) changer de place.
    const before2 = [...ADD_2.slice(0, 12), ...ADD_2.slice(20), ...ADD_2.slice(12, 20)];
    const after2 = stopRun(before2);

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    expect(result.reconstructedBase).toEqual([...PGM0_LINES.slice(0, 12), ...PGM0_LINES.slice(20), ...PGM0_LINES.slice(12, 20)]);
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  /** Le tiers déplace 9000-ERREUR, avec le `*` qui le précède, en tête de la source. */
  const moveErrorParagraphFirst = (lines: readonly string[]) => [lines[0]!, ...lines.slice(20), lines[19]!, ...lines.slice(1, 19)];

  test('H3 : du code du Work Item déplacé par un tiers lui reste attribué, avec une alerte', () => {
    const after1 = replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR WS-CODE'));
    const before2 = moveErrorParagraphFirst(after1);

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    // La ligne d'Avant 1 que le change set 1 a remplacée reste à son ancienne place : seules les lignes
    // vivantes changent de place avec le paragraphe.
    expect(result.reconstructedBase).toEqual([
      ...replaced(moveErrorParagraphFirst(PGM0_LINES), 2),
      zoneB('DISPLAY WS-ERR'),
    ]);
    expect(changes(result)).toEqual(['+DISPLAY WS-ERR WS-CODE', '-GOBACK', '+STOP RUN', '-DISPLAY WS-ERR']);
    // Le point orange de l'alerte se pose sur l'Avant 2, où le code apparaît déplacé.
    expect(result.alerts).toEqual([
      expect.objectContaining({
        kind: 'moved-work-item-code',
        gap: 1,
        lines: 1,
        reattributed: 1,
        states: [{ changeSet: 2, side: 'before' }],
      }),
    ]);
    expect(result.alerts[0]!.message).toMatch(/code du Work Item déplacé par un tiers/i);
  });

  test('une ligne du Work Item déplacée par un tiers, mais répétée dans la source, devient du contexte tiers, avec l’alerte', () => {
    const after1 = inserted(PGM0_LINES, 22, zoneB('MOVE SPACES TO WS-LIB'));
    const before2 = [after1[0]!, ...after1.slice(20), after1[19]!, ...after1.slice(1, 19)];

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(before2);
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN']);
    expect(result.alerts).toEqual([
      expect.objectContaining({ kind: 'moved-work-item-code', gap: 1, lines: 1, reattributed: 0 }),
    ]);
  });

  test('sans code du Work Item déplacé, aucune alerte', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, [...ADD_2, ...TRACER], [...stopRun(ADD_2), ...TRACER]));

    expect(result.alerts).toEqual([]);
  });
});

describe('I. réécriture complète', () => {
  test('I2 : une source réécrite par un tiers devient le contexte, et seul l’ajout final du Work Item apparaît', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = ['       PROCEDURE DIVISION.', '       0000-PRINCIPAL.', zoneB('CALL "SOUSPGM"'), zoneB('GOBACK'), zoneB('.')];
    const after2 = inserted(before2, 3, zoneB('DISPLAY "FIN"'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2));

    expect(result.reconstructedBase).toEqual(before2);
    expect(changes(result)).toEqual(['+DISPLAY "FIN"']);
  });
});

describe('J. plusieurs tiers dans un écart', () => {
  test('J1 : le travail de deux autres Work Items dans le même écart reste entièrement du contexte', () => {
    const before2 = inserted(replaced(ADD_2, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE')), 10, zoneB('MOVE ZERO TO WS-T1'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(
      inserted(replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE')), 10, zoneB('MOVE ZERO TO WS-T1')),
    );
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  test('J2 : d’une ligne ajoutée puis modifiée dans le même écart, seule la version finale existe', () => {
    const before2 = inserted(ADD_2, 10, zoneB("MOVE 'X2' TO WS-T1"));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.reconstructedBase).toEqual(inserted(PGM0_LINES, 10, zoneB("MOVE 'X2' TO WS-T1")));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });

  test('J3 : un tiers qui modifie la ligne d’un autre tiers ne change que le contexte', () => {
    const before2 = replaced(ADD_2, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const after2 = stopRun(before2);
    const before3 = replaced(after2, 21, zoneB('DISPLAY WS-ERR UPON SYSOUT'));
    const after3 = inserted(before3, 10, zoneB('MOVE ZERO TO WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2, before3, after3));

    expect(result.reconstructedBase).toEqual(replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR UPON SYSOUT')));
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '+MOVE ZERO TO WS-TOTAL', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
  });
});

describe('K. cinq change sets', () => {
  test('K2 : une ligne modifiée à chaque change set, écarts vides, ne montre que la première et la dernière version', () => {
    const states = [1, 2, 3, 4, 5, 6].map((n) => replaced(PGM0_LINES, 17, zoneB(`ADD ${n} TO WS-CPT`)));

    const result = computeNetDiff(
      chainOf(states[0]!, states[1]!, states[1]!, states[2]!, states[2]!, states[3]!, states[3]!, states[4]!, states[4]!, states[5]!),
    );

    expect(result.reconstructedBase).toEqual(PGM0_LINES);
    expect(changes(result)).toEqual(['-ADD 1 TO WS-CPT', '+ADD 6 TO WS-CPT']);
  });
});

describe('R10 : une ligne tierce écrite sur du code du Work Item, puis remplacée par lui, ne revient pas dans la base', () => {
  /** PGM0 avec `MOVE n TO WS-X` après MOVE ZERO TO WS-CPT. */
  const withMove = (n: number) => inserted(PGM0_LINES, 10, zoneB(`MOVE ${n} TO WS-X`));

  test('K3 : dans un ping-pong sur une même ligne, la base ne garde que la dernière version tierce', () => {
    // Le Work Item ajoute MOVE 1 ; chaque écart tiers i la change en MOVE 2i, chaque change set i + 1 en MOVE 2i + 1.
    const states = Array.from({ length: 10 }, (_, k) => (k === 0 ? PGM0_LINES : withMove(k)));

    const result = computeNetDiff(chainOf(...states));

    expect(result.reconstructedBase).toEqual(withMove(8));
    expect(changes(result)).toEqual(['-MOVE 8 TO WS-X', '+MOVE 9 TO WS-X']);
  });

  test('K1 : interactions croisées sur cinq change sets, sans la version tierce que le Work Item a remplacée', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.map((line) => line.replace("'E002'", "'E099'"));
    const after2 = inserted(after1, 28, nested('MOVE WS-MONTANT TO WS-LIB'));
    const after3 = inserted(after2, 11, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before4 = replaced(replaced(after3, 11), 22, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const after4 = inserted(before4, 11, zoneB('INITIALIZE WS-TOTAL'));
    const before5 = [...after4, ...TRACER];
    const after5 = replaced(before5, 5);

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2, after2, after3, before4, after4, before5, after5));

    expect(result.reconstructedBase).toEqual([...replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE')), ...TRACER]);
    const removed = changes(result).filter((line) => line.startsWith('-'));
    const added = changes(result).filter((line) => line.startsWith('+'));
    expect(removed).toEqual(['-GOBACK']);
    expect(added.toSorted()).toEqual(
      [
        '+PERFORM 3000-CONTROLER',
        '+INITIALIZE WS-TOTAL',
        '+*',
        '+3000-CONTROLER.',
        '+IF WS-MONTANT < ZERO',
        "+MOVE 'E002' TO WS-ERR",
        '+MOVE WS-MONTANT TO WS-LIB',
        '+PERFORM 9000-ERREUR',
        '+END-IF',
        '+.',
      ].toSorted(),
    );
  });

  test('la version tierce remplacée par le dernier change set reste dans la base, en suppression', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, withMove(1), withMove(2), withMove(3)));

    expect(changes(result)).toEqual(['-MOVE 2 TO WS-X', '+MOVE 3 TO WS-X']);
  });

  test('des change sets connectés en fin de chaîne comptent comme le dernier : collés en une seule paire, le diff net est le même', () => {
    const last = stopRun(withMove(3));

    const separate = computeNetDiff(chainOf(PGM0_LINES, withMove(1), withMove(2), withMove(3), withMove(3), last));
    const merged = computeNetDiff(chainOf(PGM0_LINES, withMove(1), withMove(2), last));

    expect(changes(separate)).toEqual(['-GOBACK', '+STOP RUN', '-MOVE 2 TO WS-X', '+MOVE 3 TO WS-X']);
    expect(separate.reconstructedBase).toEqual(merged.reconstructedBase);
    expect(separate.differences).toEqual(merged.differences);
  });

  test('un change set vide ajouté en fin de chaîne ne change rien', () => {
    const states = [PGM0_LINES, withMove(1), withMove(2), withMove(3)];

    const withEmpty = computeNetDiff(chainOf(...states, withMove(3), withMove(3)));
    const without = computeNetDiff(chainOf(...states));

    expect(withEmpty.reconstructedBase).toEqual(without.reconstructedBase);
    expect(withEmpty.differences).toEqual(without.differences);
  });
});

describe('écarts tiers et change sets connectés', () => {
  test('chaque écart tiers a son résumé et son diff, de l’Après d’un change set vers l’Avant du suivant', () => {
    const before2 = [...replaced(ADD_2, 8), ...TRACER];

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, stopRun(before2)));

    expect(result.thirdPartyGaps).toEqual([
      {
        afterChangeSet: 1,
        added: 4,
        removed: 1,
        connected: false,
        summary: '+4 / −1',
        differences: [
          { kind: 'deletion', base: { start: 8, end: 9 }, after: { start: 8, end: 8 } },
          { kind: 'addition', base: { start: 23, end: 23 }, after: { start: 22, end: 26 } },
        ],
      },
    ]);
  });

  test('un écart tiers vide affiche « connectés »', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, stopRun(ADD_2)));

    expect(result.thirdPartyGaps).toEqual([
      { afterChangeSet: 1, added: 0, removed: 0, connected: true, summary: 'connectés', differences: [] },
    ]);
  });

  test('l’Après et l’Avant suivant sont connectés aux fins de ligne, aux colonnes 1-6 et 73-80 près', () => {
    const renumbered = ADD_2.map((line, i) => `${String((i + 1) * 100).padStart(6, '0')}${line.slice(6).padEnd(66)}T0007   `);
    const before2 = `${renumbered.join('\r\n')}\r\n`;

    const result = computeNetDiff({
      changeSets: [
        { before: text(PGM0_LINES), after: text(ADD_2) },
        { before: before2, after: text(stopRun(ADD_2)) },
      ],
    });

    expect(result.thirdPartyGaps.map((gap) => gap?.summary)).toEqual(['connectés']);
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    // La base montre chaque ligne telle qu'elle était dans l'Avant du dernier change set.
    expect(result.reconstructedBase[4]).toBe(renumbered[4]);
  });

  test('un seul change set n’a pas d’écart tiers', () => {
    expect(computeNetDiff(chainOf(PGM0_LINES, ADD_2)).thirdPartyGaps).toEqual([]);
  });
});

describe('chaîne incomplète', () => {
  test('un Après manquant arrête le diff net au dernier change set complet, avec une note', () => {
    const before2 = [...ADD_2, ...TRACER];
    const after2 = stopRun(before2);
    const before3 = replaced(after2, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const complete = chainOf(PGM0_LINES, ADD_2, before2, after2);

    const result = computeNetDiff({ changeSets: [...complete.changeSets, { before: text(before3) }] });

    const expected = computeNetDiff(complete);
    expect(result.reconstructedBase).toEqual(expected.reconstructedBase);
    expect(result.after).toEqual(after2);
    expect(result.differences).toEqual(expected.differences);
    expect(result.incomplete).toEqual({
      changeSet: 3,
      lastCompleteChangeSet: 2,
      message: "Change set 3 incomplet : ce diff net s'arrête à l'Après 2",
    });
    // L'écart tiers qui précède le change set incomplet est connu dès que son Avant est collé.
    expect(result.thirdPartyGaps.map((gap) => gap?.summary)).toEqual(['+4 / −0', '+1 / −1']);
  });

  test('un premier change set sans Après ne donne pas encore de diff net', () => {
    const result = computeNetDiff({ changeSets: [{ before: text(PGM0_LINES) }] });

    expect(result.reconstructedBase).toEqual([]);
    expect(result.after).toEqual([]);
    expect(result.differences).toEqual([]);
    expect(result.incomplete).toEqual({ changeSet: 1, lastCompleteChangeSet: 0, message: 'Change set 1 incomplet : pas encore de diff net' });
  });

  test('un écart tiers dont un texte manque n’a pas de résumé', () => {
    const result = computeNetDiff({ changeSets: [{ before: text(PGM0_LINES), after: text(ADD_2) }, { after: text(ADD_2) }] });

    expect(result.thirdPartyGaps).toEqual([null]);
    expect(result.incomplete?.changeSet).toBe(2);
  });

  test('une chaîne complète n’a pas de note', () => {
    expect(computeNetDiff(chainOf(PGM0_LINES, ADD_2)).incomplete).toBeNull();
  });
});
