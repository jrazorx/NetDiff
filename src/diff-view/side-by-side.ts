// La vue côte à côte : base reconstituée à gauche, Après à droite, sur des rangées alignées.
// Construite avec createElement et textContent, jamais innerHTML : le code collé n'est jamais
// interprété comme HTML. Le code est coloré d'après les jetons de l'analyseur lexical COBOL (syntax.ts).
//
// Le document :
//   div.diff-doc                         largeur fixée (colonnes 7 à 72, numéros, marge, gouttière)
//     div.diff-guides                    repères des colonnes 8, 12 et 72, sur toute la hauteur
//     div.diff-slice                     tranche d'au plus 50 rangées, en content-visibility: auto
//       div.diff-row                     une rangée : numéro et code de la base, numéro et code de l'Après
//     button.diff-fold                   barre d'une zone repliée
//     div.diff-fold-body[hidden=until-found] > div.diff-slice…   ses lignes, que Ctrl+F trouve
//     div.diff-difference.{addition|deletion|modification}[role=group]   une différence, un seul élément
//       div.diff-slice > div.diff-row…   ses rangées : une par paire de lignes, une par ligne sans vis-à-vis
//                                        (.unpaired, face à une ligne de remplissage) ; .cut ouvre une suite
//                                        de nature différente ; les mots changés sont des <del> et des <ins>
//       i.diff-link                      la liaison, dans la gouttière
//     div.diff-banner                    un bandeau de chevauchement
//       button.diff-banner-bar           sa barre, avec le marqueur du chevauchement
//       div.diff-banner-body[hidden=until-found] > div.diff-slice…   ses lignes, barrées côté base
// Un marqueur de chevauchement (overlap-marks.ts) est un i.diff-overlap-marker dans la marge de sa rangée.
// Les cadres d'une différence sont ses pseudo-éléments ::before (base) et ::after (Après) ; le trait
// pointillé d'une rangée .cut, ceux de la rangée.
//
// La vue unifiée (unified.ts) construit son document avec la même charpente : renderDocument, les
// tranches, les zones repliées, et fill pour chaque ligne.

import type { SourceTokens } from '../cobol-lexer';
import type { LinePair, NetDiff } from '../engine';
import type { BannerItem, DifferenceItem, DisplayItem, Row, UnchangedItem } from './display-items';
import { Layout } from './layout';
import { OverlapMarks, type OverlapElements } from './overlap-marks';
import { fillCode, type WordMarks } from './syntax';
import { bannerLabel, describeDifference, describeOverlap, foldLabel, NET_DIFF_SIDE_NAMES, type SideNames } from './texts';

/** La hauteur de toutes les rangées, en pixels : zones repliées et différences comprises. */
export const ROW_HEIGHT = 20;

/** Les rangées d'une tranche `content-visibility: auto`. 200 faisait perdre une frame sur cinq au premier défilement. */
const SLICE_ROWS = 50;

/** Une zone repliée : sa barre, et ses lignes, cachées mais trouvables par Ctrl+F. */
export interface Fold {
  readonly bar: HTMLButtonElement;
  readonly body: HTMLElement;
}

/** Un bandeau de chevauchement : sa barre, et ses lignes, cachées tant qu'il est fermé mais trouvables par Ctrl+F. */
export interface Banner {
  readonly bar: HTMLButtonElement;
  readonly body: HTMLElement;
  /** Le rang de son chevauchement. */
  readonly overlap: number;
}

/** Le document construit, et ce que le contrôleur doit en connaître. Une autre présentation (la vue unifiée) rendra la même chose. */
export interface RenderedDiff {
  readonly root: HTMLElement;
  /** L'élément de chaque différence, par rang. */
  readonly differences: readonly HTMLElement[];
  /** Les zones repliées, dans l'ordre du document. */
  readonly folds: readonly Fold[];
  /** Les bandeaux, dans l'ordre du document. */
  readonly banners: readonly Banner[];
  /** Ce qui montre chaque chevauchement, par rang : son marqueur ou sa barre, et les cellules de ses lignes. */
  readonly overlaps: readonly OverlapElements[];
  /** Les positions verticales de ce qui est rendu, en rangées, selon les zones repliées. */
  readonly layout: Layout;
}

export function renderSideBySide(netDiff: NetDiff, items: readonly DisplayItem[], names = NET_DIFF_SIDE_NAMES): RenderedDiff {
  const marks = new OverlapMarks(netDiff);
  const rows = new RowBuilder(netDiff, marks);
  return renderDocument(netDiff, items, marks, names, {
    className: 'diff-doc',
    codeColumns: 2,
    unchanged: (item, k) => rows.unchanged(item, k),
    row: (row) => rows.aligned(row),
    bannerLine: (line) => rows.struck(line),
    decorate: (difference) => difference.append(element('i', 'diff-link')),
  });
}

/** Ce qui distingue une vue d'une autre : son document, ses rangées, et ce qu'elle ajoute à une différence. */
export interface Presentation {
  readonly className: string;
  /** Le nombre de colonnes de code, qui portent chacune les repères des colonnes 8, 12 et 72. */
  readonly codeColumns: number;
  /** La rangée `k` d'une zone inchangée. */
  unchanged(item: UnchangedItem, k: number): HTMLElement;
  /** Une rangée d'une différence. */
  row(row: Row): HTMLElement;
  /** Une ligne d'un bandeau, barrée côté base. */
  bannerLine(line: string): HTMLElement;
  decorate?(difference: HTMLElement): void;
}

/**
 * Le document d'une vue : ses zones inchangées, visibles ou repliées, ses différences et ses bandeaux, dans
 * l'ordre. `marks` est la décoration des chevauchements, que les rangées de la présentation reçoivent.
 */
export function renderDocument(
  netDiff: NetDiff,
  items: readonly DisplayItem[],
  marks: OverlapMarks,
  names: SideNames,
  presentation: Presentation,
): RenderedDiff {
  const root = element('div', presentation.className);
  const differences: HTMLElement[] = [];
  const folds: Fold[] = [];
  const banners: Banner[] = [];

  root.append(guides(presentation.codeColumns));
  for (const item of items) {
    if (item.kind === 'banner') {
      const banner = bannerElements(netDiff, item, marks, presentation);
      banners.push(banner);
      root.append(banner.bar, banner.body);
    } else if (item.kind === 'difference') {
      const difference = differenceElement(netDiff, item, names, presentation);
      differences.push(difference);
      root.append(difference);
    } else if (item.folded) {
      const fold = foldElements(item, names, presentation);
      folds.push(fold);
      root.append(fold.bar, fold.body);
    } else {
      appendSlices(root, item.length, (k) => presentation.unchanged(item, k));
    }
  }
  // Les rangées d'une différence sont celles de la vue : côte à côte, une par paire de lignes alignées ;
  // en vue unifiée, une par ligne de la base et de l'Après.
  return { root, differences, folds, banners, overlaps: marks.elements, layout: new Layout(items, (item) => item.rows.length) };
}

function bannerElements(netDiff: NetDiff, item: BannerItem, marks: OverlapMarks, presentation: Presentation): Banner {
  const bar = element('button', 'diff-banner-bar');
  bar.type = 'button';
  bar.setAttribute('aria-expanded', 'false');
  bar.setAttribute('aria-label', describeOverlap(netDiff, item.overlap));
  const marker = marks.marker(item.overlap);
  marker.removeAttribute('role');
  marker.removeAttribute('aria-label');
  const label = element('span', 'diff-banner-label');
  label.textContent = bannerLabel(netDiff.overlaps[item.overlap]!);
  bar.append(marker, label);
  const body = element('div', 'diff-banner-body');
  body.hidden = 'until-found';
  appendSlices(body, item.lines.length, (k) => presentation.bannerLine(item.lines[k]!));
  return { bar, body, overlap: item.overlap };
}

function differenceElement(netDiff: NetDiff, item: DifferenceItem, names: SideNames, presentation: Presentation): HTMLElement {
  const difference = element('div', `diff-difference ${item.difference.kind}`);
  difference.setAttribute('role', 'group');
  difference.setAttribute('aria-label', describeDifference(netDiff, item.index, names));
  appendSlices(difference, item.rows.length, (k) => presentation.row(item.rows[k]!));
  presentation.decorate?.(difference);
  return difference;
}

function foldElements(item: UnchangedItem, names: SideNames, presentation: Presentation): Fold {
  const bar = element('button', 'diff-fold');
  bar.type = 'button';
  bar.textContent = foldLabel(item, names);
  const body = element('div', 'diff-fold-body');
  body.hidden = 'until-found';
  appendSlices(body, item.length, (k) => presentation.unchanged(item, k));
  return { bar, body };
}

/** Découpe `count` rangées en tranches, dont la hauteur est connue d'avance : seule la hauteur intrinsèque est donnée. */
function appendSlices(parent: HTMLElement, count: number, row: (k: number) => HTMLElement): void {
  for (let start = 0; start < count; start += SLICE_ROWS) {
    const end = Math.min(count, start + SLICE_ROWS);
    const slice = element('div', 'diff-slice');
    // Propriété posée par le CSSOM, que la CSP admet (un attribut style="…" serait bloqué).
    slice.style.setProperty('contain-intrinsic-height', `auto ${(end - start) * ROW_HEIGHT}px`);
    for (let k = start; k < end; k++) slice.append(row(k));
    parent.append(slice);
  }
}

/** Les repères des colonnes 8, 12 et 72, sur chaque colonne de code. */
function guides(codeColumns: number): HTMLElement {
  const guides = element('div', 'diff-guides');
  guides.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3 * codeColumns; i++) guides.append(element('i', ''));
  return guides;
}

/** Un côté du diff net affiché : ses lignes, et leurs jetons de coloration. */
export interface Side {
  readonly lines: readonly string[];
  readonly tokens: SourceTokens;
}

/** Les deux côtés du diff net : la base reconstituée et l'Après. */
export function sides({ reconstructedBase, after, tokens }: NetDiff): { base: Side; after: Side } {
  return {
    base: { lines: reconstructedBase, tokens: tokens.reconstructedBase },
    after: { lines: after, tokens: tokens.after },
  };
}

/** Fabrique les rangées en clonant un modèle, plus rapide que quatre createElement par rangée. */
class RowBuilder {
  readonly #base: Side;
  readonly #after: Side;
  readonly #marks: OverlapMarks;
  readonly #template: HTMLElement;

  constructor(netDiff: NetDiff, marks: OverlapMarks) {
    ({ base: this.#base, after: this.#after } = sides(netDiff));
    this.#marks = marks;
    this.#template = element('div', 'diff-row');
    this.#template.append(
      element('span', 'number base'),
      element('span', 'code base'),
      element('span', 'number after'),
      element('span', 'code after'),
    );
  }

  /** La rangée `k` d'une zone inchangée : la même ligne des deux côtés. */
  unchanged(item: UnchangedItem, k: number): HTMLElement {
    return this.aligned({ base: item.base + k, after: item.after + k });
  }

  aligned({ base, after, pair, unpaired, cut }: Row): HTMLElement {
    const row = this.#template.cloneNode(true) as HTMLElement;
    if (unpaired) row.classList.add('unpaired');
    if (cut) row.classList.add('cut');
    const baseNumber = row.firstElementChild!;
    const baseCode = baseNumber.nextElementSibling!;
    const afterNumber = baseCode.nextElementSibling!;
    const afterCode = afterNumber.nextElementSibling!;
    fill(baseNumber, baseCode, this.#base, base, pair && removedWords(pair));
    fill(afterNumber, afterCode, this.#after, after, pair && addedWords(pair));
    this.#marks.decorate(row, base, after, baseCode, afterCode);
    return row;
  }

  /** Une ligne d'un bandeau : barrée côté base, sans numéro, en face d'une ligne de remplissage. */
  struck(line: string): HTMLElement {
    const row = this.#template.cloneNode(true) as HTMLElement;
    const baseCode = row.children[1]!;
    baseCode.classList.add('struck');
    baseCode.textContent = visibleColumns(line);
    row.children[3]!.classList.add('filler');
    return row;
  }
}

/** Les mots retirés de la ligne de la base d'une paire. */
export function removedWords(pair: LinePair): WordMarks {
  return { words: pair.removed, tag: 'del', pair: pair.base };
}

/** Les mots ajoutés dans la ligne de l'Après d'une paire. */
export function addedWords(pair: LinePair): WordMarks {
  return { words: pair.added, tag: 'ins', pair: pair.base };
}

/** Le numéro et le code coloré d'une ligne d'un côté, avec ses mots changés, ou une ligne de remplissage. */
export function fill(number: Element, code: Element, side: Side, index: number | null, marks?: WordMarks): void {
  if (index === null) {
    code.classList.add('filler');
    return;
  }
  // Le numéro est affiché par CSS (attr()), comme sur GitHub : Ctrl+F ne le trouve pas, et ne déplie
  // donc pas une zone repliée parce qu'un numéro de ligne y ressemble au texte cherché.
  number.setAttribute('data-line', String(index + 1));
  fillCode(code, side.lines[index]!, side.tokens, index, marks);
}

/** Les colonnes 7 à 72 d'une ligne, comptées en caractères. */
export function visibleColumns(line: string): string {
  return /[\uD800-\uDFFF]/.test(line) ? Array.from(line).slice(6, 72).join('') : line.slice(6, 72);
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  if (className) created.className = className;
  return created;
}
