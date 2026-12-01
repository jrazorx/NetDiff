// Les cellules de code du document affiché : la ligne que montre chacune, les caractères de son texte sous la
// souris ou sous un bout de la sélection, et la sélection de texte qui y a un bout, qu'un document redessiné
// garde sur les mêmes caractères de la même ligne. Le document change au passage d'une vue à l'autre : il
// est relu à chaque fois.

import type { DisplayItem } from './display-items';
import type { Side } from './document';
import type { SideKind } from './occurrences';

/** La ligne que montre une cellule de code : son côté, et son rang. */
export interface CellLine {
  readonly side: SideKind;
  readonly line: number;
}

/**
 * Un bout de la sélection de texte, dans une cellule de code : la cellule, la ligne qu'elle montre (null pour
 * une ligne de bandeau), et le rang du bout dans son texte.
 */
export interface CellPoint {
  readonly cell: Element;
  readonly line: CellLine | null;
  readonly offset: number;
}

/** Ce que les cellules de code lisent du document de la vue affichée : ses deux côtés, et ses éléments. */
export interface CellDocument {
  readonly sides: Readonly<Record<SideKind, Side>>;
  readonly items: readonly DisplayItem[];
}

export class CodeCells {
  /** La zone qui défile, où est le document de la vue affichée. */
  readonly #scroller: HTMLElement;
  readonly #document: () => CellDocument;

  constructor(scroller: HTMLElement, document: () => CellDocument) {
    this.#scroller = scroller;
    this.#document = document;
  }

  /** La ligne que montre une cellule de code : son côté et son rang ; null pour une ligne de bandeau ou de remplissage. */
  lineOf(cell: Element): CellLine | null {
    const { sides } = this.#document();
    for (const side of ['base', 'after'] as const) {
      const line = sides[side].cells.indexOf(cell);
      if (line >= 0) return { side, line };
    }
    return null;
  }

  /** La cellule de code de ce diff qui contient un nœud, ou null. */
  around(node: Node | null): Element | null {
    const cell = (node instanceof Element ? node : (node?.parentElement ?? null))?.closest('.code') ?? null;
    return cell && this.#scroller.contains(cell) ? cell : null;
  }

  /** Le bout de la sélection placé au point (`node`, `offset`) du DOM, s'il est dans une cellule de code. */
  point(node: Node | null, offset: number): CellPoint | null {
    const cell = this.around(node);
    return cell && { cell, line: this.lineOf(cell), offset: textOffset(cell, node!, offset) };
  }

  /**
   * Fait `change`, qui redessine des cellules de code ou tout le document, sans perdre la sélection de texte
   * qui y a un bout : elle se repose sur les mêmes caractères de la même ligne, dans la vue affichée.
   */
  keepSelection(change: () => void): void {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return change();
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    const anchor = this.point(anchorNode, anchorOffset);
    const focus = this.point(focusNode, focusOffset);
    if (!anchor && !focus) return change();
    change();
    const back = (point: CellPoint | null, node: Node, offset: number): [Node, number] | null => {
      if (!point) return node.isConnected ? [node, offset] : null;
      const cell = point.line ? this.#cellOf(point.line) : point.cell.isConnected ? point.cell : undefined;
      return cell ? domPoint(cell, point.offset) : null;
    };
    const start = back(anchor, anchorNode!, anchorOffset);
    const end = back(focus, focusNode!, focusOffset);
    if (start && end) selection.setBaseAndExtent(...start, ...end);
  }

  /** La cellule qui montre une ligne : en vue unifiée, une ligne inchangée de la base est montrée par celle de l'Après. */
  #cellOf({ side, line }: CellLine): Element | undefined {
    const { sides, items } = this.#document();
    const cell = sides[side].cells[line];
    if (cell || side === 'after') return cell;
    for (const item of items) {
      if (item.kind === 'unchanged' && item.base <= line && line < item.base + item.length) {
        return sides.after.cells[item.after + line - item.base];
      }
    }
    return undefined;
  }
}

/** Le rang, dans le texte de la cellule `cell`, du point (`node`, `offset`) du DOM, qu'elle contient. */
function textOffset(cell: Element, node: Node, offset: number): number {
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
