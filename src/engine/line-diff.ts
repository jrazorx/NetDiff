// Le diff ligne à ligne : histogram sur les clés de ligne, avec un Myers de repli, puis la compaction
// des différences. Tout passe par des tableaux typés : une ligne n'y est qu'un entier.

import { compact, type Rediff } from './compaction';
import { prepareSides } from './diff-side';
import { histogramDiff } from './histogram';
import type { Difference, DifferenceKind } from './index';
import { myersDiff } from './myers';

/** Compare deux suites de lignes sur leurs clés et renvoie leurs différences, dans l'ordre. */
export function diffLines(baseLines: readonly string[], afterLines: readonly string[]): Difference[] {
  const { base, after, idCount } = prepareSides(baseLines, afterLines);
  histogramDiff(base, after, idCount);
  compact(base, after, rediffWithMyers);
  compact(after, base, rediffWithMyers);
  return differencesOf(base.changed, after.changed);
}

/** Re-diffe par Myers un groupe déplacé par la compaction contre son vis-à-vis (git e417277). */
const rediffWithMyers: Rediff = (side, sideStart, sideEnd, other, otherStart, otherEnd) => {
  side.changed.fill(0, sideStart, sideEnd);
  other.changed.fill(0, otherStart, otherEnd);
  myersDiff(side, other, sideStart, sideEnd, otherStart, otherEnd);
};

/** Les différences d'un diff, d'après les lignes changées de chaque côté. */
function differencesOf(removed: Uint8Array, added: Uint8Array): Difference[] {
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
