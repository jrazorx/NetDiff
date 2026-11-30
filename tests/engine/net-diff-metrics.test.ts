// Métrique de qualité sur lignes répétitives (spec, « Testing Decisions » ; recherche sur l'algorithme,
// §2.4) : la part des chaînes dont la base reconstituée égale exactement la vérité du générateur. Avec
// des lignes répétitives, l'attribution a des ambiguïtés qu'aucun algorithme ne peut lever (quel
// `END-IF` a survécu, de quel côté d'une ligne supprimée une ligne insérée se place) : c'est une
// métrique, avec un seuil de non-régression, et non une propriété.
//
// L'échantillon est tiré d'une graine fixe : la mesure est reproductible. Les déplacements par un tiers
// en sont exclus, comme dans la recherche : quel bloc a bougé y est indécidable par nature.

import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { chainScript, runModel, type ModelOptions } from '../cobol/chain-model.ts';

/** 1 200 chaînes de 1 à 5 change sets, de 0 à 4 opérations par transition. */
const SAMPLE = [1, 2, 3].flatMap((seed) => fc.sample(chainScript(5, 4), { seed, numRuns: 400 }));

const THRESHOLD = 0.96;

function exactBaseRate(options: ModelOptions): number {
  let exact = 0;
  for (const script of SAMPLE) {
    const model = runModel(script, options);
    const { reconstructedBase } = computeNetDiff(model.chain);
    if (reconstructedBase.length === model.base.length && reconstructedBase.every((line, i) => line === model.base[i])) exact++;
  }
  return exact / SAMPLE.length;
}

describe('base exacte sur lignes répétitives', () => {
  test.each([
    ['sans chevauchement', { overlaps: false }],
    ['avec chevauchements', { overlaps: true }],
  ] as const)(`%s : au moins ${THRESHOLD * 100} % des chaînes`, (label, options) => {
    const rate = exactBaseRate(options);

    console.log(`Base exacte, ${label} : ${(rate * 100).toFixed(1)} % de ${SAMPLE.length} chaînes`);
    expect(rate).toBeGreaterThanOrEqual(THRESHOLD);
  });
});
