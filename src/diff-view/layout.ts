// Les positions verticales de ce qui est affiché, en rangées, sans lire le DOM : toutes les rangées font
// la même hauteur, une zone repliée fermée n'en occupe qu'une (sa barre), un bandeau de chevauchement
// aussi, plus ses lignes quand il est ouvert. Le ruban de repères et la navigation s'en servent ; seuls le
// repli, le dépliage et l'ouverture des bandeaux les changent. Le passage à l'autre vue s'en sert
// aussi, pour garder en haut de l'écran la ligne qui y était.

import type { DifferenceItem, DisplayItem } from './display-items';

/** Une place dans le document : un élément affiché, et une rangée, éventuellement fractionnaire, dans cet élément. */
export interface Place {
  readonly item: number;
  readonly offset: number;
}

export class Layout {
  readonly #items: readonly DisplayItem[];
  readonly #rowsOf: (item: DifferenceItem) => number;
  /** Pour chaque zone repliable, dans l'ordre du document : vrai tant qu'elle est repliée. */
  readonly #folded: boolean[];
  /** Pour chaque bandeau, dans l'ordre du document : vrai quand il est ouvert. */
  readonly #open: boolean[];
  /** La première rangée et le nombre de rangées de chaque différence, par rang. */
  readonly #tops: number[] = [];
  readonly #rows: number[] = [];
  /** La première rangée de chaque élément affiché, puis la hauteur du document. */
  readonly #itemTops: number[] = [];
  /** Pour chaque élément affiché : vrai si c'est une zone repliée, fermée. */
  readonly #collapsed: boolean[] = [];
  #total = 0;
  #stale = true;

  /** `rowsOf` : la hauteur d'une différence, en rangées, dans la présentation affichée. */
  constructor(items: readonly DisplayItem[], rowsOf: (item: DifferenceItem) => number) {
    this.#items = items;
    this.#rowsOf = rowsOf;
    this.#folded = items.filter((item) => item.kind === 'unchanged' && item.folded).map(() => true);
    this.#open = items.filter((item) => item.kind === 'banner').map(() => false);
  }

  /** Ouvre ou ferme le bandeau de rang `banner`, dans l'ordre du document. */
  setOpen(banner: number, open: boolean): void {
    if (this.#open[banner] === open) return;
    this.#open[banner] = open;
    this.#stale = true;
  }

  /** Replie ou déplie la zone repliable de rang `fold`, dans l'ordre du document. */
  setFolded(fold: number, folded: boolean): void {
    if (this.#folded[fold] === folded) return;
    this.#folded[fold] = folded;
    this.#stale = true;
  }

  /** La hauteur du document, en rangées. */
  get totalRows(): number {
    this.#update();
    return this.#total;
  }

  /** La première rangée de la différence de rang `index`. */
  top(index: number): number {
    this.#update();
    return this.#tops[index]!;
  }

  /** Le nombre de rangées de la différence de rang `index`. */
  rows(index: number): number {
    this.#update();
    return this.#rows[index]!;
  }

  /** Vrai si l'élément affiché de rang `item` est une zone repliée, fermée : seule sa barre est affichée. */
  isCollapsed(item: number): boolean {
    this.#update();
    return this.#collapsed[item] === true;
  }

  /** La place de la rangée `row`, éventuellement fractionnaire, dans les éléments affichés. */
  locate(row: number): Place {
    this.#update();
    let low = 0;
    let high = Math.max(0, this.#items.length - 1);
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.#itemTops[middle]! <= row) low = middle;
      else high = middle - 1;
    }
    return { item: low, offset: row - this.#itemTops[low]! };
  }

  /** La rangée d'une place ; dans un élément devenu plus court, sa dernière rangée. */
  rowOf({ item, offset }: Place): number {
    this.#update();
    const top = this.#itemTops[item] ?? this.#total;
    const height = (this.#itemTops[item + 1] ?? top) - top;
    return top + (offset < height ? offset : Math.max(0, height - 1));
  }

  #update(): void {
    if (!this.#stale) return;
    this.#tops.length = 0;
    this.#rows.length = 0;
    this.#itemTops.length = 0;
    this.#collapsed.length = 0;
    let row = 0;
    let fold = 0;
    let banner = 0;
    for (const item of this.#items) {
      this.#itemTops.push(row);
      this.#collapsed.push(false);
      if (item.kind === 'banner') {
        row += 1 + (this.#open[banner++] ? item.lines.length : 0);
      } else if (item.kind === 'difference') {
        const rows = this.#rowsOf(item);
        this.#tops.push(row);
        this.#rows.push(rows);
        row += rows;
      } else if (item.folded && this.#folded[fold++]) {
        this.#collapsed[this.#collapsed.length - 1] = true;
        row += 1;
      } else {
        row += item.length;
      }
    }
    this.#itemTops.push(row);
    this.#total = row;
    this.#stale = false;
  }
}
