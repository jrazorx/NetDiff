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
// La mise en évidence au clic, à la sélection de texte et au double-clic, et F7 / ⇧F7 qui la parcourent,
// ont leur propre état (highlighter.ts) : la vue ne fait que leur transmettre les gestes du relecteur.
// Passer d'une vue à l'autre garde la sélection de texte sur les mêmes caractères (code-cells.ts).

import { otherSide, placeOn, type NetDiff, type SideKind } from '../engine';
import './diff-view.css';
import { CodeCells } from './code-cells';
import { displayItems, linePlace, overlapPlaces, sideLines, type DisplayItem, type SideLines, type ViewKind } from './display-items';
import { element, ROW_HEIGHT, type RenderedDiff } from './document';
import { Highlighter } from './highlighter';
import { applyIndentGuides, DEFAULT_INDENT_GUIDES, type IndentGuides } from './indent-guides';
import type { Place } from './layout';
import { step, type Screen } from './navigation';
import { Ribbon } from './ribbon';
import { shortcut, type Target } from './shortcuts';
import { renderSideBySide } from './side-by-side';
import { markerTitle, NET_DIFF_SIDE_NAMES, overlapMarkerTitle, type HighlightSummary, type Selection, type SideNames } from './texts';
import { renderUnified } from './unified';

export type { SideLines, ViewKind } from './display-items';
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
   * (null : plus rien). Sans lui, pas de mise en évidence, ni au clic ni à la sélection (diff d'un écart tiers).
   */
  readonly onHighlight?: (summary: HighlightSummary | null) => void;
  /** Le réglage des guides d'indentation : départ 12 et pas 3 par défaut ; null, aucun guide. */
  readonly indentGuides?: IndentGuides | null;
  /**
   * Appelé à chaque ligne désignée par un geste du relecteur : un clic dans le code, ou sur une case vide ; la
   * différence ou le chevauchement qu'il sélectionne par la navigation (N/P, C/⇧C, le ruban, un repère, la barre
   * d'un bandeau, un clic dans une différence hors de son code, sur le numéro d'une ligne) ; l'occurrence atteinte
   * par F7 ou le ruban ; la ligne d'un saut (`showLine`). Sans lui, rien n'est signalé (diff d'un écart tiers).
   */
  readonly onDesignate?: (designation: Designation) => void;
}

/**
 * Une ligne désignée par un geste du relecteur, de chaque côté : la ligne elle-même ; de l'autre côté, sa ligne
 * correspondante, ou la ligne juste au-dessus de l'endroit où elle manque (`sideLines`). Pour une case vide, la
 * ligne juste au-dessus de l'endroit où manquent les lignes de son côté, et la ligne en face d'elle. Pour une
 * différence ou un chevauchement sélectionné par la navigation, sa place de chaque côté (`placeOn`).
 */
export interface Designation extends SideLines {
  /**
   * Le côté que le geste choisit : celui de la ligne ou de la case vide cliquée. Null quand le geste garde le côté
   * en cours : un clic sur une ligne inchangée en vue unifiée, qui est des deux côtés.
   */
  readonly chosenSide: SideKind | null;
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
  /** Change le réglage des guides d'indentation (null : aucun guide) : ils se redessinent, sans reconstruire le diff. */
  setIndentGuides(guides: IndentGuides | null): void;
  /**
   * Amène la ligne `line` du côté `side` à 40 px du haut de la zone visible, ou aussi près que possible en fin de
   * document, en dépliant la zone repliée qui la cache, et l'encadre brièvement. La sélection et la mise en
   * évidence des occurrences restent ce qu'elles sont. Le saut vers un nœud de l'outline : il désigne la ligne,
   * de chaque côté, sans choisir le côté.
   */
  showLine(side: SideKind, line: number): void;
  destroy(): void;
}

/** Rien de sélectionné. */
const NOTHING: Selection = { difference: null, overlap: null };

/**
 * L'endroit de la sélection, de chaque côté : la place de son chevauchement, sinon celle de sa différence
 * (`placeOn`) ; null quand rien n'est sélectionné.
 */
export function selectedLines(netDiff: NetDiff, { difference, overlap }: Selection): SideLines | null {
  const target = overlap !== null ? { overlap } : difference !== null ? { difference } : null;
  return target && { base: placeOn(netDiff, 'base', target), after: placeOn(netDiff, 'after', target) };
}

/** La place qu'occupe le losange d'un chevauchement dans le ruban : un carré de 5 px tourné de 45°. */
const DIAMOND_SIZE = 7;

/** L'écart, en pixels, entre le haut de la zone visible et ce qu'on amène en haut de l'écran. */
const TOP_MARGIN = 40;

/** Le temps, en millisecondes, que reste encadrée une ligne amenée à l'écran par `showLine`. */
const FRAME_DURATION = 1500;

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
    (index) => highlighter?.reveal(index),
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
  const cells = new CodeCells(scroller, () => ({ sides, items }));
  const onHighlight = options.onHighlight;
  // Sans ligne d'état pour la dire (diff d'un écart tiers), pas de mise en évidence.
  const highlighter = onHighlight
    ? new Highlighter(netDiff, {
        document: () => ({ sides, items, layout }),
        cells,
        ribbon,
        names,
        screen: () => onScreen(),
        center: (row) => center(row),
        unfold: (item) => setFolded(foldOfItem.get(item)!, false),
        notice: (message) => options.onNotice?.(message),
        reached: (side, line) => designateLine(side, line),
        report: onHighlight,
      })
    : null;

  /** La rangée d'un chevauchement : celle de sa première ligne, ou de la barre de son bandeau. */
  const overlapRow = (index: number) => layout.rowOf(places[index]!);

  /**
   * Fait défiler la différence à l'écran : centrée, ou à 40 px du haut si elle est presque aussi haute
   * que la zone visible (comme dans le prototype d'affichage).
   */
  const reveal = (index: number) => {
    const top = layout.top(index) * ROW_HEIGHT;
    const height = layout.rows(index) * ROW_HEIGHT;
    scroller.scrollTop = height > track - 80 ? top - TOP_MARGIN : top + height / 2 - track / 2;
  };

  /** Amène une rangée au milieu de l'écran. */
  const center = (row: number) => {
    scroller.scrollTop = (row + 0.5) * ROW_HEIGHT - track / 2;
  };

  /** Amène au milieu de l'écran le point du document cliqué sur le ruban, comme la règle d'aperçu de VS Code. */
  const jump = (fraction: number) => {
    scroller.scrollTop = fraction * Math.max(layout.totalRows * ROW_HEIGHT, track) - track / 2;
  };

  /**
   * Signale l'endroit de la sélection que vient de faire la navigation, sans choisir le côté. Même quand elle
   * n'a pas changé (N qui retombe sur la seule différence) : le relecteur a pu cliquer ailleurs entre-temps.
   */
  const designateSelection = () => {
    const lines = options.onDesignate && selectedLines(netDiff, selection);
    if (lines) options.onDesignate!({ ...lines, chosenSide: null });
  };

  /**
   * Signale une ligne amenée à l'écran par la navigation (l'occurrence atteinte par F7, l'en-tête d'un saut), sans
   * choisir le côté : de l'autre côté, sa ligne correspondante, ou la ligne juste au-dessus de l'endroit où elle manque.
   */
  const designateLine = (side: SideKind, line: number) => {
    const lines = options.onDesignate && sideLines(items, side, line);
    if (lines) options.onDesignate!({ ...lines, chosenSide: null });
  };

  /** Sélectionne une différence et la fait défiler à l'écran. */
  const pick = (index: number) => {
    view.select(index);
    reveal(index);
    designateSelection();
  };

  /** Sélectionne un chevauchement et centre sa rangée à l'écran. */
  const pickOverlap = (index: number) => {
    view.selectOverlap(index);
    center(overlapRow(index));
    designateSelection();
  };

  /** Les rangées visibles à l'écran. */
  const onScreen = (): Screen => ({ top: scroller.scrollTop / ROW_HEIGHT, bottom: (scroller.scrollTop + track) / ROW_HEIGHT });

  /**
   * Passe à la différence, ou au chevauchement, suivant ou précédent : depuis celui qui est sélectionné ;
   * sinon depuis l'autre cible sélectionnée (un chevauchement hors des différences, une différence) ;
   * sinon depuis l'écran. Ou à l'occurrence suivante ou précédente de la mise en évidence active.
   */
  const go = (target: Target, direction: 1 | -1) => {
    if (target === 'occurrence') return highlighter?.next(direction);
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

  const onKeyDown = (event: KeyboardEvent) => {
    const command = shortcut(event);
    if (!command || !inFront()) return;
    // Rien de sélectionné : Échap garde son effet ordinaire, fermer la fenêtre où est le diff par exemple.
    // Sans mise en évidence, F7 aussi : la navigation au curseur de Chrome et d'Edge.
    const idle = command === 'deselect' ? selection.difference === null && selection.overlap === null : command.target === 'occurrence';
    if (idle && !highlighter?.active) return;
    event.preventDefault();
    if (command === 'deselect') {
      // D'une seule pression : la différence et la mise en évidence, et la sélection de texte qui l'allume ou
      // allait l'allumer.
      highlighter?.clear();
      view.select(null);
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
    highlighter?.layoutChanged();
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

  // La cellule encadrée par le dernier saut, et l'attente qui lui retire son cadre.
  let framed: Element | null = null;
  let frameTimer: ReturnType<typeof setTimeout> | undefined;
  const unframe = () => {
    clearTimeout(frameTimer);
    framed?.classList.remove('framed');
    framed = null;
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
    setViewKind(next) {
      if (next === viewKind) return;
      // Les zones inchangées et les bandeaux sont les mêmes dans les deux vues : seules les différences changent de hauteur.
      const unfolded = folds.map(({ bar }) => bar.hidden);
      const open = banners.map((_, index) => isOpen(index));
      const top = layout.locate(scroller.scrollTop / ROW_HEIGHT);
      viewKind = next;
      hover(null);
      hoverWord(null);
      unframe();
      cells.keepSelection(() => {
        ({ root, differences, folds, banners, overlaps, layout, sides, items, places } = render(netDiff, viewKind, names));
        indexElements();
        scroller.replaceChildren(root);
        unfolded.forEach((isUnfolded, index) => isUnfolded && setFolded(index, false));
        open.forEach((isOpened, index) => isOpened && setOpen(index, true));
      });
      highlighter?.documentReplaced();
      if (selection.difference !== null) markDifference(selection.difference, true);
      if (selection.overlap !== null) markOverlap(selection.overlap, true);
      scroller.scrollTop = layout.rowOf(top) * ROW_HEIGHT;
      placeMarkers();
    },
    setIndentGuides(guides) {
      applyIndentGuides(frame, guides);
    },
    showLine(side, line) {
      const place = linePlace(items, side, line);
      if (!place) return;
      if (layout.isCollapsed(place.item)) setFolded(foldOfItem.get(place.item)!, false);
      // Le navigateur borne le défilement en fin de document : la ligne y vient aussi près que possible.
      scroller.scrollTop = layout.rowOf(place) * ROW_HEIGHT - TOP_MARGIN;
      unframe();
      framed = cells.cellOf({ side, line }) ?? null;
      framed?.classList.add('framed');
      frameTimer = setTimeout(unframe, FRAME_DURATION);
      designateLine(side, line);
    },
    destroy() {
      unframe();
      document.removeEventListener('keydown', onKeyDown);
      highlighter?.destroy();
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
      view.selectOverlap(banners[index]!.overlap);
      return designateSelection();
    }
    const marker = target.closest('.diff-overlap-marker');
    if (marker) {
      view.selectOverlap(overlapOf.get(marker)!);
      return designateSelection();
    }
    // Avant la mise en évidence, qui redessine la ligne cliquée et en retire l'élément cliqué.
    const difference = target.closest('.diff-difference');
    const designation = options.onDesignate && designationOf(target);
    highlighter?.click(event);
    if (difference) view.select(rankOf.get(difference)!);
    // Après la sélection : la ligne cliquée l'emporte sur la différence qui la contient. Hors du code (le numéro d'une
    // ligne), la différence sélectionnée désigne sa place, comme un clic sur son repère du ruban.
    if (designation) options.onDesignate!(designation);
    else if (difference) designateSelection();
  });

  /** La ligne que désigne un clic sur `target` : celle de sa cellule de code, ou la place de sa case vide ; null hors du code. */
  function designationOf(target: Element): Designation | null {
    const cell = cells.around(target);
    if (!cell) return null;
    if (cell.classList.contains('filler')) {
      // Une case vide, côte à côte : en face d'elle, la ligne de l'autre côté donne sa rangée. Celle d'un bandeau n'a
      // en face qu'une ligne barrée, d'aucun côté.
      const side: SideKind = cell.classList.contains('base') ? 'base' : 'after';
      const facing = cell.parentElement!.querySelector(`.code.${otherSide(side)}`);
      const line = facing && cells.lineOf(facing);
      const lines = line && sideLines(items, line.side, line.line);
      return lines ? { ...lines, chosenSide: side } : null;
    }
    // Une ligne de bandeau n'est d'aucun côté.
    const line = cells.lineOf(cell);
    if (!line) return null;
    // En vue unifiée, une ligne inchangée est des deux côtés : sa cellule n'a pas la classe d'un côté.
    return { ...sideLines(items, line.side, line.line)!, chosenSide: cell.classList.contains(line.side) ? line.side : null };
  }

  scroller.addEventListener('dblclick', (event) => highlighter?.doubleClick(event));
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

  if (options.expanded) view.setExpanded(true);
  container.replaceChildren(frame);
  return view;
}
