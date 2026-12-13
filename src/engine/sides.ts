// Les deux côtés du diff net, la base reconstituée et l'Après, et ce que le diff net tient pour chacun.

import type { SideKind } from './index';

/** Ce que le diff net tient pour le côté `side`, rangé sous `reconstructedBase` et `after` : ses lignes, ses jetons, son outline. */
export function ofSide<T>(sides: { readonly reconstructedBase: T; readonly after: T }, side: SideKind): T {
  return side === 'base' ? sides.reconstructedBase : sides.after;
}

/** L'autre côté du diff net. */
export function otherSide(side: SideKind): SideKind {
  return side === 'base' ? 'after' : 'base';
}
