import type { DiffSide } from './diff-side';

// Myers (« An O(ND) Difference Algorithm and Its Variations », 1986), à coût borné, sans récursion.

/** Au-delà de ce nombre de lignes ajoutées ou supprimées, le milieu de la région devient une seule différence. */
const MAX_COST = 2000;

/** Marque les lignes changées des régions [baseStart, baseEnd) de `base` et [afterStart, afterEnd) de `after`. */
export function myersDiff(
  baseSide: DiffSide,
  afterSide: DiffSide,
  baseStart: number,
  baseEnd: number,
  afterStart: number,
  afterEnd: number,
): void {
  const base = baseSide.ids;
  const after = afterSide.ids;
  // Le début et la fin communs ne coûtent rien : seul le milieu passe par Myers.
  while (baseStart < baseEnd && afterStart < afterEnd && base[baseStart] === after[afterStart]) {
    baseStart++;
    afterStart++;
  }
  while (baseEnd > baseStart && afterEnd > afterStart && base[baseEnd - 1] === after[afterEnd - 1]) {
    baseEnd--;
    afterEnd--;
  }
  baseSide.changed.fill(1, baseStart, baseEnd);
  afterSide.changed.fill(1, afterStart, afterEnd);
  const pairs = commonLines(base.subarray(baseStart, baseEnd), after.subarray(afterStart, afterEnd)) ?? [];
  for (const [x, y] of pairs) {
    baseSide.changed[baseStart + x] = 0;
    afterSide.changed[afterStart + y] = 0;
  }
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
