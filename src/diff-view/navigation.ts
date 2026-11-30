// La navigation d'une cible à l'autre (les différences ; plus tard, aussi les chevauchements), sans DOM :
// les cibles sont rangées dans l'ordre du document, connues par leur première rangée.

/** Un pas de navigation : la cible atteinte, et si l'on a fait le tour pour l'atteindre. */
export interface Step {
  readonly index: number;
  readonly wrapped: boolean;
}

/** Les rangées visibles à l'écran : de `top` (comprise) à `bottom` (exclue). */
export interface Screen {
  readonly top: number;
  readonly bottom: number;
}

/**
 * La cible suivante (`direction` 1) ou précédente (-1) parmi `count` cibles, dont `top(index)` donne la
 * première rangée. Depuis la cible courante ; sans cible courante, la suivante est la première qui
 * commence à l'écran ou plus bas, la précédente la dernière qui commence avant le bas de l'écran.
 * Après la dernière, on repart de la première, et inversement. Null s'il n'y a aucune cible.
 */
export function step(count: number, top: (index: number) => number, current: number | null, direction: 1 | -1, screen: Screen): Step | null {
  if (count === 0) return null;
  let index: number;
  if (current !== null) {
    index = current + direction;
  } else if (direction > 0) {
    index = 0;
    while (index < count && top(index) < screen.top) index++;
  } else {
    index = count - 1;
    while (index >= 0 && top(index) >= screen.bottom) index--;
  }
  if (index >= count) return { index: 0, wrapped: true };
  if (index < 0) return { index: count - 1, wrapped: true };
  return { index, wrapped: false };
}
