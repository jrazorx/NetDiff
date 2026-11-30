// Les marqueurs de chevauchement, dans la marge des rangées : un carré orange qui porte la lettre de la
// nature (`É`, `R`, `?`, `!`) et une infobulle détaillée, sur la première ligne de chaque chevauchement.
// La lettre est écrite par CSS (attr()) : ni copiée avec le code, ni trouvée par Ctrl+F.
//
// Chaque vue construit ses rangées et les confie à `decorate`, qui pose les marqueurs et retient les
// cellules de code des lignes marquées : la sélection d'un chevauchement les encadre.

import type { NetDiff } from '../engine';
import { describeOverlap, OVERLAP_LETTER, overlapTooltip } from './texts';

/** Ce qui montre un chevauchement dans le document : son marqueur (ou la barre de son bandeau), et les cellules de ses lignes. */
export interface OverlapElements {
  readonly markers: HTMLElement[];
  readonly cells: Element[];
}

export class OverlapMarks {
  /** Par rang de chevauchement. */
  readonly elements: readonly OverlapElements[];
  readonly #netDiff: NetDiff;
  /** Les chevauchements posés sur chaque ligne de la base, et sur chaque ligne de l'Après. */
  readonly #onBase = new Map<number, number[]>();
  readonly #onAfter = new Map<number, number[]>();

  constructor(netDiff: NetDiff) {
    this.#netDiff = netDiff;
    this.elements = netDiff.overlaps.map(() => ({ markers: [], cells: [] }));
    netDiff.overlaps.forEach(({ place }, index) => {
      if (place.kind !== 'lines') return;
      const lines = place.side === 'base' ? this.#onBase : this.#onAfter;
      for (let line = place.lines.start; line < place.lines.end; line++) lines.set(line, [...(lines.get(line) ?? []), index]);
    });
  }

  /**
   * Décore une rangée qui montre la ligne `base` de la base et (ou) la ligne `after` de l'Après, dans les
   * cellules `baseCell` et `afterCell` (la même en vue unifiée pour une ligne inchangée).
   */
  decorate(row: HTMLElement, base: number | null, after: number | null, baseCell: Element | null, afterCell: Element | null): void {
    const overlaps = this.#netDiff.overlaps;
    if (overlaps.length === 0) return;
    for (const index of base === null ? [] : (this.#onBase.get(base) ?? [])) {
      const { place, difference } = overlaps[index]!;
      // Une ligne de contexte est des deux côtés.
      this.#mark(index, difference === null ? [baseCell, afterCell] : [baseCell]);
      if (place.kind === 'lines' && place.lines.start === base) row.append(this.marker(index));
    }
    for (const index of after === null ? [] : (this.#onAfter.get(after) ?? [])) {
      const { place } = overlaps[index]!;
      this.#mark(index, [afterCell]);
      if (place.kind === 'lines' && place.lines.start === after) row.append(this.marker(index));
    }
  }

  /** Le marqueur du chevauchement de rang `index`. */
  marker(index: number): HTMLElement {
    const marker = document.createElement('i');
    marker.className = 'diff-overlap-marker';
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', describeOverlap(this.#netDiff, index));
    marker.setAttribute('data-letter', OVERLAP_LETTER[this.#netDiff.overlaps[index]!.nature]);
    marker.title = overlapTooltip(this.#netDiff, index);
    this.elements[index]!.markers.push(marker);
    return marker;
  }

  #mark(index: number, cells: readonly (Element | null)[]): void {
    const marked = this.elements[index]!.cells;
    for (const cell of cells) if (cell && !marked.includes(cell)) marked.push(cell);
  }
}
