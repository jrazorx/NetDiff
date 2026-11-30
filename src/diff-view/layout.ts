// Les positions verticales de ce qui est affiché, en rangées, sans lire le DOM : toutes les rangées font
// la même hauteur, et une zone repliée fermée n'en occupe qu'une (sa barre). Le ruban de repères et la
// navigation s'en servent ; seuls le repli et le dépliage les changent.

import type { DifferenceItem, DisplayItem } from './display-items';

export class Layout {
  readonly #items: readonly DisplayItem[];
  readonly #rowsOf: (item: DifferenceItem) => number;
  /** Pour chaque zone repliable, dans l'ordre du document : vrai tant qu'elle est repliée. */
  readonly #folded: boolean[];
  /** La première rangée et le nombre de rangées de chaque différence, par rang. */
  readonly #tops: number[] = [];
  readonly #rows: number[] = [];
  #total = 0;
  #stale = true;

  /** `rowsOf` : la hauteur d'une différence, en rangées, dans la présentation affichée. */
  constructor(items: readonly DisplayItem[], rowsOf: (item: DifferenceItem) => number) {
    this.#items = items;
    this.#rowsOf = rowsOf;
    this.#folded = items.filter((item) => item.kind === 'unchanged' && item.folded).map(() => true);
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

  #update(): void {
    if (!this.#stale) return;
    this.#tops.length = 0;
    this.#rows.length = 0;
    let row = 0;
    let fold = 0;
    for (const item of this.#items) {
      if (item.kind === 'difference') {
        const rows = this.#rowsOf(item);
        this.#tops.push(row);
        this.#rows.push(rows);
        row += rows;
      } else if (item.folded && this.#folded[fold++]) {
        row += 1;
      } else {
        row += item.length;
      }
    }
    this.#total = row;
    this.#stale = false;
  }
}
