// La vue unifiée : la base reconstituée et l'Après dans une seule colonne de code. Une ligne inchangée
// y apparaît une fois, avec ses deux numéros ; une différence montre ses lignes de la base, puis ses
// lignes de l'Après, chacune avec son seul numéro, dans un seul cadre et sans liaison. Les lignes
// appariées y ont leurs mots changés surlignés, comme côte à côte.
//
// Même charpente que la vue côte à côte (document.ts : tranches, zones repliées, différences) :
//   div.diff-doc.unified
//     div.diff-row                       numéro de la base, numéro de l'Après, code
//     div.diff-difference.{…} > div.diff-slice > div.diff-row…   lignes de la base, puis de l'Après
// Le cadre d'une différence est son pseudo-élément ::before.

import type { NetDiff } from '../engine';
import type { DisplayItem, Row, UnchangedItem } from './display-items';
import { addedWords, fill, removedWords, renderDocument, RowBuilder, type RenderedDiff } from './document';
import { OverlapMarks } from './overlap-marks';
import { NET_DIFF_SIDE_NAMES } from './texts';
import './unified.css';

export function renderUnified(netDiff: NetDiff, items: readonly DisplayItem[], names = NET_DIFF_SIDE_NAMES): RenderedDiff {
  const marks = new OverlapMarks(netDiff);
  return renderDocument(netDiff, items, marks, names, {
    className: 'diff-doc unified',
    codeColumns: 1,
    rows: new UnifiedRows(netDiff, marks),
  });
}

/** Les rangées de la vue unifiée : numéro de la base, numéro de l'Après, code. */
class UnifiedRows extends RowBuilder {
  constructor(netDiff: NetDiff, marks: OverlapMarks) {
    super(netDiff, marks, ['number base', 'number after', 'code']);
  }

  /** Une ligne inchangée : ses deux numéros, et son texte dans l'Après, comme git pour les lignes de contexte. */
  unchanged(item: UnchangedItem, k: number): HTMLElement {
    const base = item.base + k;
    const after = item.after + k;
    const [row, baseNumber, afterNumber, code] = this.#cells();
    baseNumber.setAttribute('data-line', String(base + 1));
    fill(afterNumber, code, this.after, after);
    this.marks.decorate(row, base, after, code, code);
    return row;
  }

  /** Une ligne d'une différence : une ligne de la base, ou une ligne de l'Après, avec ses mots changés si elle est appariée. */
  row({ base, after, pair }: Row): HTMLElement {
    const [row, baseNumber, afterNumber, code] = this.#cells();
    if (after === null) {
      code.classList.add('base');
      fill(baseNumber, code, this.base, base!, pair && removedWords(pair));
    } else {
      code.classList.add('after');
      fill(afterNumber, code, this.after, after, pair && addedWords(pair));
    }
    this.marks.decorate(row, base, after, after === null ? code : null, after === null ? null : code);
    return row;
  }

  #cells(): [row: HTMLElement, baseNumber: Element, afterNumber: Element, code: HTMLElement] {
    const row = this.clone();
    const baseNumber = row.firstElementChild!;
    const afterNumber = baseNumber.nextElementSibling!;
    return [row, baseNumber, afterNumber, afterNumber.nextElementSibling as HTMLElement];
  }
}
