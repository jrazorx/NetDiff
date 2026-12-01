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

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems, overlapPlaces, type DisplayItem, type ViewKind } from './display-items';
import { applyIndentGuides, DEFAULT_INDENT_GUIDES, type IndentGuides } from './indent-guides';
import type { Place } from './layout';
import { step, type Screen } from './navigation';
import { Ribbon } from './ribbon';
import { shortcut, type Target } from './shortcuts';
import { element, ROW_HEIGHT, type RenderedDiff } from './document';
import { renderSideBySide } from './side-by-side';
import { markerTitle, NET_DIFF_SIDE_NAMES, overlapMarkerTitle, type Selection, type SideNames } from './texts';
import { renderUnified } from './unified';

export type { ViewKind } from './display-items';
export { DEFAULT_INDENT_GUIDES, type IndentGuides } from './indent-guides';
export type { Target } from './shortcuts';
export type { Selection, SideNames } from './texts';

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
  /** Change le réglage des guides d'indentation (null : aucun guide) : ils se redessinent, sans reconstruire le diff. */
  setIndentGuides(guides: IndentGuides | null): void;
  destroy(): void;
}

/** Rien de sélectionné. */
const NOTHING: Selection = { difference: null, overlap: null };

/** La place qu'occupe le losange d'un chevauchement dans le ruban : un carré de 5 px tourné de 45°. */
const DIAMOND_SIZE = 7;

const RENDERERS: Record<ViewKind, (netDiff: NetDiff, items: readonly DisplayItem[], names: SideNames) => RenderedDiff> = {
  'side-by-side': renderSideBySide,
  unified: renderUnified,
};

/** Le document d'une vue, et la place de chaque chevauchement dans ses éléments. */
function render(netDiff: NetDiff, viewKind: ViewKind, names: SideNames): RenderedDiff & { readonly places: readonly Place[] } {
  const items = displayItems(netDiff, viewKind);
  return { ...RENDERERS[viewKind](netDiff, items, names), places: overlapPlaces(netDiff, items) };
}

export function mountDiffView(container: HTMLElement, netDiff: NetDiff, options: DiffViewOptions = {}): DiffView {
  let viewKind = options.viewKind ?? 'side-by-side';
  const names = options.sideNames ?? NET_DIFF_SIDE_NAMES;
  let { root, differences, folds, banners, overlaps, layout, places } = render(netDiff, viewKind, names);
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
  );
  const frame = element('div', 'diff-view');
  frame.append(scroller, ribbon.element);
  // Sur le cadre, qui reste le même d'une vue à l'autre : les cellules de code des deux vues en héritent.
  applyIndentGuides(frame, options.indentGuides === undefined ? DEFAULT_INDENT_GUIDES : options.indentGuides);
  let rankOf = new Map<Element, number>();
  let foldOf = new Map<Element, number>();
  let bannerOf = new Map<Element, number>();
  let overlapOf = new Map<Element, number>();
  const indexElements = () => {
    rankOf = new Map(differences.map((element, rank) => [element, rank]));
    foldOf = new Map(folds.flatMap((fold, index) => [[fold.bar, index] as const, [fold.body, index] as const]));
    bannerOf = new Map(banners.flatMap((banner, index) => [[banner.bar, index] as const, [banner.body, index] as const]));
    overlapOf = new Map(overlaps.flatMap(({ markers }, index) => markers.map((marker) => [marker, index] as const)));
  };
  indexElements();
  let selection = NOTHING;
  /** La hauteur de la piste de l'ascenseur : celle de la zone visible. */
  let track = 0;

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

  /**
   * Passe à la différence, ou au chevauchement, suivant ou précédent : depuis celui qui est sélectionné ;
   * sinon depuis l'autre cible sélectionnée (un chevauchement hors des différences, une différence) ;
   * sinon depuis l'écran.
   */
  const go = (target: Target, direction: 1 | -1) => {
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
    const from: Screen =
      other === null
        ? { top: scroller.scrollTop / ROW_HEIGHT, bottom: (scroller.scrollTop + track) / ROW_HEIGHT }
        : { top: other, bottom: other };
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
    if (command === 'deselect' && selection.difference === null && selection.overlap === null) return;
    event.preventDefault();
    if (command === 'deselect') view.select(null);
    else go(command.target, command.direction);
  };

  /** Le diff est au premier plan, et non derrière une fenêtre modale qui ne le contient pas. */
  const inFront = () => {
    for (const dialog of dialogs) if (dialog.matches(':modal') && !dialog.contains(frame)) return false;
    return true;
  };
  // Une collection vivante, que le navigateur garde en cache : pas de parcours du document (des centaines
  // de milliers d'éléments) à chaque touche, comme le ferait querySelector.
  const dialogs = document.getElementsByTagName('dialog');

  /** Recale le ruban sur ce qui est affiché. */
  const placeMarkers = () =>
    ribbon.place(track, layout.totalRows * ROW_HEIGHT, (index) =>
      index < differenceCount
        ? { top: layout.top(index) * ROW_HEIGHT, height: layout.rows(index) * ROW_HEIGHT }
        : { top: overlapRow(index - differenceCount) * ROW_HEIGHT, height: ROW_HEIGHT },
    );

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
    setViewKind(next) {
      if (next === viewKind) return;
      // Les zones inchangées et les bandeaux sont les mêmes dans les deux vues : seules les différences changent de hauteur.
      const unfolded = folds.map(({ bar }) => bar.hidden);
      const open = banners.map((_, index) => isOpen(index));
      const top = layout.locate(scroller.scrollTop / ROW_HEIGHT);
      viewKind = next;
      hover(null);
      hoverWord(null);
      ({ root, differences, folds, banners, overlaps, layout, places } = render(netDiff, viewKind, names));
      indexElements();
      scroller.replaceChildren(root);
      unfolded.forEach((isUnfolded, index) => isUnfolded && setFolded(index, false));
      open.forEach((isOpened, index) => isOpened && setOpen(index, true));
      if (selection.difference !== null) markDifference(selection.difference, true);
      if (selection.overlap !== null) markOverlap(selection.overlap, true);
      scroller.scrollTop = layout.rowOf(top) * ROW_HEIGHT;
      placeMarkers();
    },
    setIndentGuides(guides) {
      applyIndentGuides(frame, guides);
    },
    destroy() {
      document.removeEventListener('keydown', onKeyDown);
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
    const difference = target.closest('.diff-difference');
    if (difference) view.select(rankOf.get(difference)!);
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

  if (options.expanded) view.setExpanded(true);
  container.replaceChildren(frame);
  return view;
}
