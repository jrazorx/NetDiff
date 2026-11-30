// Ce que l'affichage montre du diff net, sans DOM : la suite des zones inchangées (visibles ou repliées)
// et des différences, avec leurs rangées. Toutes les rangées font la même hauteur : la position de
// chaque élément se déduit de cette suite, sans lire le DOM, dans l'une ou l'autre vue.

import type { Difference, LinePair, NetDiff } from '../engine';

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
  /** La paire de lignes que la rangée montre, avec ses mots changés : côte à côte, ses deux lignes ; en vue unifiée, l'une d'elles. */
  readonly pair?: LinePair;
  /** Côte à côte, une ligne sans vis-à-vis dans une modification appariée : elle garde la couleur de l'ajout ou de la suppression. */
  readonly unpaired?: boolean;
  /** Côte à côte, la rangée ouvre une suite de nature différente de la précédente (paires, suppressions, ajouts). */
  readonly cut?: boolean;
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
export function displayItems(
  { reconstructedBase, differences, pairs }: NetDiff,
  viewKind: ViewKind = 'side-by-side',
): DisplayItem[] {
  const rowsOf = viewKind === 'unified' ? stackedRows : pairedRows;
  const items: DisplayItem[] = [];
  let base = 0;
  let after = 0;
  for (let index = 0; ; index++) {
    const difference = differences[index];
    const end = difference ? difference.base.start : reconstructedBase.length;
    pushUnchanged(items, base, after, end - base, index > 0, difference !== undefined);
    if (!difference) return items;
    items.push({ kind: 'difference', index, difference, rows: rowsOf(difference, pairs[index]!) });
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

/**
 * Les rangées d'une différence côte à côte (ADR-0005) : une rangée par paire de lignes, et une par ligne sans
 * vis-à-vis, face à une ligne de remplissage ; entre deux paires, les lignes supprimées passent avant les
 * lignes ajoutées. Sans paire (ajout, suppression, modification montrée entière), les lignes sont alignées
 * par position, et le côté le plus court est complété par des lignes de remplissage.
 */
function pairedRows({ base, after }: Difference, pairs: readonly LinePair[]): Row[] {
  if (pairs.length === 0) {
    const height = Math.max(base.end - base.start, after.end - after.start);
    return Array.from({ length: height }, (_, k) => ({
      base: base.start + k < base.end ? base.start + k : null,
      after: after.start + k < after.end ? after.start + k : null,
    }));
  }
  const rows: Row[] = [];
  let nature = '';
  const push = (row: Row, rowNature: string) => {
    rows.push(rows.length > 0 && rowNature !== nature ? { ...row, cut: true } : row);
    nature = rowNature;
  };
  let baseLine = base.start;
  let afterLine = after.start;
  for (const pair of [...pairs, null]) {
    const baseStop = pair?.base ?? base.end;
    const afterStop = pair?.after ?? after.end;
    while (baseLine < baseStop) push({ base: baseLine++, after: null, unpaired: true }, 'removed');
    while (afterLine < afterStop) push({ base: null, after: afterLine++, unpaired: true }, 'added');
    if (pair) push({ base: baseLine++, after: afterLine++, pair }, 'pair');
  }
  return rows;
}

/**
 * Les rangées d'une différence en vue unifiée : ses lignes de la base, puis ses lignes de l'Après, comme dans
 * un diff unifié. Une ligne appariée porte sa paire, pour ses mots changés.
 */
function stackedRows({ base, after }: Difference, pairs: readonly LinePair[]): Row[] {
  const baseRows: Row[] = [];
  const afterRows: Row[] = [];
  for (let line = base.start; line < base.end; line++) baseRows.push({ base: line, after: null });
  for (let line = after.start; line < after.end; line++) afterRows.push({ base: null, after: line });
  for (const pair of pairs) {
    baseRows[pair.base - base.start] = { base: pair.base, after: null, pair };
    afterRows[pair.after - after.start] = { base: null, after: pair.after, pair };
  }
  return [...baseRows, ...afterRows];
}
