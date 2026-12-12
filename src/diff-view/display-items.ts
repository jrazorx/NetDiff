// Ce que l'affichage montre du diff net, sans DOM : la suite des zones inchangées (visibles ou repliées),
// des différences, avec leurs rangées, et des bandeaux de chevauchement. Toutes les rangées font la même
// hauteur : la position de chaque élément se déduit de cette suite, sans lire le DOM, dans l'une ou
// l'autre vue.

import { otherSide, type Difference, type LinePair, type NetDiff, type SideKind } from '../engine';
import type { Place } from './layout';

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

/**
 * Un bandeau de chevauchement, entre deux rangées hors des différences : des lignes absentes de la base
 * comme de l'Après (le plus souvent des lignes du Work Item supprimées par un tiers), repliées sous une
 * barre. Ouvert, il les montre barrées côté base.
 */
export interface BannerItem {
  readonly kind: 'banner';
  /** Le rang du chevauchement dans le diff net, à partir de 0. */
  readonly overlap: number;
  readonly lines: readonly string[];
}

export type DisplayItem = UnchangedItem | DifferenceItem | BannerItem;

/**
 * Les éléments affichés dans une vue, dans l'ordre du document. Les zones inchangées et les bandeaux
 * sont les mêmes dans les deux vues.
 */
export function displayItems(netDiff: NetDiff, viewKind: ViewKind = 'side-by-side'): DisplayItem[] {
  const { reconstructedBase, differences, pairs } = netDiff;
  const rowsOf = viewKind === 'unified' ? stackedRows : pairedRows;
  const marks = overlapMarks(netDiff);
  const items: DisplayItem[] = [];
  let base = 0;
  let after = 0;
  for (let index = 0; ; index++) {
    const difference = differences[index];
    const end = difference ? difference.base.start : reconstructedBase.length;
    pushUnchanged(items, { base, after, length: end - base }, index > 0, difference !== undefined, marks);
    if (!difference) return items;
    items.push({ kind: 'difference', index, difference, rows: rowsOf(difference, pairs[index]!) });
    base = difference.base.end;
    after = difference.after.end;
  }
}

/** Ce que les chevauchements imposent aux zones inchangées : leurs bandeaux, et leurs lignes de contexte, qui restent visibles. */
interface OverlapMarks {
  /** Les bandeaux, par place : `base:after`, les lignes de la base et de l'Après avant lesquelles ils se placent. */
  readonly bannersBefore: ReadonlyMap<string, { readonly overlap: number; readonly lines: readonly string[] }>;
  /** Les lignes de contexte marquées, dans la base : début et fin (exclue), dans l'ordre du document. */
  readonly contextLines: readonly (readonly [number, number])[];
}

function overlapMarks({ overlaps }: NetDiff): OverlapMarks {
  const bannersBefore = new Map<string, { overlap: number; lines: readonly string[] }>();
  const contextLines: [number, number][] = [];
  overlaps.forEach(({ place, difference }, overlap) => {
    if (place.kind === 'banner') bannersBefore.set(`${place.base}:${place.after}`, { overlap, lines: place.lines });
    else if (difference === null) contextLines.push([place.lines.start, place.lines.end]);
  });
  return { bannersBefore, contextLines };
}

/**
 * Une zone inchangée : son contexte reste visible (autour des différences, des bandeaux et des lignes
 * marquées d'un chevauchement), et le reste est replié s'il cache assez de lignes. Ses bandeaux
 * s'insèrent à leur place, y compris aux deux bouts.
 */
function pushUnchanged(
  items: DisplayItem[],
  { base, after, length }: { base: number; after: number; length: number },
  followsDifference: boolean,
  precedesDifference: boolean,
  { bannersBefore, contextLines }: OverlapMarks,
): void {
  const visible = new Uint8Array(length);
  const show = (start: number, end: number) => visible.fill(1, Math.max(0, start), Math.max(0, Math.min(length, end)));
  if (followsDifference) show(0, CONTEXT_LINES);
  if (precedesDifference) show(length - CONTEXT_LINES, length);
  // Les bandeaux de la zone, par décalage, de son début (0) à sa fin (`length`) comprise.
  const banners = new Map<number, BannerItem>();
  for (let offset = 0; bannersBefore.size > 0 && offset <= length; offset++) {
    const banner = bannersBefore.get(`${base + offset}:${after + offset}`);
    if (!banner) continue;
    banners.set(offset, { kind: 'banner', ...banner });
    show(offset - CONTEXT_LINES, offset + CONTEXT_LINES);
  }
  for (let k = firstIndex(contextLines, ([, end]) => end > base); k < contextLines.length; k++) {
    const [start, end] = contextLines[k]!;
    if (start >= base + length) break;
    show(start - base - CONTEXT_LINES, end - base + CONTEXT_LINES);
  }

  const push = (offset: number, count: number, folded: boolean) => {
    if (count > 0) items.push({ kind: 'unchanged', base: base + offset, after: after + offset, length: count, folded });
  };
  let offset = 0;
  for (const stop of new Set([...banners.keys(), length])) {
    // De la ligne `offset` au bandeau suivant : des suites de lignes visibles ou repliées.
    while (offset < stop) {
      let end = offset;
      while (end < stop && visible[end] === visible[offset]) end++;
      // Une suite trop courte pour être repliée reste visible, avec les lignes visibles qui la bordent.
      const folded = !visible[offset] && end - offset >= MIN_FOLDED_LINES;
      const last = items.at(-1);
      if (!folded && last?.kind === 'unchanged' && !last.folded && last.base + last.length === base + offset) {
        items[items.length - 1] = { ...last, length: last.length + end - offset };
      } else {
        push(offset, end - offset, folded);
      }
      offset = end;
    }
    const banner = banners.get(stop);
    if (banner) items.push(banner);
  }
}

/**
 * La place de chaque chevauchement dans les éléments affichés : la rangée de sa première ligne, ou la
 * barre de son bandeau.
 */
export function overlapPlaces(netDiff: NetDiff, items: readonly DisplayItem[]): Place[] {
  const bannerItem = new Map<number, number>();
  const differenceItem = new Map<number, number>();
  /** Les zones inchangées, dans l'ordre du document, par rang d'élément. */
  const unchanged: number[] = [];
  items.forEach((item, index) => {
    if (item.kind === 'banner') bannerItem.set(item.overlap, index);
    else if (item.kind === 'difference') differenceItem.set(item.index, index);
    else unchanged.push(index);
  });
  return netDiff.overlaps.map(({ place, difference }, overlap) => {
    if (place.kind === 'banner') return { item: bannerItem.get(overlap)!, offset: 0 };
    const line = place.lines.start;
    if (difference !== null) {
      const item = differenceItem.get(difference)!;
      const rows = (items[item] as DifferenceItem).rows;
      const offset = rows.findIndex((row) => (place.side === 'base' ? row.base : row.after) === line);
      return { item, offset: Math.max(0, offset) };
    }
    const item = unchanged[firstIndex(unchanged, (index) => line < (items[index] as UnchangedItem).base + (items[index] as UnchangedItem).length)]!;
    const zone = items[item] as UnchangedItem;
    return { item, offset: zone.folded ? 0 : line - zone.base };
  });
}

/**
 * La place de la ligne `line` du côté `side` dans les éléments affichés : dans sa zone inchangée, ou à sa rangée
 * dans sa différence. Null pour une ligne que ce côté n'a pas.
 */
export function linePlace(items: readonly DisplayItem[], side: SideKind, line: number): Place | null {
  for (const [index, item] of items.entries()) {
    if (item.kind === 'unchanged') {
      if (item[side] <= line && line < item[side] + item.length) return { item: index, offset: line - item[side] };
    } else if (item.kind === 'difference') {
      const { start, end } = item.difference[side];
      if (start <= line && line < end) return { item: index, offset: Math.max(0, item.rows.findIndex((row) => row[side] === line)) };
    }
  }
  return null;
}

/**
 * Un endroit du diff, de chaque côté : la ligne de ce côté qui y est, ou, quand ce côté n'y a pas de ligne, la
 * ligne juste au-dessus de l'endroit où manquent les siennes ; null en tête de source.
 */
export interface SideLines {
  readonly base: number | null;
  readonly after: number | null;
}

/**
 * L'endroit de la ligne `line` du côté `side`, de chaque côté : la ligne elle-même ; de l'autre côté, sa ligne
 * correspondante, pour une ligne inchangée ; pour une ligne d'une différence, la ligne de sa rangée, ou la plus
 * proche au-dessus d'elle dans la différence, ou la ligne juste au-dessus de la différence. Null pour une ligne
 * que ce côté n'a pas.
 */
export function sideLines(items: readonly DisplayItem[], side: SideKind, line: number): SideLines | null {
  const other = otherSide(side);
  const lines = (counterpart: number | null): SideLines =>
    side === 'base' ? { base: line, after: counterpart } : { base: counterpart, after: line };
  for (const item of items) {
    if (item.kind === 'unchanged') {
      if (item[side] <= line && line < item[side] + item.length) return lines(item[other] + line - item[side]);
    } else if (item.kind === 'difference') {
      const { start, end } = item.difference[side];
      if (line < start || end <= line) continue;
      let counterpart = item.difference[other].start - 1;
      for (const row of item.rows) {
        counterpart = row[other] ?? counterpart;
        if (row[side] === line) break;
      }
      return lines(counterpart >= 0 ? counterpart : null);
    }
  }
  return null;
}

/** Le rang du premier élément de `sorted` qui vérifie `test`, faux pour tous ceux qui le précèdent ; `sorted.length` s'il n'y en a pas. */
function firstIndex<T>(sorted: readonly T[], test: (value: T) => boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (test(sorted[middle]!)) high = middle;
    else low = middle + 1;
  }
  return low;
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
