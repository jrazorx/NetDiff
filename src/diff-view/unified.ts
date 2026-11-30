// La vue unifiée : la base reconstituée et l'Après dans une seule colonne de code. Une ligne inchangée
// y apparaît une fois, avec ses deux numéros ; une différence montre ses lignes de la base, puis ses
// lignes de l'Après, chacune avec son seul numéro, dans un seul cadre et sans liaison.
//
// Même charpente que la vue côte à côte (renderDocument : tranches, zones repliées, différences) :
//   div.diff-doc.unified
//     div.diff-row                       numéro de la base, numéro de l'Après, code
//     div.diff-difference.{…} > div.diff-slice > div.diff-row…   lignes de la base, puis de l'Après
// Le cadre d'une différence est son pseudo-élément ::before.

import type { NetDiff } from '../engine';
import type { DisplayItem, Row } from './display-items';
import { element, fill, renderDocument, type RenderedDiff } from './side-by-side';
import { NET_DIFF_SIDES } from './texts';
import './unified.css';

export function renderUnified(netDiff: NetDiff, items: readonly DisplayItem[], sides = NET_DIFF_SIDES): RenderedDiff {
  const rows = new RowBuilder(netDiff);
  return renderDocument(netDiff, items, sides, {
    className: 'diff-doc unified',
    codeColumns: 1,
    unchanged: (item, k) => rows.unchanged(item.base + k, item.after + k),
    row: (row) => rows.changed(row),
  });
}

/** Fabrique les rangées en clonant un modèle : numéro de la base, numéro de l'Après, code. */
class RowBuilder {
  readonly #base: readonly string[];
  readonly #after: readonly string[];
  readonly #template: HTMLElement;

  constructor({ reconstructedBase, after }: NetDiff) {
    this.#base = reconstructedBase;
    this.#after = after;
    this.#template = element('div', 'diff-row');
    this.#template.append(element('span', 'number base'), element('span', 'number after'), element('span', 'code'));
  }

  /** Une ligne inchangée : ses deux numéros, et son texte dans l'Après, comme git pour les lignes de contexte. */
  unchanged(base: number, after: number): HTMLElement {
    const [row, baseNumber, afterNumber, code] = this.#clone();
    baseNumber.setAttribute('data-line', String(base + 1));
    fill(afterNumber, code, this.#after, after);
    return row;
  }

  /** Une ligne d'une différence : une ligne de la base, ou une ligne de l'Après. */
  changed({ base, after }: Row): HTMLElement {
    const [row, baseNumber, afterNumber, code] = this.#clone();
    if (after === null) {
      code.classList.add('base');
      fill(baseNumber, code, this.#base, base!);
    } else {
      code.classList.add('after');
      fill(afterNumber, code, this.#after, after);
    }
    return row;
  }

  #clone(): [row: HTMLElement, baseNumber: Element, afterNumber: Element, code: Element] {
    const row = this.#template.cloneNode(true) as HTMLElement;
    const baseNumber = row.firstElementChild!;
    const afterNumber = baseNumber.nextElementSibling!;
    return [row, baseNumber, afterNumber, afterNumber.nextElementSibling!];
  }
}
