// Budget du diff net d'une chaîne (spec, story 110 ; recherche sur l'algorithme, §4.N) : 10 change sets
// sur 50 000 lignes en moins de 2 s en usage normal, et un temps borné dans les pires cas.

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type Chain, type ComparisonOptions, type NetDiff } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';
import { editProgram, seededRandom, statement, syntheticProgram, type Random } from '../cobol/synthetic.ts';
import { fastest } from '../timing.ts';
import { expectValidDiff } from './diff-checks.ts';

const BUDGET_MS = 2_000;
const LINES = 50_000;
const CHANGE_SETS = 10;

/** La chaîne de 10 change sets dont chaque état (Avant 1, Après 1, Avant 2…) dérive du précédent par `edit`. */
function chainOf(
  random: Random,
  edit: (lines: readonly string[]) => string[],
  initial: string[] = syntheticProgram(random, LINES),
): { chain: Chain; last: string[] } {
  let state = initial;
  const states = [state];
  for (let k = 1; k < 2 * CHANGE_SETS; k++) states.push((state = edit(state)));
  const changeSets = [];
  for (let k = 0; k < states.length; k += 2) changeSets.push({ before: text(states[k]!), after: text(states[k + 1]!) });
  return { chain: { changeSets }, last: state };
}

/** Le diff net de la chaîne, et la durée du plus rapide de ses calculs (budget de 2 s, 2,5 fois plus dans le pire cas). */
function timed(chain: Chain, options?: ComparisonOptions, budget = BUDGET_MS): { result: NetDiff; ms: number } {
  return fastest(() => computeNetDiff(chain, options), budget);
}

describe(`budget : ${CHANGE_SETS} change sets sur ${LINES} lignes en moins de 2 s`, () => {
  test('N1 : 200 éditions réalistes à chaque change set et à chaque écart tiers', () => {
    const random = seededRandom(21);
    const { chain, last } = chainOf(random, (lines) => editProgram(random, lines, 200));

    const { result, ms } = timed(chain);

    expect(result.after).toEqual(last);
    // Les lignes synthétiques sont leurs propres clés : colonnes 1-6 à blanc, aucun blanc de fin.
    expectValidDiff(result.reconstructedBase, last, result.differences);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N2 : 2 000 éditions à chaque transition, donc des milliers de petites différences', () => {
    const random = seededRandom(22);
    const { chain } = chainOf(random, (lines) => editProgram(random, lines, 2_000));

    const { result, ms } = timed(chain);

    expect(result.differences.length).toBeGreaterThan(5_000);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('des change sets tous connectés : chaque Avant est le texte de l’Après précédent', () => {
    const random = seededRandom(23);
    const { chain } = chainOf(random, (lines) => editProgram(random, lines, 200));
    const connected: Chain = {
      changeSets: chain.changeSets.map((changeSet, k) => ({ before: k === 0 ? changeSet.before : chain.changeSets[k - 1]!.after, after: changeSet.after })),
    };

    const { result, ms } = timed(connected);

    expect(result.thirdPartyGaps.every((gap) => gap?.connected)).toBe(true);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N1 collée avec une paire inversée et deux change sets dans le désordre : les contrôles de saisie les signalent', () => {
    const random = seededRandom(27);
    const { chain } = chainOf(random, (lines) => editProgram(random, lines, 200));
    const changeSets = [...chain.changeSets];
    changeSets[2] = { before: changeSets[2]!.after, after: changeSets[2]!.before };
    [changeSets[6], changeSets[7]] = [changeSets[7]!, changeSets[6]!];

    const { result, ms } = timed({ changeSets });

    // Le programme synthétique, très répétitif, a aussi du code du Work Item déplacé par un tiers.
    const swaps = result.alerts.filter((alert) => alert.kind === 'inverted-pair' || alert.kind === 'change-sets-out-of-order');
    expect(swaps).toEqual([
      expect.objectContaining({ kind: 'inverted-pair', changeSet: 3 }),
      expect.objectContaining({ kind: 'change-sets-out-of-order', changeSets: [7, 8] }),
    ]);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  test('N1 avec « Ignorer les espaces » et « Ignorer la casse », sur une source dont presque chaque ligne porte un littéral', () => {
    const random = seededRandom(26);
    // Chaque ligne distincte reçoit sa clé de comparaison, et chaque littéral se repère à l'analyseur lexical.
    const initial = syntheticProgram(random, LINES).map((line, i) => (i > 0 && line.length < 50 ? `${line} 'Ligne ${i}'` : line));
    const { chain, last } = chainOf(random, (lines) => editProgram(random, lines, 200), initial);

    const { result, ms } = timed(chain, { ignoreWhitespace: true, ignoreCase: true });

    expect(result.after).toEqual(last);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
});

describe('pire cas : un temps borné', () => {
  test('N5 : chaque change set et chaque écart tiers réécrit 30 % des lignes', () => {
    // Le weave compte alors près d'un demi-million de lignes : tout y est en tableaux typés.
    const random = seededRandom(25);
    const rewrite = (lines: readonly string[]) => lines.map((line, i) => (i > 0 && random() < 0.3 ? statement(random)[0]! : line));
    const { chain, last } = chainOf(random, rewrite);

    const { result, ms } = timed(chain, undefined, 2.5 * BUDGET_MS);

    expect(result.after).toEqual(last);
    expect(ms).toBeLessThan(2.5 * BUDGET_MS);
  });
});
