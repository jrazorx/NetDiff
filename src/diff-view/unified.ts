// La vue unifiée : la base reconstituée et l'Après dans une seule colonne de code. Une ligne inchangée
// y apparaît une fois, avec ses deux numéros ; une différence montre ses lignes de la base, puis ses
// lignes de l'Après, chacune avec son seul numéro, dans un seul cadre et sans liaison. Les lignes
// appariées y ont leurs mots changés surlignés, comme côte à côte.
//
// Même charpente que la vue côte à côte (renderDocument : tranches, zones repliées, différences) :
//   div.diff-doc.unified
//     div.diff-row                       numéro de la base, numéro de l'Après, code
//     div.diff-difference.{…} > div.diff-slice > div.diff-row…   lignes de la base, puis de l'Après
// Le cadre d'une différence est son pseudo-élément ::before.

import type { NetDiff } from '../engine';
import type { DisplayItem, Row } from './display-items';
import { OverlapMarks } from './overlap-marks';
import {
  addedWords,
  element,
  fill,
  removedWords,
  renderDocument,
  sides,
  visibleColumns,
  type RenderedDiff,
  type Side,
} from './side-by-side';
import { NET_DIFF_SIDE_NAMES } from './texts';
import './unified.css';

export function renderUnified(netDiff: NetDiff, items: readonly DisplayItem[], names = NET_DIFF_SIDE_NAMES): RenderedDiff {
  const marks = new OverlapMarks(netDiff);
  const rows = new RowBuilder(netDiff, marks);
  return renderDocument(netDiff, items, marks, names, {
    className: 'diff-doc unified',
    codeColumns: 1,
    unchanged: (item, k) => rows.unchanged(item.base + k, item.after + k),
    row: (row) => rows.changed(row),
    bannerLine: (line) => rows.struck(line),
  });
}

/** Fabrique les rangées en clonant un modèle : numéro de la base, numéro de l'Après, code. */
class RowBuilder {
  readonly #base: Side;
  readonly #after: Side;
  readonly #marks: OverlapMarks;
  readonly #template: HTMLElement;

  constructor(netDiff: NetDiff, marks: OverlapMarks) {
    ({ base: this.#base, after: this.#after } = sides(netDiff));
    this.#marks = marks;
    this.#template = element('div', 'diff-row');
    this.#template.append(element('span', 'number base'), element('span', 'number after'), element('span', 'code'));
  }

  /** Une ligne inchangée : ses deux numéros, et son texte dans l'Après, comme git pour les lignes de contexte. */
  unchanged(base: number, after: number): HTMLElement {
    const [row, baseNumber, afterNumber, code] = this.#clone();
    baseNumber.setAttribute('data-line', String(base + 1));
    fill(afterNumber, code, this.#after, after);
    this.#marks.decorate(row, base, after, code, code);
    return row;
  }

  /** Une ligne d'une différence : une ligne de la base, ou une ligne de l'Après, avec ses mots changés si elle est appariée. */
  changed({ base, after, pair }: Row): HTMLElement {
    const [row, baseNumber, afterNumber, code] = this.#clone();
    if (after === null) {
      code.classList.add('base');
      fill(baseNumber, code, this.#base, base!, pair && removedWords(pair));
    } else {
      code.classList.add('after');
      fill(afterNumber, code, this.#after, after, pair && addedWords(pair));
    }
    this.#marks.decorate(row, base, after, after === null ? code : null, after === null ? null : code);
    return row;
  }

  /** Une ligne d'un bandeau : barrée, sans numéro. */
  struck(line: string): HTMLElement {
    const [row, , , code] = this.#clone();
    code.classList.add('struck');
    code.textContent = visibleColumns(line);
    return row;
  }

  #clone(): [row: HTMLElement, baseNumber: Element, afterNumber: Element, code: Element] {
    const row = this.#template.cloneNode(true) as HTMLElement;
    const baseNumber = row.firstElementChild!;
    const afterNumber = baseNumber.nextElementSibling!;
    return [row, baseNumber, afterNumber, afterNumber.nextElementSibling!];
  }
}
