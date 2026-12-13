// La recherche dans un tableau trié : les lignes du diff net, et ce qui s'y place, sont dans l'ordre du texte.

/**
 * Le rang du premier élément de `sorted` qui vérifie `test`, faux pour tous ceux qui le précèdent et vrai pour tous
 * ceux qui le suivent ; `sorted.length` s'il n'y en a pas. Par dichotomie.
 */
export function firstIndex<T>(sorted: readonly T[], test: (value: T) => boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (test(sorted[middle]!)) high = middle;
    else low = middle + 1;
  }
  return low;
}
