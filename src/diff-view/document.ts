// Le document d'une vue du diff, la même charpente pour la vue côte à côte (side-by-side.ts) et la vue
// unifiée (unified.ts) : ses zones inchangées, visibles ou repliées, ses différences et ses bandeaux,
// découpés en tranches. Construit avec createElement et textContent, jamais innerHTML : le code collé n'est
// jamais interprété comme HTML. Le code est coloré d'après les jetons de l'analyseur lexical COBOL (syntax.ts).
//
//   div.diff-doc                         largeur fixée (colonnes 7 à 72, numéros, marge, gouttière)
//     div.diff-guides                    repères des colonnes 8, 12 et 72, sur toute la hauteur
//     div.diff-slice                     tranche d'au plus 50 rangées, en content-visibility: auto
//       div.diff-row                     une rangée, dont les cellules dépendent de la vue
//     button.diff-fold                   barre d'une zone repliée
//     div.diff-fold-body[hidden=until-found] > div.diff-slice…   ses lignes, que Ctrl+F trouve
//     div.diff-difference.{addition|deletion|modification}[role=group]   une différence, un seul élément
//       div.diff-slice > div.diff-row…   ses rangées ; les mots changés sont des <del> et des <ins>
//     div.diff-banner                    un bandeau de chevauchement
//       button.diff-banner-bar           sa barre, avec le marqueur du chevauchement
//       div.diff-banner-body[hidden=until-found] > div.diff-slice…   ses lignes, barrées côté base
// Un marqueur de chevauchement (overlap-marks.ts) est un i.diff-overlap-marker dans la marge de sa rangée.
// Les guides d'indentation (indent-guides.ts) sont dans le fond de chaque cellule de code, d'après
// l'indentation de sa ligne, qu'elle porte dans sa propriété CSS --indent.

import type { SourceTokens } from '../cobol-lexer';
import type { LinePair, NetDiff } from '../engine';
import type { BannerItem, DifferenceItem, DisplayItem, Row, UnchangedItem } from './display-items';
import { indentations, setIndent } from './indent-guides';
import { Layout } from './layout';
import type { OverlapElements, OverlapMarks } from './overlap-marks';
import { fillCode, type TextRange, type WordMarks } from './syntax';
import { bannerLabel, describeDifference, describeOverlap, foldLabel, type SideNames } from './texts';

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

/** Le document construit, et ce que le contrôleur doit en connaître, quelle que soit la vue. */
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
  /** Les deux côtés affichés, avec la cellule de code de chacune de leurs lignes : la mise en évidence les redessine. */
  readonly sides: { readonly base: Side; readonly after: Side };
}

/** Ce qui distingue une vue d'une autre : son document, ses rangées, et ce qu'elle ajoute à une différence. */
export interface Presentation {
  readonly className: string;
  /** Le nombre de colonnes de code, qui portent chacune les repères des colonnes 8, 12 et 72. */
  readonly codeColumns: number;
  readonly rows: RowBuilder;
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
  const { rows } = presentation;

  root.append(guides(presentation.codeColumns));
  for (const item of items) {
    if (item.kind === 'banner') {
      const banner = bannerElements(netDiff, item, marks, rows);
      banners.push(banner);
      root.append(banner.bar, banner.body);
    } else if (item.kind === 'difference') {
      const difference = differenceElement(netDiff, item, names, presentation);
      differences.push(difference);
      root.append(difference);
    } else if (item.folded) {
      const fold = foldElements(item, names, rows);
      folds.push(fold);
      root.append(fold.bar, fold.body);
    } else {
      appendSlices(root, item.length, (k) => rows.unchanged(item, k));
    }
  }
  // Les rangées d'une différence sont celles de la vue : côte à côte, une par paire de lignes alignées ;
  // en vue unifiée, une par ligne de la base et de l'Après.
  return {
    root,
    differences,
    folds,
    banners,
    overlaps: marks.elements,
    layout: new Layout(items, (item) => item.rows.length),
    sides: { base: rows.base, after: rows.after },
  };
}

function bannerElements(netDiff: NetDiff, item: BannerItem, marks: OverlapMarks, rows: RowBuilder): Banner {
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
  // Ses lignes ne sont ni dans la base ni dans l'Après : leurs lignes blanches prennent l'indentation de leurs voisines du bandeau.
  const indents = indentations(item.lines);
  appendSlices(body, item.lines.length, (k) => rows.struck(item.lines[k]!, indents[k]!));
  return { bar, body, overlap: item.overlap };
}

function differenceElement(netDiff: NetDiff, item: DifferenceItem, names: SideNames, presentation: Presentation): HTMLElement {
  const difference = element('div', `diff-difference ${item.difference.kind}`);
  difference.setAttribute('role', 'group');
  difference.setAttribute('aria-label', describeDifference(netDiff, item.index, names));
  appendSlices(difference, item.rows.length, (k) => presentation.rows.row(item.rows[k]!));
  presentation.decorate?.(difference);
  return difference;
}

function foldElements(item: UnchangedItem, names: SideNames, rows: RowBuilder): Fold {
  const bar = element('button', 'diff-fold');
  bar.type = 'button';
  bar.textContent = foldLabel(item, names);
  const body = element('div', 'diff-fold-body');
  body.hidden = 'until-found';
  appendSlices(body, item.length, (k) => rows.unchanged(item, k));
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

/**
 * Un côté du diff net affiché : ses lignes, leurs jetons de coloration, l'indentation de chacune pour ses
 * guides, et, une fois le document construit, la cellule de code de chaque ligne affichée et les mots
 * changés de chaque ligne appariée.
 */
export interface Side {
  readonly lines: readonly string[];
  readonly tokens: SourceTokens;
  readonly indents: Uint8Array;
  /** Par ligne : sa cellule de code. En vue unifiée, une ligne inchangée de la base n'en a pas : l'Après la montre. */
  readonly cells: (Element | undefined)[];
  readonly wordMarks: Map<number, WordMarks>;
}

/** Un côté, avant la construction du document : ses cellules restent à poser. */
function side(lines: readonly string[], tokens: SourceTokens): Side {
  return { lines, tokens, indents: indentations(lines), cells: new Array(lines.length), wordMarks: new Map() };
}

/**
 * Fabrique les rangées d'une vue en clonant un modèle, plus rapide qu'un createElement par cellule. Le
 * modèle a une cellule par classe de `cells`. Une ligne de bandeau s'écrit, barrée, dans sa première
 * cellule de code ; ses autres cellules de code restent des lignes de remplissage.
 */
export abstract class RowBuilder {
  readonly base: Side;
  readonly after: Side;
  protected readonly marks: OverlapMarks;
  readonly #template: HTMLElement;

  constructor({ reconstructedBase, after, tokens }: NetDiff, marks: OverlapMarks, cells: readonly string[]) {
    this.base = side(reconstructedBase, tokens.reconstructedBase);
    this.after = side(after, tokens.after);
    this.marks = marks;
    this.#template = element('div', 'diff-row');
    this.#template.append(...cells.map((className) => element('span', className)));
  }

  /** La rangée `k` d'une zone inchangée. */
  abstract unchanged(item: UnchangedItem, k: number): HTMLElement;

  /** Une rangée d'une différence. */
  abstract row(row: Row): HTMLElement;

  /** Une ligne d'un bandeau, d'indentation `indent` : barrée, sans numéro, avec ses guides. */
  struck(line: string, indent: number): HTMLElement {
    const row = this.clone();
    let first = true;
    for (const cell of row.children as HTMLCollectionOf<HTMLElement>) {
      if (!cell.classList.contains('code')) continue;
      if (first) {
        cell.classList.add('struck');
        cell.textContent = visibleColumns(line);
        setIndent(cell, indent);
        first = false;
      } else {
        cell.classList.add('filler');
      }
    }
    return row;
  }

  /** Une rangée neuve, clonée du modèle. */
  protected clone(): HTMLElement {
    return this.#template.cloneNode(true) as HTMLElement;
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

/** Le numéro et le code coloré d'une ligne d'un côté, avec ses mots changés et ses guides, ou une ligne de remplissage. */
export function fill(number: Element, code: HTMLElement, side: Side, index: number | null, marks?: WordMarks): void {
  if (index === null) {
    code.classList.add('filler');
    return;
  }
  // Le numéro est affiché par CSS (attr()), comme sur GitHub : Ctrl+F ne le trouve pas, et ne déplie
  // donc pas une zone repliée parce qu'un numéro de ligne y ressemble au texte cherché.
  number.setAttribute('data-line', String(index + 1));
  fillCode(code, side.lines[index]!, side.tokens, index, marks);
  setIndent(code, side.indents[index]!);
  side.cells[index] = code;
  if (marks) side.wordMarks.set(index, marks);
}

/**
 * Redessine le code de la ligne `index` d'un côté, s'il est affiché, avec les occurrences `occurrences` d'une
 * mise en évidence. Ses guides, posés sur la cellule, restent.
 */
export function redraw(side: Side, index: number, occurrences?: readonly TextRange[]): void {
  const cell = side.cells[index];
  if (!cell) return;
  cell.replaceChildren();
  fillCode(cell, side.lines[index]!, side.tokens, index, side.wordMarks.get(index), occurrences);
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
