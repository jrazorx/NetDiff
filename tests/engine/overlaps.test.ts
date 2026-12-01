// Les chevauchements du diff net : les scénarios du catalogue de la recherche
// (docs/research/diff-net-algorithme-et-cas-de-test.md, §4, familles C, D, E, F5, G6, G7, H4, I2, K),
// avec les résultats attendus mis à jour selon l'ADR-0003 et la spec : diff affiché direct, exception
// R10, réintroduction et écrasement probable comme natures de chevauchement. Un chevauchement est un
// endroit du diff net : ce qui s'y est passé (un ou plusieurs cas de la recherche) y est regroupé.
// Repères dans PGM0 (indices à partir de 0) : 4 GOBACK, 8 MOVE SPACES TO WS-LIB, 9 MOVE ZERO TO WS-CPT,
// 14 MOVE 'E001' TO WS-ERR, 17 ADD 1 TO WS-CPT, 21 DISPLAY WS-ERR.

import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { PGM0_LINES } from '../cobol/pgm0.ts';
import { chainOf, changes, code, inserted, nested, overlapsOf, replaced, zoneB } from './chain-notation.ts';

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

/** Un paragraphe qu'un tiers ajoute en fin de source. */
const TRACER = ['      *', '       8000-TRACER.', "           DISPLAY 'TRACE' WS-CPT", '           .'];

/** PGM0 après le change set le plus courant des scénarios : `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = replaced(PGM0_LINES, 17, zoneB('ADD 2 TO WS-CPT'));

/** Un change set « éloigné » : une modification sans rapport, `GOBACK` devient `STOP RUN`. */
function stopRun(lines: readonly string[]): string[] {
  return lines.map((line) => (line === zoneB('GOBACK') ? zoneB('STOP RUN') : line));
}

describe('C. un tiers modifie une ligne du Work Item', () => {
  test('C1 : la ligne tierce écrite sur du code du Work Item reste en contexte, marquée comme chevauchement', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 10, zoneB('INITIALIZE WS-TOTAL'));
    const after2 = replaced(before2, 22, zoneB('DISPLAY WS-ERR WS-CODE'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2));

    expect(changes(result)).toEqual(['-DISPLAY WS-ERR', '+DISPLAY WS-ERR WS-CODE']);
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: '=INITIALIZE WS-TOTAL', events: ['(i) écart 1 : MOVE ZERO TO WS-TOTAL → INITIALIZE WS-TOTAL'] },
    ]);
    expect(result.overlaps[0]!.place).toEqual({ kind: 'lines', side: 'base', lines: { start: 10, end: 11 } });
    expect(result.overlaps[0]!.difference).toBeNull();
  });

  test('C2 : quand le Work Item reprend ensuite la ligne tierce, les deux chevauchements chaînés sont au même endroit', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 10, zoneB('INITIALIZE WS-TOTAL'));
    const after2 = replaced(before2, 10, zoneB('INITIALIZE WS-TOTAL WS-MAX'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2));

    expect(changes(result)).toEqual(['-INITIALIZE WS-TOTAL', '+INITIALIZE WS-TOTAL WS-MAX']);
    expect(overlapsOf(result)).toEqual([
      {
        nature: '!',
        at: '-INITIALIZE WS-TOTAL',
        events: [
          '(i) écart 1 : MOVE ZERO TO WS-TOTAL → INITIALIZE WS-TOTAL',
          '(iii) change set 2 : INITIALIZE WS-TOTAL → INITIALIZE WS-TOTAL WS-MAX',
        ],
      },
    ]);
    expect(result.overlaps[0]!.difference).toBe(0);
  });

  test('C3 : un ajout du Work Item est coupé par la ligne qu’un tiers y a modifiée, marquée en contexte', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.map((line) => line.replace("'E002'", "'E099'"));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(changes(result)).toEqual([
      '-GOBACK',
      '+PERFORM 3000-CONTROLER',
      '+STOP RUN',
      '+*',
      '+3000-CONTROLER.',
      '+IF WS-MONTANT < ZERO',
      '+PERFORM 9000-ERREUR',
      '+END-IF',
      '+.',
    ]);
    expect(result.differences.slice(-2).map((d) => d.after)).toEqual([
      { start: 24, end: 27 },
      { start: 28, end: 31 },
    ]);
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: "=MOVE 'E099' TO WS-ERR", events: ["(i) écart 1 : MOVE 'E002' TO WS-ERR → MOVE 'E099' TO WS-ERR"] },
    ]);
  });
});

describe('D. un tiers supprime une ligne du Work Item', () => {
  test('D1 : la ligne supprimée, absente des deux côtés, est signalée par un bandeau, juste après l’ajout où elle était', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.filter((line) => !line.includes("'E002'"));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(changes(result).at(-1)).toBe('+.');
    expect(overlapsOf(result)).toEqual([{ nature: '!', at: "×MOVE 'E002' TO WS-ERR", events: ["(ii) écart 1 : MOVE 'E002' TO WS-ERR"] }]);
    // Une différence n'est jamais coupée : le bandeau suit l'ajout de 3000-CONTROLER, en fin de source.
    expect(result.overlaps[0]!.place).toEqual({ kind: 'banner', base: 23, after: 30, lines: [nested("MOVE 'E002' TO WS-ERR")] });
    expect(result.overlaps[0]!.difference).toBeNull();
  });

  test('D2 : un tiers qui retire tout l’ajout du Work Item donne un bandeau à chaque endroit, chacun regroupant ses lignes', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const after2 = replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR WS-CODE'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, PGM0_LINES, after2));

    expect(changes(result)).toEqual(['-DISPLAY WS-ERR', '+DISPLAY WS-ERR WS-CODE']);
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: '×PERFORM 3000-CONTROLER', events: ['(ii) écart 1 : PERFORM 3000-CONTROLER'] },
      {
        nature: '!',
        at: `×${PARA_3000.map(code).join(' / ')}`,
        events: [`(ii) écart 1 : ${PARA_3000.map(code).join(' / ')}`],
      },
    ]);
    expect(result.overlaps.map((overlap) => overlap.place.kind === 'banner' && [overlap.place.base, overlap.place.after])).toEqual([
      [4, 4],
      [23, 23],
    ]);
  });

  test('D3 : la ligne que le Work Item rajoute à l’identique n’est pas confondue avec la sienne, supprimée : c’est une réintroduction', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, PGM0_LINES, after1));

    expect(changes(result)).toEqual(['+MOVE ZERO TO WS-TOTAL']);
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: '×MOVE ZERO TO WS-TOTAL', events: ['(ii) écart 1 : MOVE ZERO TO WS-TOTAL'] },
      { nature: 'R', at: '+MOVE ZERO TO WS-TOTAL', events: ['R change set 2 : MOVE ZERO TO WS-TOTAL'] },
    ]);
  });
});

describe('E. le Work Item modifie ou supprime une ligne tierce', () => {
  const before2 = inserted(ADD_2, 10, zoneB('MOVE ZERO TO WS-TIERS'));

  test('E1 : la ligne tierce que le Work Item modifie est en suppression, marquée côté base', () => {
    const after2 = replaced(before2, 10, zoneB('INITIALIZE WS-TIERS'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    expect(changes(result)).toEqual(['-MOVE ZERO TO WS-TIERS', '+INITIALIZE WS-TIERS', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: '-MOVE ZERO TO WS-TIERS', events: ['(iii) change set 2 : MOVE ZERO TO WS-TIERS → INITIALIZE WS-TIERS'] },
    ]);
  });

  test('E2 : la ligne tierce que le Work Item supprime est en suppression, marquée', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, replaced(before2, 10)));

    expect(changes(result)).toEqual(['-MOVE ZERO TO WS-TIERS', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    expect(overlapsOf(result)).toEqual([{ nature: '!', at: '-MOVE ZERO TO WS-TIERS', events: ['(iii) change set 2 : MOVE ZERO TO WS-TIERS'] }]);
  });

  test('E3 : le Work Item qui remet une ligne tierce dans son état d’avant l’écart tiers fait un écrasement probable', () => {
    const merged = replaced(ADD_2, 14, nested("MOVE 'E101' TO WS-ERR"));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, merged, ADD_2));

    expect(changes(result)).toEqual(["-MOVE 'E101' TO WS-ERR", "+MOVE 'E001' TO WS-ERR", '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    expect(overlapsOf(result)).toEqual([
      { nature: 'É', at: "-MOVE 'E101' TO WS-ERR", events: ["(iii) change set 2 : MOVE 'E101' TO WS-ERR → MOVE 'E001' TO WS-ERR"] },
    ]);
    expect(result.overlaps[0]!.events[0]!.nature).toBe('probable-overwrite');
  });

  test('E5 : la base montre la version tierce de la ligne que le Work Item modifie, pas celle d’Avant 1', () => {
    const tiers = replaced(ADD_2, 21, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const after2 = replaced(ADD_2, 21, zoneB('DISPLAY WS-ERR WS-CODE UPON CONSOLE'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, tiers, after2));

    expect(changes(result)).toEqual([
      '-ADD 1 TO WS-CPT',
      '+ADD 2 TO WS-CPT',
      '-DISPLAY WS-ERR UPON CONSOLE',
      '+DISPLAY WS-ERR WS-CODE UPON CONSOLE',
    ]);
    expect(overlapsOf(result)).toEqual([
      {
        nature: '!',
        at: '-DISPLAY WS-ERR UPON CONSOLE',
        events: ['(iii) change set 2 : DISPLAY WS-ERR UPON CONSOLE → DISPLAY WS-ERR WS-CODE UPON CONSOLE'],
      },
    ]);
  });

  test('un Work Item qui modifie une ligne tierce sans la remettre dans son état d’avant n’écrase rien', () => {
    const merged = replaced(ADD_2, 14, nested("MOVE 'E101' TO WS-ERR"));
    const after2 = replaced(ADD_2, 14, nested("MOVE 'E102' TO WS-ERR"));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, merged, after2));

    expect(overlapsOf(result).map((overlap) => overlap.nature)).toEqual(['!']);
  });

  test('E4 : le Work Item rajoute une ligne que l’écart tiers précédent venait de supprimer au même endroit : réintroduction', () => {
    const before2 = replaced(ADD_2, 8);

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, ADD_2));

    expect(changes(result)).toEqual(['+MOVE SPACES TO WS-LIB', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    expect(overlapsOf(result)).toEqual([
      { nature: 'R', at: '+MOVE SPACES TO WS-LIB', events: ['R change set 2 : MOVE SPACES TO WS-LIB'] },
    ]);
    expect(result.overlaps[0]!.difference).toBe(0);
  });

  test('une ligne rajoutée ailleurs que là où le tiers l’a supprimée n’est pas une réintroduction', () => {
    const before2 = replaced(ADD_2, 8);
    const after2 = inserted(before2, 19, zoneB('MOVE SPACES TO WS-LIB'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    expect(overlapsOf(result)).toEqual([]);
  });

  test('une réintroduction que le Work Item retire ensuite lui-même ne laisse rien', () => {
    const before2 = replaced(ADD_2, 8);

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, ADD_2, ADD_2, before2));

    expect(overlapsOf(result)).toEqual([]);
  });
});

describe('chevauchements dans du travail annulé, du code déplacé, une réécriture', () => {
  test('F5 : quand le Work Item retire son paragraphe, la ligne qu’un tiers y avait modifiée reste en suppression, avec les deux chevauchements', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.map((line) => line.replace("'E002'", "'E099'"));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, PGM0_LINES));

    expect(changes(result)).toEqual(["-MOVE 'E099' TO WS-ERR"]);
    expect(overlapsOf(result)).toEqual([
      {
        nature: '!',
        at: "-MOVE 'E099' TO WS-ERR",
        events: ["(i) écart 1 : MOVE 'E002' TO WS-ERR → MOVE 'E099' TO WS-ERR", "(iii) change set 2 : MOVE 'E099' TO WS-ERR"],
      },
    ]);
  });

  test('H4 : le Work Item qui déplace un paragraphe tiers fait un seul chevauchement sur les lignes tierces supprimées', () => {
    const before2 = [...ADD_2, ...TRACER];
    const after2 = [...ADD_2.slice(0, 6), ...TRACER, ...ADD_2.slice(6)];

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    const tracer = TRACER.map(code).join(' / ');
    expect(changes(result).filter((line) => line.startsWith('-') && !line.startsWith('-ADD'))).toEqual(TRACER.map((line) => `-${code(line)}`));
    expect(overlapsOf(result)).toEqual([{ nature: '!', at: `-${tracer}`, events: [`(iii) change set 2 : ${tracer}`] }]);
  });

  test('I2 : une source réécrite par un tiers fait disparaître la ligne du Work Item, signalée par un bandeau', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = ['       PROCEDURE DIVISION.', '       0000-PRINCIPAL.', zoneB('CALL "SOUSPGM"'), zoneB('GOBACK'), zoneB('.')];
    const after2 = inserted(before2, 3, zoneB('DISPLAY "FIN"'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2));

    expect(changes(result)).toEqual(['+DISPLAY "FIN"']);
    expect(overlapsOf(result)).toEqual([{ nature: '!', at: '×MOVE ZERO TO WS-TOTAL', events: ['(ii) écart 1 : MOVE ZERO TO WS-TOTAL'] }]);
    expect(result.overlaps[0]!.place).toMatchObject({ base: 5, after: 6 });
  });
});

describe('K. interactions croisées sur cinq change sets', () => {
  test('K1 : un écrasement probable sur la ligne remise par le Work Item, et un bandeau pour la ligne supprimée par un tiers', () => {
    const after1 = [...inserted(PGM0_LINES, 4, zoneB('PERFORM 3000-CONTROLER')), ...PARA_3000];
    const before2 = after1.map((line) => line.replace("'E002'", "'E099'"));
    const after2 = inserted(after1, 28, nested('MOVE WS-MONTANT TO WS-LIB'));
    const after3 = inserted(after2, 11, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before4 = replaced(replaced(after3, 11), 22, zoneB('DISPLAY WS-ERR UPON CONSOLE'));
    const after4 = inserted(before4, 11, zoneB('INITIALIZE WS-TOTAL'));
    const before5 = [...after4, ...TRACER];
    const after5 = replaced(before5, 5);

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, after2, after2, after3, before4, after4, before5, after5));

    expect(overlapsOf(result)).toEqual([
      { nature: '!', at: '×MOVE ZERO TO WS-TOTAL', events: ['(ii) écart 3 : MOVE ZERO TO WS-TOTAL'] },
      {
        nature: 'É',
        at: "+MOVE 'E002' TO WS-ERR",
        events: [
          "(i) écart 1 : MOVE 'E002' TO WS-ERR → MOVE 'E099' TO WS-ERR",
          "(iii) change set 2 : MOVE 'E099' TO WS-ERR → MOVE 'E002' TO WS-ERR / MOVE WS-MONTANT TO WS-LIB",
        ],
      },
    ]);
    expect(result.overlaps[0]!.place).toMatchObject({ base: 10, after: 10 });
    expect(result.overlaps[1]!.difference).toBe(result.differences.length - 1);
  });

  test('K3 : un ping-pong sur une même ligne ne fait qu’un chevauchement, sur la dernière version tierce, avec toute son histoire', () => {
    const withMove = (n: number) => inserted(PGM0_LINES, 10, zoneB(`MOVE ${n} TO WS-X`));
    const states = Array.from({ length: 10 }, (_, k) => (k === 0 ? PGM0_LINES : withMove(k)));

    const result = computeNetDiff(chainOf(...states));

    expect(changes(result)).toEqual(['-MOVE 8 TO WS-X', '+MOVE 9 TO WS-X']);
    expect(overlapsOf(result)).toEqual([
      {
        nature: '!',
        at: '-MOVE 8 TO WS-X',
        events: [1, 2, 3, 4].flatMap((k) => [
          `(i) écart ${k} : MOVE ${2 * k - 1} TO WS-X → MOVE ${2 * k} TO WS-X`,
          `(iii) change set ${k + 1} : MOVE ${2 * k} TO WS-X → MOVE ${2 * k + 1} TO WS-X`,
        ]),
      },
    ]);
  });
});

describe('G. lignes identiques : chevauchements ambigus, signalés, jamais tranchés en silence', () => {
  test('G6 : un tiers supprime l’une de deux lignes identiques, l’une du Work Item : le résultat est l’une des deux lectures, signalée ambiguë', () => {
    const after1 = inserted(PGM0_LINES, 16, nested('PERFORM 9000-ERREUR'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, PGM0_LINES, stopRun(PGM0_LINES)));

    // (a) le tiers a supprimé la ligne du Work Item : rien à relire, un bandeau ;
    // (b) il a supprimé la ligne d'Avant 1 : la ligne du Work Item reste un ajout.
    const readings = [
      { changes: ['-GOBACK', '+STOP RUN'], overlaps: [{ nature: '?', at: '×PERFORM 9000-ERREUR', events: ['(ii) écart 1 : PERFORM 9000-ERREUR'] }] },
      {
        changes: ['-GOBACK', '+STOP RUN', '+PERFORM 9000-ERREUR'],
        overlaps: [{ nature: '?', at: '+PERFORM 9000-ERREUR', events: ['(ii) écart 1 : PERFORM 9000-ERREUR'] }],
      },
    ];
    expect(readings).toContainEqual({ changes: changes(result), overlaps: overlapsOf(result) });
  });

  test('G7 : une ligne identique déplacée d’une ligne par le Work Item a deux lectures de même coût, signalées ambiguës', () => {
    const before2 = inserted(ADD_2, 10, zoneB('PERFORM 9000-ERREUR'));
    const after2 = inserted(ADD_2, 9, zoneB('PERFORM 9000-ERREUR'));

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, before2, after2));

    // (a) le Work Item supprime la ligne tierce et en ajoute une identique plus haut ;
    // (b) il déplace MOVE ZERO TO WS-CPT sous la ligne tierce, qu'il ne touche pas.
    expect(overlapsOf(result)).toHaveLength(1);
    expect(['-PERFORM 9000-ERREUR', '=PERFORM 9000-ERREUR']).toContain(overlapsOf(result)[0]!.at);
    expect(overlapsOf(result)[0]).toMatchObject({ nature: '?', events: ['(iii) change set 2 : PERFORM 9000-ERREUR'] });
  });

  test('deux lignes identiques voisines du même acteur ne rendent rien ambigu', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'), zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 10, zoneB('INITIALIZE WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, stopRun(before2)));

    expect(overlapsOf(result).map((overlap) => overlap.nature)).toEqual(['!']);
  });
});

describe('chevauchements sans ligne affichée', () => {
  test('une ligne tierce écrite sur du code du Work Item, puis supprimée par lui avant le dernier change set, laisse un bandeau', () => {
    // R10 écarte la ligne tierce de la base : rien ne reste à l'écran, mais le chevauchement a eu lieu.
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 10, zoneB('INITIALIZE WS-TOTAL'));

    const before3 = [...PGM0_LINES, ...TRACER];

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, PGM0_LINES, before3, stopRun(before3)));

    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN']);
    expect(overlapsOf(result)).toEqual([
      {
        nature: '!',
        at: '×MOVE ZERO TO WS-TOTAL / INITIALIZE WS-TOTAL',
        events: ['(i) écart 1 : MOVE ZERO TO WS-TOTAL → INITIALIZE WS-TOTAL', '(iii) change set 2 : INITIALIZE WS-TOTAL'],
      },
    ]);
  });
});

describe('toggles', () => {
  test('« Ignorer les espaces » s’applique aux chevauchements : un tiers qui réindente une ligne du Work Item ne la touche pas', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'));
    const before2 = replaced(after1, 10, nested('MOVE  ZERO  TO  WS-TOTAL'));
    const chain = chainOf(PGM0_LINES, after1, before2, stopRun(before2));

    expect(overlapsOf(computeNetDiff(chain)).map((overlap) => overlap.events)).toEqual([
      ['(i) écart 1 : MOVE ZERO TO WS-TOTAL → MOVE  ZERO  TO  WS-TOTAL'],
    ]);
    expect(computeNetDiff(chain, { ignoreWhitespace: true, ignoreCase: false }).overlaps).toEqual([]);
  });
});
