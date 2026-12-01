// Module « affichage du diff » : TypeScript pur sur le DOM. Svelte ne fait que lui confier un
// conteneur, par {@attach}, et lui transmettre les commandes de la barre d'outils.
//
// mountDiffView construit tout le document d'un coup, zones repliées et bandeaux compris (ils restent
// dans le DOM pour que Ctrl+F les trouve), puis gère la sélection, le repli, les bandeaux, le passage
// d'une vue à l'autre et la navigation, au clavier ou par le ruban de repères. Dans le conteneur :
//   div.diff-view
//     div.diff-scroller        la zone qui défile, avec le document de la vue affichée
//     nav.diff-ribbon          le ruban de repères, juste à droite de l'ascenseur
//
// La sélection est une différence, un chevauchement, ou les deux : sélectionner un chevauchement situé
// dans une différence sélectionne aussi la différence (spec, story 63).
//
// Une seule mise en évidence est active à la fois (highlight.ts) : celle du mot cliqué, ou celle qu'une
// autre source lui confie par `highlight()`. Elle reste au défilement, à la navigation, à « Tout déplier »
// et au passage d'une vue à l'autre ; un clic hors de tout mot ou Échap l'efface.
//
// Une sélection de texte dans une seule cellule de code, sur une ligne, de 2 à 200 caractères et pas faite
// que de blancs, met en évidence, après un court délai, toutes les occurrences de son texte (spec, stories
// 68 à 73). Elle remplace la mise en évidence du clic tant qu'elle est active : une sélection vide, ou qui
// ne déclenche plus rien, rend la main à celle du clic, qui revient. Redessiner les lignes d'une mise en
// évidence, ou passer d'une vue à l'autre, garde la sélection sur les mêmes caractères. Le double-clic
// sélectionne le mot COBOL entier, tirets et marqueurs compris, et non le mot du navigateur.
//
// F7 et ⇧F7 passent d'une occurrence à l'autre de la mise en évidence affichée, par la navigation des
// différences, depuis le mot cliqué ou le texte sélectionné.

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems, overlapPlaces, type DisplayItem, type ViewKind } from './display-items';
import { characterAt, countedRank, domPoint, drawSearch, placeSearch, textOffset, type PlacedOccurrences } from './highlight';
import { visibleRange } from './columns';
import { applyIndentGuides, DEFAULT_INDENT_GUIDES, type IndentGuides } from './indent-guides';
import type { Place } from './layout';
import { step, type Screen } from './navigation';
import { TextIndex, WordIndex, wordAround, type Occurrence, type Search, type SideKind } from './occurrences';
import { Ribbon, type OccurrenceLane } from './ribbon';
import { shortcut, type Target } from './shortcuts';
import { element, ROW_HEIGHT, type RenderedDiff } from './document';
import { renderSideBySide } from './side-by-side';
import {
  markerTitle,
  NET_DIFF_SIDE_NAMES,
  occurrenceMarkerTitle,
  overlapMarkerTitle,
  type HighlightSummary,
  type Selection,
  type SideNames,
} from './texts';
import { renderUnified } from './unified';

export type { ViewKind } from './display-items';
export type { Occurrence, Search } from './occurrences';
export type { HighlightSummary, Selection, SideNames } from './texts';
export { LAST_COLUMN, ZONE_A } from './columns';
export { DEFAULT_INDENT_GUIDES, type IndentGuides } from './indent-guides';
export type { Target } from './shortcuts';

export interface DiffViewOptions {
  /** La vue affichée : côte à côte par défaut. */
  readonly viewKind?: ViewKind;
  /** Zones inchangées toutes dépliées dès l'affichage (« Tout déplier »). */
  readonly expanded?: boolean;
  /** Appelé à chaque changement de sélection. */
  readonly onSelect?: (selection: Selection) => void;
  /** Un avis passager à montrer au relecteur, par exemple quand la navigation fait le tour. */
  readonly onNotice?: (message: string) => void;
  /** Le nom des deux côtés dans les textes : la base et l'Après du diff net par défaut. */
  readonly sideNames?: SideNames;
  /**
   * Appelé à chaque changement de la mise en évidence ou de son compte, avec ce qu'en dit la ligne d'état
   * (null : plus rien). Sans lui, un clic sur un mot ne met rien en évidence (diff d'un écart tiers).
   */
  readonly onHighlight?: (summary: HighlightSummary | null) => void;
  /** Le réglage des guides d'indentation : départ 12 et pas 3 par défaut ; null, aucun guide. */
  readonly indentGuides?: IndentGuides | null;
}

export interface DiffView {
  readonly selection: Selection;
  /** Sélectionne une différence, par rang, ou rien (null). */
  select(difference: number | null): void;
  /** Sélectionne un chevauchement, par rang, et la différence où il se trouve. */
  selectOverlap(overlap: number): void;
  /**
   * Passe à la différence, ou au chevauchement, suivant (1) ou précédent (-1) et le fait défiler à l'écran :
   * la navigation des raccourcis, avec leur bouclage et leurs avis, pour les boutons de la barre d'outils.
   */
  navigate(target: Target, direction: 1 | -1): void;
  /** Déplie toutes les zones inchangées, ou les replie toutes, y compris celles dépliées à la main. */
  setExpanded(expanded: boolean): void;
  /** Passe dans l'autre vue, en gardant la sélection, les zones dépliées, les bandeaux ouverts et la ligne en haut de l'écran. */
  setViewKind(viewKind: ViewKind): void;
  /**
   * Met en évidence les occurrences d'une recherche, à la place de la mise en évidence active ; null l'efface.
   * Comme celle d'un clic, une sélection de texte la remplace tant qu'elle est active.
   */
  highlight(search: Search | null): void;
  /**
   * Les occurrences de la mise en évidence active que compte la ligne d'état, dans l'ordre du document de la
   * vue affichée : une ligne inchangée y compte une fois. Vide sans mise en évidence.
   */
  readonly occurrences: readonly Occurrence[];
  /**
   * Amène au milieu de l'écran l'occurrence de rang `index` de `occurrences`, en dépliant au besoin sa zone
   * repliée. F7 et ⇧F7 repartent d'elle.
   */
  revealOccurrence(index: number): void;
  /** Change le réglage des guides d'indentation (null : aucun guide) : ils se redessinent, sans reconstruire le diff. */
  setIndentGuides(guides: IndentGuides | null): void;
  destroy(): void;
}

/** Rien de sélectionné. */
const NOTHING: Selection = { difference: null, overlap: null };

/** La place qu'occupe le losange d'un chevauchement dans le ruban : un carré de 5 px tourné de 45°. */
const DIAMOND_SIZE = 7;

/** Le court délai après lequel une sélection de texte met ses occurrences en évidence, en millisecondes, comme dans VS Code. */
const SELECTION_DELAY = 300;

/** Les bornes, en caractères, d'une sélection qui déclenche la recherche de son texte. */
const SELECTION_LENGTH = { min: 2, max: 200 };

/** La ligne que montre une cellule de code : son côté, et son rang. */
interface ShownLine {
  readonly side: SideKind;
  readonly line: number;
}

/**
 * Un bout de la sélection de texte, dans une cellule de code : la cellule, la ligne qu'elle montre (null pour
 * une ligne de bandeau), et le rang du bout dans son texte.
 */
interface CellPoint {
  readonly cell: Element;
  readonly line: ShownLine | null;
  readonly offset: number;
}

const RENDERERS: Record<ViewKind, (netDiff: NetDiff, items: readonly DisplayItem[], names: SideNames) => RenderedDiff> = {
  'side-by-side': renderSideBySide,
  unified: renderUnified,
};

/** Le document d'une vue, ses éléments affichés, et la place de chaque chevauchement dans ces éléments. */
function render(
  netDiff: NetDiff,
  viewKind: ViewKind,
  names: SideNames,
): RenderedDiff & { readonly items: readonly DisplayItem[]; readonly places: readonly Place[] } {
  const items = displayItems(netDiff, viewKind);
  return { ...RENDERERS[viewKind](netDiff, items, names), items, places: overlapPlaces(netDiff, items) };
}

export function mountDiffView(container: HTMLElement, netDiff: NetDiff, options: DiffViewOptions = {}): DiffView {
  let viewKind = options.viewKind ?? 'side-by-side';
  const names = options.sideNames ?? NET_DIFF_SIDE_NAMES;
  let { root, differences, folds, banners, overlaps, layout, sides, items, places } = render(netDiff, viewKind, names);
  const scroller = element('div', 'diff-scroller');
  scroller.append(root);
  // Les repères des différences, puis les losanges des chevauchements.
  const differenceCount = netDiff.differences.length;
  const ribbon = new Ribbon(
    [
      ...netDiff.differences.map(({ kind }, index) => ({ className: kind, title: markerTitle(netDiff, index, names) })),
      ...netDiff.overlaps.map((_, index) => ({ className: 'overlap', title: overlapMarkerTitle(netDiff, index), size: DIAMOND_SIZE })),
    ],
    (index) => (index < differenceCount ? pick(index) : pickOverlap(index - differenceCount)),
    (fraction) => jump(fraction),
    (index) => view.revealOccurrence(index),
  );
  const frame = element('div', 'diff-view');
  frame.append(scroller, ribbon.element);
  // Sur le cadre, qui reste le même d'une vue à l'autre : les cellules de code des deux vues en héritent.
  applyIndentGuides(frame, options.indentGuides === undefined ? DEFAULT_INDENT_GUIDES : options.indentGuides);
  let rankOf = new Map<Element, number>();
  let foldOf = new Map<Element, number>();
  let bannerOf = new Map<Element, number>();
  let overlapOf = new Map<Element, number>();
  /** Le rang, parmi les zones repliables, de chaque élément affiché qui en est une. */
  let foldOfItem = new Map<number, number>();
  const indexElements = () => {
    rankOf = new Map(differences.map((element, rank) => [element, rank]));
    foldOfItem = new Map();
    items.forEach((item, index) => item.kind === 'unchanged' && item.folded && foldOfItem.set(index, foldOfItem.size));
    foldOf = new Map(folds.flatMap((fold, index) => [[fold.bar, index] as const, [fold.body, index] as const]));
    bannerOf = new Map(banners.flatMap((banner, index) => [[banner.bar, index] as const, [banner.body, index] as const]));
    overlapOf = new Map(overlaps.flatMap(({ markers }, index) => markers.map((marker) => [marker, index] as const)));
  };
  indexElements();
  let selection = NOTHING;
  /** La hauteur de la piste de l'ascenseur : celle de la zone visible. */
  let track = 0;
  /** La mise en évidence affichée, et ses occurrences comptées, à leur place dans la vue affichée. */
  let shown: { readonly search: Search; readonly placed: PlacedOccurrences } | null = null;
  /** La mise en évidence du clic, ou celle confiée par `highlight()`. */
  let clicked: Search | null = null;
  /** La clé du mot cliqué dont les occurrences sont celles du clic. */
  let shownWord: string | null = null;
  /** La mise en évidence de la sélection de texte active, qui remplace celle du clic. */
  let selected: Search | null = null;
  /** Le texte de la dernière sélection examinée ; null pour une sélection vide ou qui ne déclenche rien. */
  let examined: string | null = null;
  /** L'attente du court délai d'une sélection. */
  let selectionTimer: ReturnType<typeof setTimeout> | undefined;
  /** L'index des mots de la source, construit au premier clic sur un mot, ou au premier double-clic. */
  let words: WordIndex | null = null;
  /** Le texte affiché de la source, préparé à la première sélection. */
  let texts: TextIndex | null = null;
  /**
   * L'occurrence d'où partent F7 et ⇧F7, par son rang dans les occurrences comptées de la mise en évidence
   * affichée : celle du mot cliqué ou du texte sélectionné, puis celle où ils ont mené. Null sans mise en
   * évidence, ou pour une mise en évidence venue d'ailleurs : ils partent alors de l'écran.
   */
  let currentOccurrence: number | null = null;
  /** Vrai quand F7 ou ⇧F7 a mené à l'occurrence `currentOccurrence` : la ligne d'état dit alors « 4 sur 12 ». */
  let reached = false;
  /** Ce que la ligne d'état dit de la mise en évidence, tel que transmis la dernière fois. */
  let reported = '';

  /** La rangée d'un chevauchement : celle de sa première ligne, ou de la barre de son bandeau. */
  const overlapRow = (index: number) => layout.rowOf(places[index]!);

  /**
   * Fait défiler la différence à l'écran : centrée, ou à 40 px du haut si elle est presque aussi haute
   * que la zone visible (comme dans le prototype d'affichage).
   */
  const reveal = (index: number) => {
    const top = layout.top(index) * ROW_HEIGHT;
    const height = layout.rows(index) * ROW_HEIGHT;
    scroller.scrollTop = height > track - 80 ? top - 40 : top + height / 2 - track / 2;
  };

  /** Centre la rangée d'un chevauchement à l'écran. */
  const revealOverlap = (index: number) => {
    scroller.scrollTop = (overlapRow(index) + 0.5) * ROW_HEIGHT - track / 2;
  };

  /** Amène au milieu de l'écran le point du document cliqué sur le ruban, comme la règle d'aperçu de VS Code. */
  const jump = (fraction: number) => {
    scroller.scrollTop = fraction * Math.max(layout.totalRows * ROW_HEIGHT, track) - track / 2;
  };

  /** Sélectionne une différence et la fait défiler à l'écran. */
  const pick = (index: number) => {
    view.select(index);
    reveal(index);
  };

  /** Sélectionne un chevauchement et le fait défiler à l'écran. */
  const pickOverlap = (index: number) => {
    view.selectOverlap(index);
    revealOverlap(index);
  };

  /** Les rangées visibles à l'écran. */
  const onScreen = (): Screen => ({ top: scroller.scrollTop / ROW_HEIGHT, bottom: (scroller.scrollTop + track) / ROW_HEIGHT });

  /**
   * Passe à la différence, ou au chevauchement, suivant ou précédent : depuis celui qui est sélectionné ;
   * sinon depuis l'autre cible sélectionnée (un chevauchement hors des différences, une différence) ;
   * sinon depuis l'écran. Ou à l'occurrence suivante ou précédente de la mise en évidence active.
   */
  const go = (target: Target, direction: 1 | -1) => {
    if (target === 'occurrence') return goToOccurrence(direction);
    const isOverlap = target === 'overlap';
    const count = isOverlap ? overlaps.length : differences.length;
    if (isOverlap && count === 0) return options.onNotice?.('Aucun chevauchement dans cette source.');
    const top = isOverlap ? overlapRow : (index: number) => layout.top(index);
    const current = isOverlap ? selection.overlap : selection.difference;
    const other = isOverlap
      ? selection.difference === null
        ? null
        : layout.top(selection.difference)
      : selection.overlap === null
        ? null
        : overlapRow(selection.overlap);
    const from: Screen = other === null ? onScreen() : { top: other, bottom: other };
    const next = step(count, top, current, direction, from);
    if (!next) return;
    if (next.wrapped) {
      const first = direction > 0;
      options.onNotice?.(
        isOverlap
          ? `Retour au ${first ? 'premier' : 'dernier'} chevauchement.`
          : `Retour à la ${first ? 'première' : 'dernière'} différence.`,
      );
    }
    if (isOverlap) pickOverlap(next.index);
    else pick(next.index);
  };

  /**
   * Passe à l'occurrence suivante ou précédente de la mise en évidence active, par la même navigation que
   * les différences, bouclage et avis compris : depuis l'occurrence courante, sinon depuis l'écran. Sans
   * mise en évidence, rien.
   */
  const goToOccurrence = (direction: 1 | -1) => {
    if (!shown) return;
    const { places } = shown.placed;
    const next = step(places.length, (index) => layout.rowOf(places[index]!), currentOccurrence, direction, onScreen());
    if (!next) return;
    if (next.wrapped) options.onNotice?.(`Retour à la ${direction > 0 ? 'première' : 'dernière'} occurrence.`);
    reached = true;
    view.revealOccurrence(next.index);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const command = shortcut(event);
    if (!command || !inFront()) return;
    // Rien de sélectionné : Échap garde son effet ordinaire, fermer la fenêtre où est le diff par exemple.
    // Sans mise en évidence, F7 aussi : la navigation au curseur de Chrome et d'Edge.
    const idle = command === 'deselect' ? selection.difference === null && selection.overlap === null : command.target === 'occurrence';
    if (idle && !shown) return;
    event.preventDefault();
    if (command === 'deselect') {
      // D'une seule pression : la différence et la mise en évidence, et la sélection de texte qui l'allume ou
      // allait l'allumer.
      clearTimeout(selectionTimer);
      if (selectionText() !== null) document.getSelection()!.removeAllRanges();
      examined = null;
      view.select(null);
      view.highlight(null);
    } else {
      go(command.target, command.direction);
    }
  };

  /** Le diff est au premier plan, et non derrière une fenêtre modale qui ne le contient pas. */
  const inFront = () => {
    for (const dialog of dialogs) if (dialog.matches(':modal') && !dialog.contains(frame)) return false;
    return true;
  };
  // Une collection vivante, que le navigateur garde en cache : pas de parcours du document (des centaines
  // de milliers d'éléments) à chaque touche, comme le ferait querySelector.
  const dialogs = document.getElementsByTagName('dialog');

  /** Recale le ruban sur ce qui est affiché, et le compte des occurrences repliées. */
  const placeMarkers = () => {
    ribbon.place(track, layout.totalRows * ROW_HEIGHT, (index) =>
      index < differenceCount
        ? { top: layout.top(index) * ROW_HEIGHT, height: layout.rows(index) * ROW_HEIGHT }
        : { top: overlapRow(index - differenceCount) * ROW_HEIGHT, height: ROW_HEIGHT },
    );
    report();
  };

  /** La voie des occurrences de la mise en évidence active, sur le ruban. */
  const lane = (): OccurrenceLane | null => {
    if (!shown) return null;
    const { search, placed } = shown;
    const total = placed.places.length;
    return {
      count: total,
      height: ROW_HEIGHT,
      top: (index) => layout.rowOf(placed.places[index]!) * ROW_HEIGHT,
      title: (first, last) => occurrenceMarkerTitle(search.label, first, last, total, placed.occurrences[first]!, names),
    };
  };

  /** Transmet ce que la ligne d'état dit de la mise en évidence, s'il a changé. */
  const report = () => {
    if (!options.onHighlight) return;
    const summary: HighlightSummary | null = shown && {
      label: shown.search.label,
      count: shown.placed.places.length,
      folded: shown.placed.places.reduce((folded, place) => folded + (layout.isCollapsed(place.item) ? 1 : 0), 0),
      position: reached ? currentOccurrence : null,
    };
    const key = summary ? `${summary.label}\n${summary.count}\n${summary.folded}\n${summary.position}` : '';
    if (key === reported) return;
    reported = key;
    options.onHighlight(summary);
  };

  /** La ligne que montre une cellule de code : son côté et son rang ; null pour une ligne de bandeau ou de remplissage. */
  const lineOf = (cell: Element): ShownLine | null => {
    for (const side of ['base', 'after'] as const) {
      const line = sides[side].cells.indexOf(cell);
      if (line >= 0) return { side, line };
    }
    return null;
  };

  /** La cellule qui montre une ligne : en vue unifiée, une ligne inchangée de la base est montrée par celle de l'Après. */
  const cellOf = ({ side, line }: ShownLine): Element | undefined => {
    const cell = sides[side].cells[line];
    if (cell || side === 'after') return cell;
    for (const item of items) {
      if (item.kind === 'unchanged' && item.base <= line && line < item.base + item.length) {
        return sides.after.cells[item.after + line - item.base];
      }
    }
    return undefined;
  };

  /** La cellule de code de ce diff qui contient un nœud, ou null. */
  const cellAround = (node: Node | null): Element | null => {
    const cell = (node instanceof Element ? node : (node?.parentElement ?? null))?.closest('.code') ?? null;
    return cell && scroller.contains(cell) ? cell : null;
  };

  /** Le bout de la sélection placé au point (`node`, `offset`) du DOM, s'il est dans une cellule de code. */
  const cellPoint = (node: Node | null, offset: number): CellPoint | null => {
    const cell = cellAround(node);
    return cell && { cell, line: lineOf(cell), offset: textOffset(cell, node!, offset) };
  };

  /**
   * Fait `change`, qui redessine des cellules de code ou tout le document, sans perdre la sélection de texte
   * qui y a un bout : elle se repose sur les mêmes caractères de la même ligne, dans la vue affichée.
   */
  const keepSelection = (change: () => void) => {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return change();
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    const anchor = cellPoint(anchorNode, anchorOffset);
    const focus = cellPoint(focusNode, focusOffset);
    if (!anchor && !focus) return change();
    change();
    const back = (point: CellPoint | null, node: Node, offset: number): [Node, number] | null => {
      if (!point) return node.isConnected ? [node, offset] : null;
      const cell = point.line ? cellOf(point.line) : point.cell.isConnected ? point.cell : undefined;
      return cell ? domPoint(cell, point.offset) : null;
    };
    const start = back(anchor, anchorNode!, anchorOffset);
    const end = back(focus, focusNode!, focusOffset);
    if (start && end) selection.setBaseAndExtent(...start, ...end);
  };

  /** Affiche une mise en évidence à la place de celle qui l'est, ou plus rien (null) : F7 part alors de l'écran. */
  const show = (search: Search | null) => {
    keepSelection(() => {
      if (shown) drawSearch(sides, shown.search, false);
      shown = search && { search, placed: placeSearch(items, search) };
      if (shown) drawSearch(sides, shown.search, true);
    });
    currentOccurrence = null;
    reached = false;
    ribbon.setOccurrences(lane());
    report();
  };

  /**
   * Le texte de la sélection, s'il déclenche une recherche : dans une seule cellule de code, de 2 à 200
   * caractères, pas fait que de blancs ; null sinon.
   */
  const selectionText = (): string | null => {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!cellAround(range.commonAncestorContainer)) return null;
    const text = range.toString();
    const length = Array.from(text).length;
    return length >= SELECTION_LENGTH.min && length <= SELECTION_LENGTH.max && /\S/.test(text) ? text : null;
  };

  /** Met en évidence le texte sélectionné, ou rend la main à la mise en évidence du clic si la sélection ne déclenche rien. */
  const examineSelection = () => {
    const text = selectionText();
    if (text === examined) return;
    examined = text;
    if (text === null) {
      if (!selected) return;
      selected = null;
      return show(clicked);
    }
    texts ??= new TextIndex(netDiff.reconstructedBase, netDiff.after);
    selected = texts.search(text);
    show(selected);
    currentOccurrence = selectedOccurrence();
  };

  /** Le rang, parmi les occurrences comptées de la mise en évidence affichée, de celle où commence la sélection de texte. */
  const selectedOccurrence = (): number | null => {
    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const start = range && cellPoint(range.startContainer, range.startOffset);
    if (!shown || !start?.line) return null;
    const { side, line } = start.line;
    const at = visibleRange(sides[side].lines[line]!).start + start.offset;
    const occurrence = shown.search[side].find((other) => other.line === line && other.start <= at && at < other.end);
    return occurrence ? countedRank(items, shown.search, shown.placed, occurrence) : null;
  };

  const onSelectionChange = () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(examineSelection, SELECTION_DELAY);
  };

  /**
   * Met en évidence les occurrences du mot cliqué, ou efface la mise en évidence si le clic ne tombe sur
   * aucun mot. Une sélection de texte faite à la souris n'est pas un clic sur un mot. F7 et ⇧F7 partent
   * ensuite du mot cliqué, même s'il était déjà en évidence.
   */
  const clickWord = (event: MouseEvent) => {
    if (document.getSelection()?.isCollapsed === false) return;
    const cell = (event.target as Element).closest('.code');
    const shownLine = cell && lineOf(cell);
    const character = shownLine && characterAt(cell!, event.clientX, event.clientY);
    const word =
      shownLine && character !== null
        ? wordIndex().wordAt(shownLine.side, shownLine.line, visibleRange(sides[shownLine.side].lines[shownLine.line]!).start + character)
        : null;
    if (!word) return view.highlight(null);
    if (word.key !== shownWord) {
      view.highlight(wordIndex().search(word.key));
      shownWord = word.key;
    } else if (selected) {
      // Le clic a vidé la sélection : le mot cliqué reprend la main.
      selected = null;
      show(clicked);
    }
    const { side, line } = shownLine!;
    currentOccurrence = countedRank(items, shown!.search, shown!.placed, { side, line, start: word.start, end: word.end });
    // La ligne d'état redonne le compte, jusqu'au prochain F7.
    reached = false;
    report();
  };

  /** L'index des mots de la source, construit au premier besoin. */
  const wordIndex = () =>
    (words ??= new WordIndex(
      { lines: netDiff.reconstructedBase, tokens: netDiff.tokens.reconstructedBase },
      { lines: netDiff.after, tokens: netDiff.tokens.after },
    ));

  /**
   * Au double-clic dans une cellule de code, sélectionne le mot COBOL entier, tirets et marqueurs compris,
   * au lieu du mot du navigateur, qui s'arrête aux tirets : le mot d'un clic (une variable hôte sans son
   * deux-points), ou, hors des mots (un littéral, un commentaire), la suite de lettres, de chiffres et de
   * tirets autour du caractère double-cliqué.
   */
  const selectWord = (event: MouseEvent) => {
    const cell = cellAround(event.target as Node);
    const character = cell && characterAt(cell, event.clientX, event.clientY);
    if (!cell || character === null) return;
    const shownLine = lineOf(cell);
    const first = shownLine ? visibleRange(sides[shownLine.side].lines[shownLine.line]!).start : 0;
    const word = shownLine && wordIndex().wordAt(shownLine.side, shownLine.line, first + character);
    const range = word ? { start: word.start - first, end: word.end - first } : wordAround(cell.textContent ?? '', character);
    if (range) document.getSelection()?.setBaseAndExtent(...domPoint(cell, range.start), ...domPoint(cell, range.end));
  };

  // Un seul recalage pour tous les replis d'une même action (« Tout déplier »), avant la peinture suivante.
  let placing = false;
  const layoutChanged = () => {
    if (placing) return;
    placing = true;
    queueMicrotask(() => {
      placing = false;
      placeMarkers();
    });
  };

  /** Avec l'ouverture des bandeaux, le seul endroit où ce qui est affiché change de hauteur, hors du passage d'une vue à l'autre. */
  const setFolded = (index: number, folded: boolean) => {
    const { bar, body } = folds[index]!;
    bar.hidden = !folded;
    body.hidden = folded ? 'until-found' : false;
    layout.setFolded(index, folded);
    layoutChanged();
  };

  /** Ouvre ou ferme un bandeau : ouvert, il montre ses lignes, barrées côté base. */
  const setOpen = (index: number, open: boolean) => {
    const { bar, body } = banners[index]!;
    bar.setAttribute('aria-expanded', String(open));
    body.hidden = open ? false : 'until-found';
    layout.setOpen(index, open);
    layoutChanged();
  };
  const isOpen = (index: number) => banners[index]!.bar.getAttribute('aria-expanded') === 'true';

  const markDifference = (index: number, selected: boolean) => {
    differences[index]!.classList.toggle('selected', selected);
    if (selected) differences[index]!.setAttribute('aria-current', 'true');
    else differences[index]!.removeAttribute('aria-current');
  };

  const markOverlap = (index: number, selected: boolean) => {
    const { markers, cells } = overlaps[index]!;
    for (const marker of markers) {
      marker.classList.toggle('selected', selected);
      if (selected) marker.setAttribute('aria-current', 'true');
      else marker.removeAttribute('aria-current');
    }
    for (const cell of cells) cell.classList.toggle('overlap-selected', selected);
  };

  /** Pose ou retire, dans le document et sur le ruban, les marques de la sélection. */
  const mark = ({ difference, overlap }: Selection, selected: boolean) => {
    if (difference !== null) {
      markDifference(difference, selected);
      ribbon.setSelected(difference, selected);
    }
    if (overlap !== null) {
      markOverlap(overlap, selected);
      ribbon.setSelected(differenceCount + overlap, selected);
    }
  };

  const setSelection = (next: Selection) => {
    if (next.difference === selection.difference && next.overlap === selection.overlap) return;
    mark(selection, false);
    selection = next;
    mark(selection, true);
    options.onSelect?.(selection);
  };

  const view: DiffView = {
    get selection() {
      return selection;
    },
    select(difference) {
      setSelection({ difference, overlap: null });
    },
    selectOverlap(overlap) {
      setSelection({ difference: netDiff.overlaps[overlap]!.difference, overlap });
    },
    navigate: go,
    setExpanded(expanded) {
      folds.forEach((_, index) => setFolded(index, !expanded));
    },
    get occurrences() {
      return shown?.placed.occurrences ?? [];
    },
    highlight(search) {
      clicked = search;
      shownWord = null;
      selected = null;
      show(search);
    },
    revealOccurrence(index) {
      const place = shown?.placed.places[index];
      if (!place) return;
      if (layout.isCollapsed(place.item)) setFolded(foldOfItem.get(place.item)!, false);
      scroller.scrollTop = (layout.rowOf(place) + 0.5) * ROW_HEIGHT - track / 2;
      currentOccurrence = index;
      report();
    },
    setViewKind(next) {
      if (next === viewKind) return;
      // Les zones inchangées et les bandeaux sont les mêmes dans les deux vues : seules les différences changent de hauteur.
      const unfolded = folds.map(({ bar }) => bar.hidden);
      const open = banners.map((_, index) => isOpen(index));
      const top = layout.locate(scroller.scrollTop / ROW_HEIGHT);
      viewKind = next;
      hover(null);
      hoverWord(null);
      keepSelection(() => {
        ({ root, differences, folds, banners, overlaps, layout, sides, items, places } = render(netDiff, viewKind, names));
        indexElements();
        scroller.replaceChildren(root);
        unfolded.forEach((isUnfolded, index) => isUnfolded && setFolded(index, false));
        open.forEach((isOpened, index) => isOpened && setOpen(index, true));
        if (shown) drawSearch(sides, shown.search, true);
      });
      if (selection.difference !== null) markDifference(selection.difference, true);
      if (selection.overlap !== null) markOverlap(selection.overlap, true);
      if (shown) {
        // Les mêmes occurrences comptées, parfois dans un autre ordre au sein d'une différence : F7 repart de la même.
        const from = currentOccurrence === null ? undefined : shown.placed.occurrences[currentOccurrence];
        shown = { search: shown.search, placed: placeSearch(items, shown.search) };
        currentOccurrence = from ? shown.placed.occurrences.indexOf(from) : null;
        ribbon.setOccurrences(lane());
      }
      scroller.scrollTop = layout.rowOf(top) * ROW_HEIGHT;
      placeMarkers();
    },
    setIndentGuides(guides) {
      applyIndentGuides(frame, guides);
    },
    destroy() {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('selectionchange', onSelectionChange);
      clearTimeout(selectionTimer);
      resize.disconnect();
      frame.remove();
    },
  };

  // La différence survolée dans le document : son repère s'encadre finement.
  let hovered: number | null = null;
  function hover(target: Element | null) {
    const difference = target?.closest('.diff-difference');
    const rank = difference ? rankOf.get(difference)! : null;
    if (rank === hovered) return;
    if (hovered !== null) ribbon.setHovered(hovered, false);
    hovered = rank;
    if (hovered !== null) ribbon.setHovered(hovered, true);
  }
  // Le mot changé survolé s'encadre, avec son vis-à-vis de l'autre ligne de sa paire : même paire, même groupe.
  let hoveredWord: HTMLElement | null = null;
  let framedWords: Element[] = [];
  function hoverWord(target: Element | null) {
    const word = target?.closest<HTMLElement>('del, ins') ?? null;
    if (word === hoveredWord) return;
    for (const framed of framedWords) framed.classList.remove('hovered');
    hoveredWord = word;
    const counterparts = `[data-pair="${word?.dataset.pair}"][data-group="${word?.dataset.group}"]`;
    framedWords = word ? [...word.closest('.diff-difference')!.querySelectorAll(counterparts)] : [];
    for (const framed of framedWords) framed.classList.add('hovered');
  }

  // Sur la zone qui défile plutôt que sur le document : elle reste la même d'une vue à l'autre.
  scroller.addEventListener('mouseover', (event) => {
    hover(event.target as Element);
    hoverWord(event.target as Element);
  });
  scroller.addEventListener('mouseleave', () => {
    hover(null);
    hoverWord(null);
  });

  scroller.addEventListener('click', (event) => {
    const target = event.target as Element;
    const bar = target.closest('.diff-fold');
    if (bar) return setFolded(foldOf.get(bar)!, false);
    const bannerBar = target.closest('.diff-banner-bar');
    if (bannerBar) {
      const index = bannerOf.get(bannerBar)!;
      setOpen(index, !isOpen(index));
      return view.selectOverlap(banners[index]!.overlap);
    }
    const marker = target.closest('.diff-overlap-marker');
    if (marker) return view.selectOverlap(overlapOf.get(marker)!);
    // Avant la mise en évidence, qui redessine la ligne cliquée et en retire l'élément cliqué.
    const difference = target.closest('.diff-difference');
    if (options.onHighlight) clickWord(event);
    if (difference) view.select(rankOf.get(difference)!);
  });
  scroller.addEventListener('dblclick', (event) => {
    if (options.onHighlight) selectWord(event);
  });
  // Ctrl+F a trouvé du texte dans une zone repliée, ou dans un bandeau fermé : le navigateur le montre.
  scroller.addEventListener('beforematch', (event) => {
    const fold = foldOf.get(event.target as Element);
    if (fold !== undefined) return setFolded(fold, false);
    const banner = bannerOf.get(event.target as Element);
    if (banner !== undefined) setOpen(banner, true);
  });
  // La piste de l'ascenseur change avec la fenêtre, et quand un ascenseur horizontal apparaît.
  const resize = new ResizeObserver(() => {
    track = scroller.clientHeight;
    placeMarkers();
  });
  resize.observe(scroller);
  document.addEventListener('keydown', onKeyDown);
  // Sans ligne d'état pour la dire, une sélection ne met rien en évidence (diff d'un écart tiers).
  if (options.onHighlight) document.addEventListener('selectionchange', onSelectionChange);

  if (options.expanded) view.setExpanded(true);
  container.replaceChildren(frame);
  return view;
}
