import type { Difference, DifferenceKind } from './index';

// Diff ligne à ligne provisoire : l'algorithme de Myers (« An O(ND) Difference Algorithm and Its
// Variations », 1986), à coût borné, sans récursion. Le diff histogram, avec repli Myers et compaction,
// le remplacera.

/** Au-delà de ce nombre de lignes ajoutées ou supprimées, le milieu du texte devient une seule différence. */
const MAX_COST = 2000;

/** Compare deux suites de lignes et renvoie leurs différences, dans l'ordre. */
export function diffLines(base: readonly string[], after: readonly string[]): Difference[] {
  // Le début et la fin communs ne coûtent rien : seul le milieu passe par Myers.
  let start = 0;
  while (start < base.length && start < after.length && base[start] === after[start]) start++;
  let baseEnd = base.length;
  let afterEnd = after.length;
  while (baseEnd > start && afterEnd > start && base[baseEnd - 1] === after[afterEnd - 1]) {
    baseEnd--;
    afterEnd--;
  }

  const [a, b] = intern(base.slice(start, baseEnd), after.slice(start, afterEnd));
  const common = commonLines(a, b) ?? [];

  const differences: Difference[] = [];
  let i = start;
  let j = start;
  const close = (baseStop: number, afterStop: number) => {
    if (baseStop > i || afterStop > j) {
      differences.push({
        kind: kindOf(baseStop - i, afterStop - j),
        base: { start: i, end: baseStop },
        after: { start: j, end: afterStop },
      });
    }
  };
  for (const [x, y] of common) {
    close(start + x, start + y);
    i = start + x + 1;
    j = start + y + 1;
  }
  close(baseEnd, afterEnd);
  return differences;
}

function kindOf(baseLength: number, afterLength: number): DifferenceKind {
  if (baseLength === 0) return 'addition';
  if (afterLength === 0) return 'deletion';
  return 'modification';
}

/** Remplace chaque ligne par un entier, identique pour des lignes identiques. */
function intern(base: readonly string[], after: readonly string[]): [Int32Array, Int32Array] {
  const ids = new Map<string, number>();
  const toIds = (lines: readonly string[]) =>
    Int32Array.from(lines, (line) => {
      let id = ids.get(line);
      if (id === undefined) {
        id = ids.size;
        ids.set(line, id);
      }
      return id;
    });
  return [toIds(base), toIds(after)];
}

/**
 * Les couples (x, y) de lignes égales, a[x] = b[y], d'une plus longue sous-suite commune, dans l'ordre.
 * Renvoie null si le nombre de lignes ajoutées ou supprimées dépasse MAX_COST.
 */
function commonLines(a: Int32Array, b: Int32Array): Array<[number, number]> | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, MAX_COST);
  const offset = max + 1;
  // v[offset + k] : l'abscisse la plus avancée atteinte sur la diagonale k = x - y.
  const v = new Int32Array(2 * max + 3);
  // trace[d] : les abscisses des diagonales -d à d après d modifications.
  const trace: Int32Array[] = [];

  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      let x = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, n, m);
    }
    trace.push(v.slice(offset - d, offset + d + 1));
  }
  return null;
}

function backtrack(trace: readonly Int32Array[], n: number, m: number): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  let x = n;
  let y = m;
  for (let d = trace.length; d > 0; d--) {
    const previous = trace[d - 1];
    const at = (k: number) => previous[k + d - 1];
    const k = x - y;
    const previousK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const previousX = at(previousK);
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      x--;
      y--;
      pairs.push([x, y]);
    }
    x = previousX;
    y = previousY;
  }
  while (x > 0 && y > 0) {
    x--;
    y--;
    pairs.push([x, y]);
  }
  return pairs.reverse();
}
