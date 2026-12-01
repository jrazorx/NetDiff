// Le diff ligne à ligne : histogram sur les clés de ligne, avec un Myers de repli, puis la compaction
// des différences. Tout passe par des tableaux typés : une ligne n'y est qu'un entier.

import { compact, type Rediff } from './compaction';
import { prepareSides, sideOf, type DiffSide, type PreparedText } from './diff-side';
import { histogramDiff } from './histogram';
import type { Difference, DifferenceKind } from './index';
import { myersDiff } from './myers';

/** Les lignes changées d'un diff : 1 pour une ligne supprimée de la base, ou ajoutée dans l'Après. */
export interface LineChanges {
  readonly removed: Uint8Array;
  readonly added: Uint8Array;
}

/** Compare deux suites de lignes sur leurs clés et renvoie leurs différences, dans l'ordre. */
export function diffLines(baseLines: readonly string[], afterLines: readonly string[]): Difference[] {
  const { base, after, idCount } = prepareSides(baseLines, afterLines);
  const { removed, added } = diffSides(base, after, idCount);
  return differencesOf(removed, added);
}

/** Compare deux textes préparés par la même table de clés, qui compte `idCount` clés. */
export function diffPrepared(base: PreparedText, after: PreparedText, idCount: number): LineChanges {
  return diffSides(sideOf(base), sideOf(after), idCount);
}

function diffSides(base: DiffSide, after: DiffSide, idCount: number): LineChanges {
  if (!sameIds(base.ids, after.ids)) {
    histogramDiff(base, after, idCount);
    compact(base, after, rediffWithMyers);
    compact(after, base, rediffWithMyers);
  }
  return { removed: base.changed, added: after.changed };
}

/** Vrai si les deux suites de lignes ont les mêmes clés. */
export function sameIds(a: Int32Array, b: Int32Array): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Re-diffe par Myers un groupe déplacé par la compaction contre son vis-à-vis (git e417277). */
const rediffWithMyers: Rediff = (side, sideStart, sideEnd, other, otherStart, otherEnd) => {
  side.changed.fill(0, sideStart, sideEnd);
  other.changed.fill(0, otherStart, otherEnd);
  myersDiff(side, other, sideStart, sideEnd, otherStart, otherEnd);
};

/** Les différences d'un diff, d'après les lignes changées de chaque côté. */
export function differencesOf(removed: Uint8Array, added: Uint8Array): Difference[] {
  const differences: Difference[] = [];
  let i = 0;
  let j = 0;
  while (i < removed.length || j < added.length) {
    if (i < removed.length && j < added.length && !removed[i] && !added[j]) {
      i++;
      j++;
      continue;
    }
    const baseStart = i;
    const afterStart = j;
    while (i < removed.length && removed[i]) i++;
    while (j < added.length && added[j]) j++;
    differences.push({
      kind: kindOf(i - baseStart, j - afterStart),
      base: { start: baseStart, end: i },
      after: { start: afterStart, end: j },
    });
  }
  return differences;
}

function kindOf(baseLength: number, afterLength: number): DifferenceKind {
  if (baseLength === 0) return 'addition';
  if (afterLength === 0) return 'deletion';
  return 'modification';
}
