// Ce que l'affichage montre du diff net, sans DOM : la suite des zones inchangées (visibles ou repliées)
// et des différences, avec leurs rangées. Toutes les rangées font la même hauteur : la position de
// chaque élément se déduit de cette suite, sans lire le DOM, dans l'une ou l'autre vue.

import type { Difference, NetDiff } from '../engine';

/** Les lignes inchangées gardées visibles de part et d'autre d'une différence. */
export const CONTEXT_LINES = 5;

/**
 * Une zone inchangée n'est repliée que si elle cache au moins ce nombre de lignes : la barre de repli
 * occupe elle-même une rangée. C'est le réglage par défaut de VS Code (`hideUnchangedRegions.minimumLineCount`).
 */
export const MIN_FOLDED_LINES = 3;

/**
 * Les deux vues du diff net. Côte à côte : la base reconstituée à gauche, l'Après à droite, sur des
 * rangées alignées. Unifiée : une seule colonne, chaque différence montrant ses lignes de la base, puis
 * ses lignes de l'Après.
 */
export type ViewKind = 'side-by-side' | 'unified';

/**
 * Une rangée, indices à partir de 0. Côte à côte : une ligne de chaque côté, ou une ligne de remplissage
 * (`null`). En vue unifiée, une ligne inchangée a ses deux numéros ; une ligne d'une différence n'en a qu'un.
 */
export interface Row {
  readonly base: number | null;
  readonly after: number | null;
}

/** Des lignes inchangées consécutives : `length` lignes à partir de `base` dans la base reconstituée, et de `after` dans l'Après. */
export interface UnchangedItem {
  readonly kind: 'unchanged';
  readonly base: number;
  readonly after: number;
  readonly length: number;
  readonly folded: boolean;
}

export interface DifferenceItem {
  readonly kind: 'difference';
  /** Le rang de la différence dans le diff net, à partir de 0. */
  readonly index: number;
  readonly difference: Difference;
  /** Ses rangées dans la vue affichée : leur nombre est la hauteur de la différence. */
  readonly rows: readonly Row[];
}

export type DisplayItem = UnchangedItem | DifferenceItem;

/** Les éléments affichés dans une vue, dans l'ordre du document. Les zones inchangées sont les mêmes dans les deux vues. */
export function displayItems({ reconstructedBase, differences }: NetDiff, viewKind: ViewKind = 'side-by-side'): DisplayItem[] {
  const rowsOf = viewKind === 'unified' ? stackedRows : alignedRows;
  const items: DisplayItem[] = [];
  let base = 0;
  let after = 0;
  for (let index = 0; ; index++) {
    const difference = differences[index];
    const end = difference ? difference.base.start : reconstructedBase.length;
    pushUnchanged(items, base, after, end - base, index > 0, difference !== undefined);
    if (!difference) return items;
    items.push({ kind: 'difference', index, difference, rows: rowsOf(difference) });
    base = difference.base.end;
    after = difference.after.end;
  }
}

/** Une zone inchangée : son contexte reste visible, et le reste est replié s'il cache assez de lignes. */
function pushUnchanged(
  items: DisplayItem[],
  base: number,
  after: number,
  length: number,
  followsDifference: boolean,
  precedesDifference: boolean,
): void {
  const head = followsDifference ? Math.min(CONTEXT_LINES, length) : 0;
  const tail = precedesDifference ? Math.min(CONTEXT_LINES, length - head) : 0;
  const folded = length - head - tail;
  const push = (offset: number, count: number, isFolded: boolean) => {
    if (count > 0) items.push({ kind: 'unchanged', base: base + offset, after: after + offset, length: count, folded: isFolded });
  };
  if (folded < MIN_FOLDED_LINES) {
    push(0, length, false);
    return;
  }
  push(0, head, false);
  push(head, folded, true);
  push(head + folded, tail, false);
}

/** Les rangées d'une différence, alignées par position : le côté le plus court est complété par des lignes de remplissage. */
function alignedRows({ base, after }: Difference): Row[] {
  const height = Math.max(base.end - base.start, after.end - after.start);
  return Array.from({ length: height }, (_, k) => ({
    base: base.start + k < base.end ? base.start + k : null,
    after: after.start + k < after.end ? after.start + k : null,
  }));
}

/** Les rangées d'une différence en vue unifiée : ses lignes de la base, puis ses lignes de l'Après, comme dans un diff unifié. */
function stackedRows({ base, after }: Difference): Row[] {
  const rows: Row[] = [];
  for (let line = base.start; line < base.end; line++) rows.push({ base: line, after: null });
  for (let line = after.start; line < after.end; line++) rows.push({ base: null, after: line });
  return rows;
}
