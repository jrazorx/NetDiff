// La vue côte à côte : base reconstituée à gauche, Après à droite, sur des rangées alignées, dans la
// charpente commune aux deux vues (document.ts) :
//   div.diff-doc
//     div.diff-row                       numéro et code de la base, numéro et code de l'Après
//     div.diff-difference.{…}            une rangée par paire de lignes, une par ligne sans vis-à-vis
//                                        (.unpaired, face à une ligne de remplissage) ; .cut ouvre une suite
//                                        de nature différente
//       i.diff-link                      la liaison, dans la gouttière
// Les cadres d'une différence sont ses pseudo-éléments ::before (base) et ::after (Après) ; le trait
// pointillé d'une rangée .cut, ceux de la rangée.

import type { NetDiff } from '../engine';
import type { DisplayItem, Row, UnchangedItem } from './display-items';
import { addedWords, element, fill, removedWords, renderDocument, RowBuilder, type RenderedDiff } from './document';
import { OverlapMarks } from './overlap-marks';
import { NET_DIFF_SIDE_NAMES } from './texts';

export function renderSideBySide(netDiff: NetDiff, items: readonly DisplayItem[], names = NET_DIFF_SIDE_NAMES): RenderedDiff {
  const marks = new OverlapMarks(netDiff);
  return renderDocument(netDiff, items, marks, names, {
    className: 'diff-doc',
    codeColumns: 2,
    rows: new SideBySideRows(netDiff, marks),
    decorate: (difference) => difference.append(element('i', 'diff-link')),
  });
}

/** Les rangées de la vue côte à côte : numéro et code de la base, numéro et code de l'Après. */
class SideBySideRows extends RowBuilder {
  constructor(netDiff: NetDiff, marks: OverlapMarks) {
    super(netDiff, marks, ['number base', 'code base', 'number after', 'code after']);
  }

  /** La rangée `k` d'une zone inchangée : la même ligne des deux côtés. */
  unchanged(item: UnchangedItem, k: number): HTMLElement {
    return this.row({ base: item.base + k, after: item.after + k });
  }

  row({ base, after, pair, unpaired, cut }: Row): HTMLElement {
    const row = this.clone();
    if (unpaired) row.classList.add('unpaired');
    if (cut) row.classList.add('cut');
    const baseNumber = row.firstElementChild!;
    const baseCode = baseNumber.nextElementSibling as HTMLElement;
    const afterNumber = baseCode.nextElementSibling!;
    const afterCode = afterNumber.nextElementSibling as HTMLElement;
    fill(baseNumber, baseCode, this.base, base, pair && removedWords(pair));
    fill(afterNumber, afterCode, this.after, after, pair && addedWords(pair));
    this.marks.decorate(row, base, after, baseCode, afterCode);
    return row;
  }
}
