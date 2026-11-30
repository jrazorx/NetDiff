// Module « affichage du diff » : TypeScript pur sur le DOM. Svelte ne fait que lui confier un
// conteneur, par {@attach}, et lui transmettre les commandes de la barre d'outils.
//
// mountDiffView construit tout le document d'un coup, zones repliées comprises (elles restent dans le
// DOM pour que Ctrl+F les trouve), puis gère la sélection, le repli et le passage d'une vue à l'autre.

import type { NetDiff } from '../engine';
import './diff-view.css';
import { displayItems, type DisplayItem, type Layout } from './display-items';
import { ROW_HEIGHT, renderSideBySide, type Fold, type RenderedDiff } from './side-by-side';
import { renderUnified } from './unified';

export type { Layout } from './display-items';

export interface DiffViewOptions {
  /** La vue affichée : côte à côte par défaut. */
  readonly layout?: Layout;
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
  /** Passe dans l'autre vue, en gardant la sélection, les zones dépliées et la ligne en haut de l'écran. */
  setLayout(layout: Layout): void;
  destroy(): void;
}

const RENDERERS: Record<Layout, (netDiff: NetDiff, items: readonly DisplayItem[]) => RenderedDiff> = {
  'side-by-side': renderSideBySide,
  unified: renderUnified,
};

/** `container` est l'élément qui défile : le document y est seul. */
export function mountDiffView(container: HTMLElement, netDiff: NetDiff, options: DiffViewOptions = {}): DiffView {
  let layout = options.layout ?? 'side-by-side';
  let selection: number | null = null;
  let items: readonly DisplayItem[] = [];
  let differences: readonly HTMLElement[] = [];
  let folds: readonly Fold[] = [];
  let root: HTMLElement | undefined;
  let rankOf = new Map<Element, number>();
  let foldOf = new Map<Element, Fold>();

  const view: DiffView = {
    get selection() {
      return selection;
    },
    select(next) {
      if (next === selection) return;
      if (selection !== null) mark(differences[selection]!, false);
      selection = next;
      if (selection !== null) mark(differences[selection]!, true);
      options.onSelect?.(selection);
    },
    setExpanded(expanded) {
      for (const fold of folds) (expanded ? unfold : refold)(fold);
    },
    setLayout(next) {
      if (next === layout) return;
      const unfolded = folds.map((fold) => fold.bar.hidden);
      const top = topOfScreen();
      layout = next;
      render();
      folds.forEach((fold, k) => unfolded[k] && unfold(fold));
      if (selection !== null) mark(differences[selection]!, true);
      // Les zones inchangées sont les mêmes dans les deux vues : seules les différences changent de hauteur.
      const tops = offsets();
      container.scrollTop = tops[top.item]! + Math.min(top.offset, tops[top.item + 1]! - tops[top.item]! - 1);
    },
    destroy() {
      root?.remove();
    },
  };

  function render(): void {
    root?.remove();
    items = displayItems(netDiff, layout);
    ({ root, differences, folds } = RENDERERS[layout](netDiff, items));
    rankOf = new Map(differences.map((element, rank) => [element, rank]));
    foldOf = new Map(folds.flatMap((fold) => [[fold.bar, fold] as const, [fold.body, fold] as const]));
    root.addEventListener('click', onClick);
    // Ctrl+F a trouvé du texte dans une zone repliée : le navigateur la montre, la barre disparaît.
    root.addEventListener('beforematch', (event) => {
      const fold = foldOf.get(event.target as Element);
      if (fold) unfold(fold);
    });
    container.replaceChildren(root);
  }

  /**
   * La position de chaque élément affiché dans le document, en pixels, et la hauteur du document à la
   * fin. Toutes les rangées font la même hauteur : rien à lire dans le DOM, sinon l'état des zones repliées.
   */
  function offsets(): number[] {
    const tops = [0];
    let fold = 0;
    for (const item of items) {
      const rows =
        item.kind === 'difference' ? item.rows.length : item.folded && !folds[fold++]!.bar.hidden ? 1 : item.length;
      tops.push(tops.at(-1)! + rows * ROW_HEIGHT);
    }
    return tops;
  }

  /** L'élément affiché en haut de l'écran, et de combien il dépasse au-dessus. */
  function topOfScreen(): { item: number; offset: number } {
    const tops = offsets();
    const top = container.scrollTop;
    let item = 0;
    while (item < items.length - 1 && tops[item + 1]! <= top) item++;
    return { item, offset: top - tops[item]! };
  }

  function onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const bar = target.closest('.diff-fold');
    if (bar) return unfold(foldOf.get(bar)!);
    const difference = target.closest('.diff-difference');
    if (difference) view.select(rankOf.get(difference)!);
  }

  render();
  if (options.expanded) view.setExpanded(true);
  return view;
}

function mark(difference: HTMLElement, selected: boolean): void {
  difference.classList.toggle('selected', selected);
  if (selected) difference.setAttribute('aria-current', 'true');
  else difference.removeAttribute('aria-current');
}

function unfold({ bar, body }: Fold): void {
  bar.hidden = true;
  body.hidden = false;
}

function refold({ bar, body }: Fold): void {
  bar.hidden = false;
  body.hidden = 'until-found';
}
