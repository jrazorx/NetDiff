// Module « affichage du diff » : TypeScript pur sur le DOM. Svelte ne fait que lui confier un
// conteneur, par {@attach}, et lui transmettre les commandes de la barre d'outils.
//
// mountDiffView construit tout le document d'un coup, zones repliées comprises (elles restent dans le
// DOM pour que Ctrl+F les trouve), puis gère la sélection et le repli.

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems } from './display-items';
import { renderSideBySide, type Fold } from './side-by-side';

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
  const { root, differences, folds } = renderSideBySide(netDiff, displayItems(netDiff));
  const rankOf = new Map<Element, number>(differences.map((element, rank) => [element, rank]));
  const foldOf = new Map<Element, Fold>(folds.flatMap((fold) => [[fold.bar, fold] as const, [fold.body, fold] as const]));
  let selection: number | null = null;

  const view: DiffView = {
    get selection() {
      return selection;
    },
    select(next) {
      if (next === selection) return;
      if (selection !== null) {
        differences[selection]!.classList.remove('selected');
        differences[selection]!.removeAttribute('aria-current');
      }
      selection = next;
      if (selection !== null) {
        differences[selection]!.classList.add('selected');
        differences[selection]!.setAttribute('aria-current', 'true');
      }
      options.onSelect?.(selection);
    },
    setExpanded(expanded) {
      for (const fold of folds) (expanded ? unfold : refold)(fold);
    },
    destroy() {
      root.remove();
    },
  };

  root.addEventListener('click', (event) => {
    const target = event.target as Element;
    const bar = target.closest('.diff-fold');
    if (bar) return unfold(foldOf.get(bar)!);
    const difference = target.closest('.diff-difference');
    if (difference) view.select(rankOf.get(difference)!);
  });
  // Ctrl+F a trouvé du texte dans une zone repliée : le navigateur la montre, la barre disparaît.
  root.addEventListener('beforematch', (event) => {
    const fold = foldOf.get(event.target as Element);
    if (fold) unfold(fold);
  });

  if (options.expanded) view.setExpanded(true);
  container.replaceChildren(root);
  return view;
}

function unfold({ bar, body }: Fold): void {
  bar.hidden = true;
  body.hidden = false;
}

function refold({ bar, body }: Fold): void {
  bar.hidden = false;
  body.hidden = 'until-found';
}
