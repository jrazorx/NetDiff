// L'appariement des lignes dans une différence (ADR-0005). Une différence n'est jamais coupée : on
// cherche seulement, à l'intérieur, les lignes qui se correspondent d'un côté à l'autre, pour ne
// surligner que ce qui change vraiment dans chaque paire (changed-words.ts).
//
// - Bloc équilibré (1 → 1, N → N) : appariement par position, comme les forges, WinMerge ou le mode
//   « Adaptively » d'Araxis.
// - Bloc déséquilibré : appariement par ressemblance (resemblance.ts), au seuil de 0,4, celui de delta.
//   L'ordre des lignes est conservé et la ressemblance totale maximisée ; entre deux paires, les
//   suppressions passent avant les ajouts.
// - Pas d'appariement si aucune paire n'est trouvée, si les paires s'émiettent ou si le bloc est trop
//   gros : la différence est montrée entière, sans surlignage. Les seuils sont à éprouver en recette.
//
// L'appariement et les mots changés lisent les lignes `D` comme du code des deux côtés, comme la clé de
// comparaison, même quand la clause `WITH DEBUGGING MODE` n'est que d'un côté (spec #20, « Lignes `D` lues
// comme du code pour comparer (pb2) »).

import { lexSource, TOKEN_KINDS, type SourceTokens } from '../cobol-lexer';
import { changedWords } from './changed-words';
import type { ComparisonOptions, Difference, LinePair } from './index';
import { lineWords, resemblance } from './resemblance';

/** Deux lignes d'un bloc déséquilibré se correspondent si leur ressemblance atteint ce seuil. */
const MIN_RESEMBLANCE = 0.4;

/** Au-delà de ce nombre de couples de lignes (lignes de la base × lignes de l'Après), un bloc déséquilibré n'est pas apparié. */
const MAX_COUPLES = 400;

/** Au-delà de ce nombre de suites de nature différente (paires, suppressions, ajouts), les paires s'émiettent. */
const MAX_RUNS = 3;

/** Un côté du diff net : ses lignes, et leurs jetons de l'analyseur lexical. */
export interface SideText {
  readonly lines: readonly string[];
  readonly tokens: SourceTokens;
}

/** Les paires de lignes de chaque différence, par rang. */
export function linePairs(
  differences: readonly Difference[],
  base: SideText,
  after: SideText,
  options: ComparisonOptions,
): LinePair[][] {
  // Les deux côtés tels qu'on les compare, lus à la première modification : sans elle, rien n'est apparié.
  let compared: { base: SideText; after: SideText } | null = null;
  return differences.map((difference) => {
    if (difference.kind !== 'modification') return [];
    compared ??= { base: comparedSide(base), after: comparedSide(after) };
    const { base: comparedBase, after: comparedAfter } = compared;
    return couplesOf(difference, comparedBase, comparedAfter).map(([baseLine, afterLine]) => ({
      base: baseLine,
      after: afterLine,
      ...changedWords(comparedBase, baseLine, comparedAfter, afterLine, options),
    }));
  });
}

/**
 * Un côté tel que le comparent l'appariement et les mots changés : ses lignes `D` sont du code. Seul un côté
 * dont des lignes `D` sont des commentaires, faute de la clause `WITH DEBUGGING MODE`, est relu, et pour ces
 * deux calculs seulement : ses jetons de coloration restent ceux de son propre texte. Le reste de sa lecture
 * ne change pas (blocs `EXEC`, littéraux continués, pseudo-texte).
 */
function comparedSide(side: SideText): SideText {
  if (!hasDebuggingLinesAsComments(side)) return side;
  return { lines: side.lines, tokens: lexSource(side.lines, { debuggingMode: true }) };
}

const SEQUENCE = TOKEN_KINDS.indexOf('sequence');
const COMMENT = TOKEN_KINDS.indexOf('comment');

/** Vrai si l'une des lignes est une ligne `D` lue comme un commentaire : sa colonne 7, `D` ou `d`, ouvre un commentaire. */
function hasDebuggingLinesAsComments({ lines, tokens: { lineStarts, ends, kinds } }: SideText): boolean {
  for (let line = 0; line < lines.length; line++) {
    const last = lineStarts[line + 1]!;
    let token = lineStarts[line]!;
    let column7 = 0;
    if (token < last && kinds[token] === SEQUENCE) column7 = ends[token++]!;
    if (token < last && kinds[token] === COMMENT) {
      const indicator = lines[line]!.charCodeAt(column7);
      if (indicator === 0x44 || indicator === 0x64) return true;
    }
  }
  return false;
}

/** Les couples de lignes appariées d'une modification, en numéros de ligne de chaque côté ; aucun si elle est montrée entière. */
function couplesOf({ base: baseRange, after: afterRange }: Difference, base: SideText, after: SideText): [number, number][] {
  const n = baseRange.end - baseRange.start;
  const m = afterRange.end - afterRange.start;
  if (n === m) return Array.from({ length: n }, (_, k) => [baseRange.start + k, afterRange.start + k]);
  if (n * m > MAX_COUPLES) return [];
  const baseWords = Array.from({ length: n }, (_, i) => lineWords(base, baseRange.start + i));
  const afterWords = Array.from({ length: m }, (_, j) => lineWords(after, afterRange.start + j));
  const similar = (i: number, j: number) => {
    const value = resemblance(baseWords[i]!, afterWords[j]!);
    return value >= MIN_RESEMBLANCE ? value : -1;
  };
  const couples = mostSimilar(n, m, similar);
  if (couples.length === 0 || runs(couples, n, m) > MAX_RUNS) return [];
  return couples.map(([i, j]) => [baseRange.start + i, afterRange.start + j]);
}

/**
 * Les couples (i, j) qui maximisent la ressemblance totale sans croiser les lignes, par programmation
 * dynamique : `similar(i, j)` vaut la ressemblance des deux lignes, ou -1 sous le seuil.
 */
function mostSimilar(n: number, m: number, similar: (i: number, j: number) => number): [number, number][] {
  const width = m + 1;
  const values = new Float64Array(n * m);
  // best[i * width + j] : la plus grande ressemblance totale des lignes i.. de la base et j.. de l'Après.
  const best = new Float64Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const value = (values[i * m + j] = similar(i, j));
      let total = Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
      if (value >= 0) total = Math.max(total, best[(i + 1) * width + j + 1]! + value);
      best[i * width + j] = total;
    }
  }
  const couples: [number, number][] = [];
  const same = (x: number, y: number) => Math.abs(x - y) < 1e-9;
  for (let i = 0, j = 0; i < n && j < m; ) {
    const value = values[i * m + j]!;
    const total = best[i * width + j]!;
    if (value >= 0 && same(total, best[(i + 1) * width + j + 1]! + value)) couples.push([i++, j++]);
    // Une ligne de la base laissée seule passe avant une ligne de l'Après laissée seule.
    else if (same(total, best[(i + 1) * width + j]!)) i++;
    else j++;
  }
  return couples;
}

/** Le nombre de suites de rangées de même nature : paires, lignes supprimées, lignes ajoutées. */
function runs(couples: readonly [number, number][], n: number, m: number): number {
  let count = 0;
  let last = '';
  const see = (nature: string) => {
    if (nature !== last) count++;
    last = nature;
  };
  let i = 0;
  let j = 0;
  for (const [pairI, pairJ] of [...couples, [n, m] as const]) {
    if (pairI > i) see('removed');
    if (pairJ > j) see('added');
    if (pairI < n) see('pair');
    i = pairI + 1;
    j = pairJ + 1;
  }
  return count;
}
