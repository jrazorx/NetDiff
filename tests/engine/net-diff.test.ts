import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { PGM0, PGM0_LINES, replaceLine, text } from '../cobol/pgm0.ts';

describe('diff net d’un seul change set', () => {
  test('un Avant et un Après identiques ne donnent aucune différence', () => {
    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: PGM0 }] });

    expect(result.reconstructedBase).toEqual(PGM0_LINES);
    expect(result.after).toEqual(PGM0_LINES);
    expect(result.differences).toEqual([]);
  });

  test('une ligne changée par le change set forme une modification, à la même place des deux côtés', () => {
    const after = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after }] });

    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 14, end: 15 }, after: { start: 14, end: 15 } },
    ]);
  });

  test('des changements séparés par des lignes inchangées forment autant de différences', () => {
    // Le change set ajoute MOVE ZERO TO WS-TOTAL dans 1000-INIT, supprime MOVE SPACES TO WS-LIB
    // et change ADD 1 TO WS-CPT dans 2000-TRAITER.
    const after = text([
      ...PGM0_LINES.slice(0, 8),
      '           MOVE ZERO TO WS-CPT',
      '           MOVE ZERO TO WS-TOTAL',
      ...PGM0_LINES.slice(10, 17),
      '           ADD 1 TO WS-CPT WS-TOTAL',
      ...PGM0_LINES.slice(18),
    ]);

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after }] });

    expect(result.differences).toEqual([
      { kind: 'deletion', base: { start: 8, end: 9 }, after: { start: 8, end: 8 } },
      { kind: 'addition', base: { start: 10, end: 10 }, after: { start: 9, end: 10 } },
      { kind: 'modification', base: { start: 17, end: 18 }, after: { start: 17, end: 18 } },
    ]);
  });

  test('un Avant vide donne une base vide et un seul ajout : la source est créée par le Work Item', () => {
    const after = text(PGM0_LINES.slice(0, 7));

    const result = computeNetDiff({ changeSets: [{ before: '', after }] });

    expect(result.reconstructedBase).toEqual([]);
    expect(result.differences).toEqual([
      { kind: 'addition', base: { start: 0, end: 0 }, after: { start: 0, end: 7 } },
    ]);
  });

  test('les lignes affichées sont celles du texte collé, sans leurs fins de ligne CRLF', () => {
    const crlf = PGM0_LINES.slice(0, 3).join('\r\n');

    const result = computeNetDiff({ changeSets: [{ before: crlf, after: crlf }] });

    expect(result.reconstructedBase).toEqual(PGM0_LINES.slice(0, 3));
    expect(result.after).toEqual(PGM0_LINES.slice(0, 3));
  });
});
