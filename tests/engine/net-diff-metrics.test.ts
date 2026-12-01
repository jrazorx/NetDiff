// Métrique de qualité sur lignes répétitives (spec, « Testing Decisions » ; recherche sur l'algorithme,
// §2.4) : la part des chaînes dont la base reconstituée égale exactement la vérité du générateur. Avec
// des lignes répétitives, l'attribution a des ambiguïtés qu'aucun algorithme ne peut lever (quel
// `END-IF` a survécu, de quel côté d'une ligne supprimée une ligne insérée se place) : c'est une
// métrique, avec un seuil de non-régression, et non une propriété.
//
// L'échantillon est tiré d'une graine fixe : la mesure est reproductible. Les déplacements par un tiers
// en sont exclus, comme dans la recherche : quel bloc a bougé y est indécidable par nature.
//
// Les chevauchements aussi (spec : chevauchements manqués ≤ 2 %, taux de chevauchements ambigus suivi) :
// avec des lignes répétitives, quel `END-IF` un diff a supprimé est parfois indécidable.
//
// Et la relation « fusionner deux change sets connectés en un seul ne change pas la base » : avec des
// lignes répétitives, le diff du change set fusionné peut garder un autre `.` que les deux diffs qu'il
// remplace, et la base change alors de lignes, pas seulement d'ordre.

import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { chainScript, mergedConnected, runModel, type ModelOptions } from '../cobol/chain-model.ts';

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

/**
 * Chevauchements manqués : les modifications vraies (celles du générateur) qu'aucune modification du
 * moteur ne signale. Une modification du moteur en signale une vraie si elle est de la même transition
 * (même acteur, même change set) et touche au moins une ligne de même texte ; chacune n'en signale qu'une.
 * Un chevauchement ambigu (`?`) signale aussi : le relecteur est prévenu de regarder là.
 */
function overlapMetrics(): { truth: number; missed: number; overlaps: number; ambiguous: number } {
  let truth = 0;
  let missed = 0;
  let overlaps = 0;
  let ambiguous = 0;
  for (const script of SAMPLE) {
    const model = runModel(script, { overlaps: true });
    const result = computeNetDiff(model.chain);
    overlaps += result.overlaps.length;
    ambiguous += result.overlaps.filter((overlap) => overlap.nature === 'ambiguous').length;
    const found = result.overlaps.flatMap((overlap) => overlap.events).filter((event) => event.kind !== 'reintroduction');
    const actor = (kind: string) => kind.startsWith('third-party');
    for (const event of model.overlaps) {
      truth++;
      const match = found.findIndex(
        (candidate) =>
          candidate.changeSet === event.changeSet &&
          actor(candidate.kind) === actor(event.kind) &&
          candidate.lines.some((line) => event.lines.includes(line)),
      );
      if (match === -1) missed++;
      else found.splice(match, 1);
    }
  }
  return { truth, missed, overlaps, ambiguous };
}

/** Seuil de non-régression du taux de chevauchements ambigus, mesuré à 2,9 % (23 sur 801). */
const AMBIGUOUS_CEILING = 0.05;

describe('chevauchements sur lignes répétitives', () => {
  let measured: ReturnType<typeof overlapMetrics> | undefined;
  const metrics = () => (measured ??= overlapMetrics());

  test('au plus 2 % de chevauchements manqués', () => {
    const { missed, truth } = metrics();
    const rate = missed / truth;

    console.log(`Chevauchements manqués : ${missed} sur ${truth} (${(rate * 100).toFixed(1)} %)`);
    expect(rate).toBeLessThanOrEqual(0.02);
  });

  test(`taux de chevauchements ambigus suivi : au plus ${AMBIGUOUS_CEILING * 100} %`, () => {
    const { ambiguous, overlaps } = metrics();
    const rate = ambiguous / overlaps;

    console.log(`Chevauchements ambigus : ${ambiguous} sur ${overlaps} (${(rate * 100).toFixed(1)} %)`);
    expect(rate).toBeLessThanOrEqual(AMBIGUOUS_CEILING);
  });
});

/** Seuil de non-régression de la base inchangée par la fusion, mesurée à 99,2 % sans chevauchement et à 98,9 % avec, sur 946 chaînes. */
const MERGE_THRESHOLD = 0.97;

/** La part des chaînes d'au moins deux change sets dont la base ne change pas, ordre compris, quand on fusionne deux change sets connectés. */
function unchangedByMergeRate(options: ModelOptions): { rate: number; chains: number } {
  let unchanged = 0;
  let chains = 0;
  SAMPLE.forEach((script, index) => {
    if (script.transitions.length < 3) return;
    chains++;
    const { model, merged } = mergedConnected(script, index, options);
    const base = computeNetDiff(model.chain).reconstructedBase;
    const mergedBase = computeNetDiff(merged).reconstructedBase;
    if (mergedBase.length === base.length && mergedBase.every((line, i) => line === base[i])) unchanged++;
  });
  return { rate: unchanged / chains, chains };
}

describe('fusion de deux change sets connectés sur lignes répétitives', () => {
  test.each([
    ['sans chevauchement', { overlaps: false }],
    ['avec chevauchements', { overlaps: true }],
  ] as const)(`%s : la base ne change pas, ordre compris, dans au moins ${MERGE_THRESHOLD * 100} % des chaînes`, (label, options) => {
    const { rate, chains } = unchangedByMergeRate(options);

    console.log(`Base inchangée par la fusion, ${label} : ${(rate * 100).toFixed(1)} % de ${chains} chaînes`);
    expect(rate).toBeGreaterThanOrEqual(MERGE_THRESHOLD);
  });
});
