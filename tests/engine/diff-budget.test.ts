// Budget du diff ligne à ligne : moins de 2 s sur 50 000 lignes, et un temps borné dans les pires
// cas, sans récursion profonde ni débordement de pile (recherche sur l'algorithme, §4.N).

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type NetDiff } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';
import { drawLines, editProgram, seededRandom, syntheticProgram } from '../cobol/synthetic.ts';
import { fastest } from '../timing.ts';
import { expectValidDiff } from './diff-checks.ts';

const BUDGET_MS = 2_000;
const LINES = 50_000;

function timedNetDiff(before: readonly string[], after: readonly string[]): { result: NetDiff; ms: number } {
  const beforeText = text(before);
  const afterText = text(after);
  return fastest(() => computeNetDiff({ changeSets: [{ before: beforeText, after: afterText }] }), BUDGET_MS);
}

const REPETITIVE = ['      *', '           .', '           END-IF', '           MOVE SPACES TO WS-LIB'];

describe(`budget : un diff sur ${LINES} lignes en moins de 2 s`, () => {
  test('N1 : une source de 50 000 lignes et 500 éditions réalistes', () => {
    const random = seededRandom(1);
    const before = syntheticProgram(random, LINES);
    const after = editProgram(random, before, 500);

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N2 : 5 000 éditions dans un seul diff, donc des milliers de petites différences', () => {
    const random = seededRandom(2);
    const before = syntheticProgram(random, LINES);
    const after = editProgram(random, before, 5_000);

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(result.differences.length).toBeGreaterThan(3_000);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N1 avec une ligne D toutes les 7 lignes, sans la clause : les deux côtés sont relus pour comparer leurs lignes D comme du code', () => {
    const random = seededRandom(10);
    const before = syntheticProgram(random, LINES).map((line, index) =>
      index % 7 === 3 ? `      D    DISPLAY 'TRACE ${index} : ' WS-CLIENT` : line,
    );
    const after = editProgram(random, before, 500);

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(result.pairs.some((pairs) => pairs.length > 0)).toBe(true);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('deux programmes de 50 000 lignes sans rapport', () => {
    const before = syntheticProgram(seededRandom(3), LINES);
    const after = syntheticProgram(seededRandom(4), LINES).map((line) => line.replace(/-TRAITER\./, '-CONTROLER.'));

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
});

describe('pires cas : un temps borné, sans débordement de pile', () => {
  test('N3 : 50 000 lignes tirées de 4 lignes répétitives, entièrement réécrites', () => {
    // Toutes les lignes apparaissent plus de 64 fois : histogram passe la main à Myers, dont le coût
    // serait quadratique sans borne.
    const before = drawLines(seededRandom(5), REPETITIVE, LINES);
    const after = drawLines(seededRandom(6), REPETITIVE, LINES);

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N3 : une réécriture sans aucune ligne commune devient une seule modification', () => {
    const before = drawLines(seededRandom(7), REPETITIVE, LINES);
    const after = drawLines(seededRandom(8), ['           GOBACK', '           CONTINUE'], LINES);

    const { result, ms } = timedNetDiff(before, after);

    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 0, end: LINES }, after: { start: 0, end: LINES } },
    ]);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N4 : des paires de lignes uniques échangées, où chaque ancre ne retire que deux lignes', () => {
    // Pour histogram, chaque découpage laisse une région à peine plus petite : sans garde-fou, le
    // temps serait quadratique.
    const before = Array.from({ length: LINES }, (_, i) => `           MOVE ${i} TO WS-CPT`);
    const after = before.map((_, i) => before[i % 2 === 0 ? Math.min(i + 1, LINES - 1) : i - 1]!);

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N4 : des suites communes de plus en plus longues, où chaque ancre se trouve en fin de région', () => {
    // La plus longue suite commune est toujours la dernière : une récursion sur la région de gauche
    // s'enfoncerait d'un niveau par suite.
    const before: string[] = [];
    const after: string[] = [];
    for (let run = 1; before.length < LINES; run++) {
      before.push(`           MOVE 'A${run}' TO WS-LIB`);
      after.push(`           MOVE 'B${run}' TO WS-LIB`);
      for (let k = 0; k < run; k++) {
        before.push(`           ADD ${run} TO WS-CPT-${k}`);
        after.push(`           ADD ${run} TO WS-CPT-${k}`);
      }
    }

    const { result, ms } = timedNetDiff(before, after);

    expectValidDiff(before, after, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
});
