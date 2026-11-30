// Module « affichage du diff » : TypeScript pur sur le DOM. Svelte ne fait que lui confier un
// conteneur, par {@attach}, et lui transmettre les commandes de la barre d'outils.
//
// mountDiffView construit tout le document d'un coup, zones repliées comprises (elles restent dans le
// DOM pour que Ctrl+F les trouve), puis gère la sélection, le repli, le passage d'une vue à l'autre et
// la navigation, au clavier ou par le ruban de repères. Dans le conteneur :
//   div.diff-view
//     div.diff-scroller        la zone qui défile, avec le document de la vue affichée
//     nav.diff-ribbon          le ruban de repères, juste à droite de l'ascenseur

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems, type DisplayItem, type ViewKind } from './display-items';
import { step } from './navigation';
import { Ribbon } from './ribbon';
import { shortcut } from './shortcuts';
import { ROW_HEIGHT, renderSideBySide, type RenderedDiff } from './side-by-side';
import { markerTitle, NET_DIFF_SIDE_NAMES, type SideNames } from './texts';
import { renderUnified } from './unified';

export type { ViewKind } from './display-items';
export type { SideNames } from './texts';

export interface DiffViewOptions {
  /** La vue affichée : côte à côte par défaut. */
  readonly viewKind?: ViewKind;
  /** Zones inchangées toutes dépliées dès l'affichage (« Tout déplier »). */
  readonly expanded?: boolean;
  /** Appelé à chaque changement de sélection, avec le rang de la différence sélectionnée (à partir de 0) ou null. */
  readonly onSelect?: (selection: number | null) => void;
  /** Un avis passager à montrer au relecteur, par exemple quand la navigation fait le tour. */
  readonly onNotice?: (message: string) => void;
  /** Le nom des deux côtés dans les textes : la base et l'Après du diff net par défaut. */
  readonly sideNames?: SideNames;
}

export interface DiffView {
  /** Le rang de la différence sélectionnée, à partir de 0, ou null. */
  readonly selection: number | null;
  select(selection: number | null): void;
  /** Déplie toutes les zones inchangées, ou les replie toutes, y compris celles dépliées à la main. */
  setExpanded(expanded: boolean): void;
  /** Passe dans l'autre vue, en gardant la sélection, les zones dépliées et la ligne en haut de l'écran. */
  setViewKind(viewKind: ViewKind): void;
  destroy(): void;
}

const RENDERERS: Record<ViewKind, (netDiff: NetDiff, items: readonly DisplayItem[], names: SideNames) => RenderedDiff> = {
  'side-by-side': renderSideBySide,
  unified: renderUnified,
};

export function mountDiffView(container: HTMLElement, netDiff: NetDiff, options: DiffViewOptions = {}): DiffView {
  let viewKind = options.viewKind ?? 'side-by-side';
  const names = options.sideNames ?? NET_DIFF_SIDE_NAMES;
  let { root, differences, folds, layout } = RENDERERS[viewKind](netDiff, displayItems(netDiff, viewKind), names);
  const scroller = element('div', 'diff-scroller');
  scroller.append(root);
  const ribbon = new Ribbon(
    netDiff.differences.map(({ kind }, index) => ({ className: kind, title: markerTitle(netDiff, index, names) })),
    (index) => pick(index),
    (fraction) => jump(fraction),
  );
  const frame = element('div', 'diff-view');
  frame.append(scroller, ribbon.element);
  let rankOf = new Map<Element, number>();
  let foldOf = new Map<Element, number>();
  const indexElements = () => {
    rankOf = new Map(differences.map((element, rank) => [element, rank]));
    foldOf = new Map(folds.flatMap((fold, index) => [[fold.bar, index] as const, [fold.body, index] as const]));
  };
  indexElements();
  let selection: number | null = null;
  /** La hauteur de la piste de l'ascenseur : celle de la zone visible. */
  let track = 0;

  /**
   * Fait défiler la différence à l'écran : centrée, ou à 40 px du haut si elle est presque aussi haute
   * que la zone visible (comme dans le prototype d'affichage).
   */
  const reveal = (index: number) => {
    const top = layout.top(index) * ROW_HEIGHT;
    const height = layout.rows(index) * ROW_HEIGHT;
    scroller.scrollTop = height > track - 80 ? top - 40 : top + height / 2 - track / 2;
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

  /** Passe à la différence suivante ou précédente. */
  const go = (direction: 1 | -1) => {
    const screen = { top: scroller.scrollTop / ROW_HEIGHT, bottom: (scroller.scrollTop + track) / ROW_HEIGHT };
    const next = step(differences.length, (index) => layout.top(index), selection, direction, screen);
    if (!next) return;
    if (next.wrapped) options.onNotice?.(direction > 0 ? 'Retour à la première différence.' : 'Retour à la dernière différence.');
    pick(next.index);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const command = shortcut(event);
    if (!command || !inFront()) return;
    // Rien de sélectionné : Échap garde son effet ordinaire, fermer la fenêtre où est le diff par exemple.
    if (command === 'deselect' && selection === null) return;
    event.preventDefault();
    if (command === 'deselect') view.select(null);
    else go(command.direction);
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
    ribbon.place(track, layout.totalRows * ROW_HEIGHT, (index) => ({
      top: layout.top(index) * ROW_HEIGHT,
      height: layout.rows(index) * ROW_HEIGHT,
    }));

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

  /** Le seul endroit où ce qui est affiché change de hauteur, avec le passage d'une vue à l'autre. */
  const setFolded = (index: number, folded: boolean) => {
    const { bar, body } = folds[index]!;
    bar.hidden = !folded;
    body.hidden = folded ? 'until-found' : false;
    layout.setFolded(index, folded);
    layoutChanged();
  };

  const markSelected = (index: number, selected: boolean) => {
    differences[index]!.classList.toggle('selected', selected);
    if (selected) differences[index]!.setAttribute('aria-current', 'true');
    else differences[index]!.removeAttribute('aria-current');
  };

  const view: DiffView = {
    get selection() {
      return selection;
    },
    select(next) {
      if (next === selection) return;
      if (selection !== null) {
        markSelected(selection, false);
        ribbon.setSelected(selection, false);
      }
      selection = next;
      if (selection !== null) {
        markSelected(selection, true);
        ribbon.setSelected(selection, true);
      }
      options.onSelect?.(selection);
    },
    setExpanded(expanded) {
      folds.forEach((_, index) => setFolded(index, !expanded));
    },
    setViewKind(next) {
      if (next === viewKind) return;
      // Les zones inchangées sont les mêmes dans les deux vues : seules les différences changent de hauteur.
      const unfolded = folds.map(({ bar }) => bar.hidden);
      const top = layout.locate(scroller.scrollTop / ROW_HEIGHT);
      viewKind = next;
      hover(null);
      hoverWord(null);
      ({ root, differences, folds, layout } = RENDERERS[viewKind](netDiff, displayItems(netDiff, viewKind), names));
      indexElements();
      scroller.replaceChildren(root);
      unfolded.forEach((isUnfolded, index) => isUnfolded && setFolded(index, false));
      if (selection !== null) markSelected(selection, true);
      scroller.scrollTop = layout.rowOf(top) * ROW_HEIGHT;
      placeMarkers();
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
    const difference = target.closest('.diff-difference');
    if (difference) view.select(rankOf.get(difference)!);
  });
  // Ctrl+F a trouvé du texte dans une zone repliée : le navigateur la montre, la barre disparaît.
  scroller.addEventListener('beforematch', (event) => {
    const fold = foldOf.get(event.target as Element);
    if (fold !== undefined) setFolded(fold, false);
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

function element(tag: 'div', className: string): HTMLDivElement {
  const created = document.createElement(tag);
  created.className = className;
  return created;
}
