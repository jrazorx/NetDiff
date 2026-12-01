// Une mise en évidence dans le document d'une vue : ses occurrences dessinées dans les cellules de leurs
// lignes (seules ces lignes sont redessinées), et celles que compte la ligne d'état, à leur place dans
// l'ordre du document. Une ligne inchangée y compte une fois, par son Après, comme dans la vue unifiée :
// le compte ne dépend pas de la vue.

import type { DisplayItem, UnchangedItem } from './display-items';
import { redraw, type Side } from './document';
import type { Place } from './layout';
import type { Occurrence, Search, SideKind } from './occurrences';

/** Les occurrences d'une mise en évidence comptées par la ligne d'état, dans l'ordre du document de la vue, et la place de chacune. */
export interface PlacedOccurrences {
  readonly occurrences: readonly Occurrence[];
  readonly places: readonly Place[];
}

/** Dessine (`shown`) ou efface les occurrences d'une mise en évidence, en ne redessinant que leurs lignes. */
export function drawSearch(sides: Readonly<Record<SideKind, Side>>, search: Search, shown: boolean): void {
  for (const side of ['base', 'after'] as const) {
    const occurrences = search[side];
    for (let k = 0; k < occurrences.length; ) {
      const line = occurrences[k]!.line;
      let end = k + 1;
      while (end < occurrences.length && occurrences[end]!.line === line) end++;
      redraw(sides[side], line, shown ? occurrences.slice(k, end) : undefined);
      k = end;
    }
  }
}

/**
 * Les occurrences comptées d'une mise en évidence et leur place dans les éléments affichés `items` : celles
 * de l'Après, et celles de la base qui sont dans une différence. Dans une différence, elles se rangent par
 * rangée, la base d'abord.
 */
export function placeSearch(items: readonly DisplayItem[], { base, after }: Search): PlacedOccurrences {
  const occurrences: Occurrence[] = [];
  const places: Place[] = [];
  let b = 0;
  let a = 0;
  items.forEach((item, index) => {
    if (item.kind === 'banner') return;
    if (item.kind === 'unchanged') {
      const end = item.after + item.length;
      for (; a < after.length && after[a]!.line < end; a++) {
        occurrences.push(after[a]!);
        places.push({ item: index, offset: after[a]!.line - item.after });
      }
      while (b < base.length && base[b]!.line < item.base + item.length) b++;
      return;
    }
    const found: Occurrence[] = [];
    for (; b < base.length && base[b]!.line < item.difference.base.end; b++) found.push(base[b]!);
    for (; a < after.length && after[a]!.line < item.difference.after.end; a++) found.push(after[a]!);
    if (found.length === 0) return;
    const rowOf = { base: new Map<number, number>(), after: new Map<number, number>() };
    item.rows.forEach((row, offset) => {
      if (row.base !== null) rowOf.base.set(row.base, offset);
      if (row.after !== null) rowOf.after.set(row.after, offset);
    });
    const offsetOf = ({ side, line }: Occurrence) => rowOf[side].get(line) ?? 0;
    found.sort((x, y) => offsetOf(x) - offsetOf(y) || (x.side === y.side ? x.start - y.start : x.side === 'base' ? -1 : 1));
    for (const occurrence of found) {
      occurrences.push(occurrence);
      places.push({ item: index, offset: offsetOf(occurrence) });
    }
  });
  return { occurrences, places };
}

/** Le rang, dans le texte de la cellule `cell`, du point (`node`, `offset`) du DOM, qu'elle contient. */
export function textOffset(cell: Element, node: Node, offset: number): number {
  const range = document.createRange();
  range.setStart(cell, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** Le point du DOM placé juste avant le caractère de rang `offset` du texte de la cellule `cell`, ou à la fin de son texte. */
export function domPoint(cell: Element, offset: number): [Node, number] {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    if (offset <= text.length) return [text, offset];
    offset -= text.length;
    last = text;
  }
  return last ? [last, last.length] : [cell, 0];
}

/**
 * Le rang, parmi les occurrences comptées `placed`, de l'occurrence `occurrence` de la mise en évidence
 * `search` : la sienne, ou, pour une ligne inchangée de la base, qui ne compte pas, celui de la même
 * occurrence dans son Après (même rang dans la ligne). Null si elle n'en fait pas partie.
 */
export function countedRank(
  items: readonly DisplayItem[],
  search: Search,
  { occurrences }: PlacedOccurrences,
  occurrence: Occurrence,
): number | null {
  let counted: Occurrence | undefined = occurrence;
  const { line, start } = occurrence;
  const unchanged =
    occurrence.side === 'base'
      ? items.find((item): item is UnchangedItem => item.kind === 'unchanged' && item.base <= line && line < item.base + item.length)
      : undefined;
  if (unchanged) {
    // Son rang dans sa ligne, puis l'occurrence de même rang dans la ligne de l'Après.
    const inLine = search.base.filter((other) => other.line === line && other.start < start).length;
    counted = search.after.filter((other) => other.line === unchanged.after + line - unchanged.base)[inLine];
  }
  if (!counted) return null;
  const rank = occurrences.findIndex((other) => other.side === counted.side && other.line === counted.line && other.start === counted.start);
  return rank < 0 ? null : rank;
}

/**
 * Le rang, dans le texte de la cellule `cell`, du caractère affiché au point (x, y) de l'écran, ou null si
 * le point ne tombe sur aucun caractère (un blanc après la fin de la ligne, la marge de la cellule).
 */
export function characterAt(cell: Element, x: number, y: number): number | null {
  let node: Node | null = null;
  let offset = 0;
  const caret = document.caretPositionFromPoint?.(x, y);
  if (caret) {
    node = caret.offsetNode;
    offset = caret.offset;
  } else {
    // Navigateurs sans caretPositionFromPoint.
    const range = document.caretRangeFromPoint?.(x, y);
    node = range?.startContainer ?? null;
    offset = range?.startOffset ?? 0;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || !cell.contains(node)) return null;
  // Les nœuds texte de la cellule, et le rang de leur premier caractère dans le texte de la cellule.
  const texts: Text[] = [];
  const starts: number[] = [];
  let length = 0;
  let boundary = -1;
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    if (text === node) boundary = length + offset;
    texts.push(text);
    starts.push(length);
    length += text.length;
  }
  // Le point est entre deux caractères : c'est l'un ou l'autre, celui dont la boîte le contient.
  const range = document.createRange();
  for (const index of [boundary, boundary - 1]) {
    if (index < 0 || index >= length) continue;
    let k = texts.length - 1;
    while (starts[k]! > index) k--;
    range.setStart(texts[k]!, index - starts[k]!);
    range.setEnd(texts[k]!, index - starts[k]! + 1);
    for (const box of range.getClientRects()) {
      if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return index;
    }
  }
  return null;
}
