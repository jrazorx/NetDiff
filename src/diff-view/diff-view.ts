// Module « affichage du diff » : TypeScript pur sur le DOM. Svelte ne fait que lui confier un
// conteneur, par {@attach}, et lui transmettre les commandes de la barre d'outils.
//
// mountDiffView construit tout le document d'un coup, zones repliées comprises (elles restent dans le
// DOM pour que Ctrl+F les trouve), puis gère la sélection et le repli. Dans le conteneur :
//   div.diff-view
//     div.diff-scroller        la zone qui défile, avec le document
//     nav.diff-ribbon          le ruban de repères, juste à droite de l'ascenseur

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems } from './display-items';
import { Ribbon } from './ribbon';
import { ROW_HEIGHT, renderSideBySide } from './side-by-side';
import { markerTitle } from './texts';

export interface DiffViewOptions {
  /** Zones inchangées toutes dépliées dès l'affichage (« Tout déplier »). */
  readonly expanded?: boolean;
  /** Appelé à chaque changement de sélection, avec le rang de la différence sélectionnée (à partir de 0) ou null. */
  readonly onSelect?: (selection: number | null) => void;
}

export interface DiffView {
  /** Le rang de la différence sélectionnée, à partir de 0, ou null. */
  readonly selection: number | null;
  select(selection: number | null): void;
  /** Déplie toutes les zones inchangées, ou les replie toutes, y compris celles dépliées à la main. */
  setExpanded(expanded: boolean): void;
  destroy(): void;
}

export function mountDiffView(container: HTMLElement, netDiff: NetDiff, options: DiffViewOptions = {}): DiffView {
  const { root, differences, folds, layout } = renderSideBySide(netDiff, displayItems(netDiff));
  const ribbon = new Ribbon(
    netDiff.differences.map(({ kind }, index) => ({ className: kind, title: markerTitle(netDiff.differences, index) })),
    (index) => {
      view.select(index);
      reveal(index);
    },
  );
  const scroller = element('div', 'diff-scroller');
  scroller.append(root);
  const frame = element('div', 'diff-view');
  frame.append(scroller, ribbon.element);
  const rankOf = new Map<Element, number>(differences.map((element, rank) => [element, rank]));
  const foldOf = new Map<Element, number>(folds.flatMap((fold, index) => [[fold.bar, index] as const, [fold.body, index] as const]));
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

  /** Les seuls endroits où ce qui est affiché change de hauteur. */
  const setFolded = (index: number, folded: boolean) => {
    const { bar, body } = folds[index]!;
    bar.hidden = !folded;
    body.hidden = folded ? 'until-found' : false;
    layout.setFolded(index, folded);
    layoutChanged();
  };

  const view: DiffView = {
    get selection() {
      return selection;
    },
    select(next) {
      if (next === selection) return;
      if (selection !== null) {
        differences[selection]!.classList.remove('selected');
        differences[selection]!.removeAttribute('aria-current');
        ribbon.setSelected(selection, false);
      }
      selection = next;
      if (selection !== null) {
        differences[selection]!.classList.add('selected');
        differences[selection]!.setAttribute('aria-current', 'true');
        ribbon.setSelected(selection, true);
      }
      options.onSelect?.(selection);
    },
    setExpanded(expanded) {
      folds.forEach((_, index) => setFolded(index, !expanded));
    },
    destroy() {
      resize.disconnect();
      frame.remove();
    },
  };

  root.addEventListener('click', (event) => {
    const target = event.target as Element;
    const bar = target.closest('.diff-fold');
    if (bar) return setFolded(foldOf.get(bar)!, false);
    const difference = target.closest('.diff-difference');
    if (difference) view.select(rankOf.get(difference)!);
  });
  // Ctrl+F a trouvé du texte dans une zone repliée : le navigateur la montre, la barre disparaît.
  root.addEventListener('beforematch', (event) => {
    const fold = foldOf.get(event.target as Element);
    if (fold !== undefined) setFolded(fold, false);
  });
  // La piste de l'ascenseur change avec la fenêtre, et quand un ascenseur horizontal apparaît.
  const resize = new ResizeObserver(() => {
    track = scroller.clientHeight;
    placeMarkers();
  });
  resize.observe(scroller);

  if (options.expanded) view.setExpanded(true);
  container.replaceChildren(frame);
  return view;
}

function element(tag: 'div', className: string): HTMLDivElement {
  const created = document.createElement(tag);
  created.className = className;
  return created;
}
