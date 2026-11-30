// Myers en espace linéaire (« An O(ND) Difference Algorithm and Its Variations », 1986, §4b), à coût
// borné, avec une pile explicite au lieu de la récursion.
//
// On cherche un point du chemin d'édition en avançant à la fois depuis le début et depuis la fin de
// la région, puis on recommence de part et d'autre de ce point. Les chemins qui sortent de la grille
// sont écartés comme le fait diff-match-patch de Neil Fraser (© Google, Apache-2.0). Si les deux
// recherches ne se rejoignent pas après `maxCost` modifications, on coupe au point le plus avancé,
// comme le fait xdiff (« Enough is enough ») : le diff reste valide, il n'est plus forcément minimal,
// et le temps reste borné même sur 50 000 lignes très répétitives entièrement réécrites.

import type { DiffSide } from './diff-side';

/** La borne de coût vaut au moins cela, et au moins la racine carrée du nombre de lignes, comme dans xdiff. */
const MIN_COST = 256;

/** Marque les lignes changées des régions [baseStart, baseEnd) de `base` et [afterStart, afterEnd) de `after`. */
export function myersDiff(
  base: DiffSide,
  after: DiffSide,
  baseStart: number,
  baseEnd: number,
  afterStart: number,
  afterEnd: number,
): void {
  const maxCost = Math.max(MIN_COST, Math.ceil(Math.sqrt(baseEnd - baseStart + afterEnd - afterStart)));
  const search = new MiddleSearch(base.ids, after.ids, maxCost);
  const a = base.ids;
  const b = after.ids;
  const stack: number[] = [baseStart, baseEnd, afterStart, afterEnd];

  while (stack.length > 0) {
    let y1 = stack.pop()!;
    let y0 = stack.pop()!;
    let x1 = stack.pop()!;
    let x0 = stack.pop()!;
    while (x0 < x1 && y0 < y1 && a[x0] === b[y0]) {
      x0++;
      y0++;
    }
    while (x1 > x0 && y1 > y0 && a[x1 - 1] === b[y1 - 1]) {
      x1--;
      y1--;
    }
    if (x0 === x1) {
      after.changed.fill(1, y0, y1);
      continue;
    }
    if (y0 === y1) {
      base.changed.fill(1, x0, x1);
      continue;
    }
    const [x, y] = search.split(x0, x1, y0, y1);
    if ((x === x0 && y === y0) || (x === x1 && y === y1)) {
      // Garde-fou : un point de coupe qui ne réduit pas la région bouclerait sans fin.
      base.changed.fill(1, x0, x1);
      after.changed.fill(1, y0, y1);
      continue;
    }
    stack.push(x, x1, y, y1);
    stack.push(x0, x, y0, y);
  }
}

/** Vaut pour une diagonale pas encore atteinte. */
const UNSET = -1;

/** La recherche d'un point de coupe, avec ses deux tableaux de diagonales réutilisés d'une région à l'autre. */
class MiddleSearch {
  readonly #a: Int32Array;
  readonly #b: Int32Array;
  readonly #maxCost: number;
  readonly #offset: number;
  /** Pour la diagonale k = x - y : l'abscisse la plus avancée depuis le début de la région. */
  readonly #forward: Int32Array;
  /** Pour la diagonale k = x' - y', comptée depuis la fin de la région : la distance la plus avancée depuis la fin. */
  readonly #backward: Int32Array;

  constructor(a: Int32Array, b: Int32Array, maxCost: number) {
    this.#a = a;
    this.#b = b;
    this.#maxCost = maxCost;
    this.#offset = maxCost + 2;
    this.#forward = new Int32Array(2 * maxCost + 5);
    this.#backward = new Int32Array(2 * maxCost + 5);
  }

  /**
   * Un point (x, y) d'un chemin d'édition de [x0, x1) × [y0, y1), strictement entre ses coins.
   * La région ne doit commencer ni finir par deux lignes égales, et aucun de ses côtés n'est vide.
   */
  split(x0: number, x1: number, y0: number, y1: number): [number, number] {
    const a = this.#a;
    const b = this.#b;
    const n = x1 - x0;
    const m = y1 - y0;
    const delta = n - m;
    const odd = (delta & 1) !== 0;
    const limit = Math.min(this.#maxCost, Math.ceil((n + m) / 2));
    const off = this.#offset;
    const vf = this.#forward;
    const vb = this.#backward;
    vf.fill(UNSET, off - limit - 2, off + limit + 3);
    vb.fill(UNSET, off - limit - 2, off + limit + 3);
    vf[off + 1] = 0;
    vb[off + 1] = 0;
    const inGrid = (x: number, k: number) => x <= n && x - k <= m;
    // Les diagonales sorties de la grille ne sont plus prolongées.
    let forwardStart = 0;
    let forwardEnd = 0;
    let backwardStart = 0;
    let backwardEnd = 0;

    for (let d = 0; d <= limit; d++) {
      for (let k = -d + forwardStart; k <= d - forwardEnd; k += 2) {
        let x = k === -d || (k !== d && vf[off + k - 1] < vf[off + k + 1]) ? vf[off + k + 1] : vf[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x0 + x] === b[y0 + y]) {
          x++;
          y++;
        }
        vf[off + k] = x;
        if (x > n) forwardEnd += 2;
        else if (y > m) forwardStart += 2;
        else if (odd) {
          const kb = delta - k;
          const xb = kb >= -limit - 1 && kb <= limit + 1 ? vb[off + kb] : UNSET;
          if (xb !== UNSET && inGrid(xb, kb) && x >= n - xb) return [x0 + x, y0 + y];
        }
      }

      for (let kb = -d + backwardStart; kb <= d - backwardEnd; kb += 2) {
        let xb = kb === -d || (kb !== d && vb[off + kb - 1] < vb[off + kb + 1]) ? vb[off + kb + 1] : vb[off + kb - 1] + 1;
        let yb = xb - kb;
        while (xb < n && yb < m && a[x1 - xb - 1] === b[y1 - yb - 1]) {
          xb++;
          yb++;
        }
        vb[off + kb] = xb;
        if (xb > n) backwardEnd += 2;
        else if (yb > m) backwardStart += 2;
        else if (!odd) {
          const k = delta - kb;
          const x = k >= -limit - 1 && k <= limit + 1 ? vf[off + k] : UNSET;
          if (x !== UNSET && inGrid(x, k) && x >= n - xb) return [x0 + x, y0 + x - k];
        }
      }
    }

    // Trop coûteux : on coupe au point le plus avancé, depuis le début ou depuis la fin.
    let best = -1;
    let bestX = 0;
    let bestY = 0;
    for (let k = -limit - 1; k <= limit + 1; k++) {
      const x = vf[off + k];
      if (x !== UNSET && x - k >= 0 && inGrid(x, k) && x + x - k > best) {
        best = x + x - k;
        bestX = x;
        bestY = x - k;
      }
      const xb = vb[off + k];
      if (xb !== UNSET && xb - k >= 0 && inGrid(xb, k) && xb + xb - k > best) {
        best = xb + xb - k;
        bestX = n - xb;
        bestY = m - (xb - k);
      }
    }
    return [x0 + bestX, y0 + bestY];
  }
}
