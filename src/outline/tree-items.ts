// Les nœuds de l'arbre de l'outline (spec #46) : un élément par nœud, construit sans état réactif par nœud.
//
// Sur les milliers de nœuds d'une longue source, l'état d'un {#each} de Svelte (ses effets, ses blocs et leurs
// ancres) gardait plus de 40 Mo dans la page, et le ramasse-miettes qui les parcourt ralentissait la
// construction du diff (la bascule en vue unifiée, jusqu'à deux fois plus lente). Comme le faisait le {#each},
// une nouvelle outline reprend les éléments en place et n'y change que ce qui diffère : le focus reste sur le
// sien, et passer d'un côté à l'autre ne reconstruit pas l'arbre.

import { element } from '../diff-view/document';
import type { Outline, OutlineMark, OutlineNode } from '../engine';

/** Le nom de chaque repère : son infobulle, et son texte pour un lecteur d'écran. */
const MARK_NAMES: Readonly<Record<OutlineMark, string>> = { added: 'ajouté', deleted: 'supprimé', modified: 'modifié' };

/**
 * Ce que le lecteur d'écran dit de chaque nœud, par son rang : son niveau dans l'arbre, son rang parmi ceux de
 * son parent et leur nombre, et s'il a des enfants.
 */
export interface TreeShape {
  readonly level: readonly number[];
  readonly position: readonly number[];
  readonly siblings: readonly number[];
  /** Le nœud a des enfants : il se réduit et se développe. */
  readonly expandable: readonly boolean[];
}

/** Ce que montre l'élément d'un nœud : son nom, son triangle s'il a des enfants, et ses repères. */
interface Shown {
  readonly node: OutlineNode;
  readonly name: HTMLElement;
  readonly twisty: HTMLElement | undefined;
}

export class TreeItems {
  readonly #tree: HTMLElement;
  #items: HTMLElement[] = [];
  #shown: Shown[] = [];

  /** Les nœuds de `tree`, l'élément de rôle tree, vide. */
  constructor(tree: HTMLElement) {
    this.#tree = tree;
  }

  /** L'élément du nœud de ce rang. */
  item(node: number): HTMLElement | undefined {
    return this.#items[node];
  }

  /** Montre les nœuds de `outline`, dans son ordre, tout développés, aucun courant, aucun où mène Tab. */
  render(outline: Outline, shape: TreeShape): void {
    const added = document.createDocumentFragment();
    outline.forEach((node, index) => {
      let item = this.#items[index];
      if (!item) {
        item = document.createElement('li');
        item.setAttribute('role', 'treeitem');
        item.tabIndex = -1;
        this.#items.push(item);
        added.append(item);
      }
      attribute(item, 'class', node.kind);
      // Son nom est son libellé seul ; ses repères, des images nommées, en sont la description.
      attribute(item, 'aria-label', node.label);
      const marks = [...(node.mark ? [markId(index)] : []), ...(node.overlap ? [overlapId(index)] : [])];
      if (marks.length > 0) attribute(item, 'aria-describedby', marks.join(' '));
      else item.removeAttribute('aria-describedby');
      attribute(item, 'aria-level', String(shape.level[index]));
      attribute(item, 'aria-posinset', String(shape.position[index]));
      attribute(item, 'aria-setsize', String(shape.siblings[index]));
      this.#shown[index] = this.#fill(item, node, index, shape.expandable[index]!, this.#shown[index]);
    });
    for (const item of this.#items.splice(outline.length)) item.remove();
    this.#shown.length = outline.length;
    this.#tree.append(added);
  }

  /**
   * Cache les nœuds `hidden` sous un parent réduit, et tourne le triangle de chaque parent selon qu'il est réduit
   * (`collapsed`) ou non.
   */
  fold(hidden: readonly boolean[], collapsed: ReadonlySet<number>): void {
    this.#items.forEach((item, index) => {
      if (item.hidden !== hidden[index]) item.hidden = hidden[index]!;
      const { twisty } = this.#shown[index]!;
      if (!twisty) return;
      const expanded = !collapsed.has(index);
      attribute(item, 'aria-expanded', String(expanded));
      const symbol = expanded ? '▾' : '▸';
      if (twisty.textContent !== symbol) twisty.textContent = symbol;
    });
  }

  /**
   * Le contenu de l'élément d'un nœud : repris de ce qu'il montrait, `before`, s'il a les mêmes repères et le même
   * triangle, sinon refait.
   */
  #fill(item: HTMLElement, node: OutlineNode, index: number, expandable: boolean, before: Shown | undefined): Shown {
    if (before && !!before.twisty === expandable && before.node.mark === node.mark && before.node.overlap === node.overlap) {
      if (before.node.label !== node.label) {
        before.name.title = node.label;
        before.name.textContent = node.label;
      }
      return { ...before, node };
    }
    const line = element('span', 'node');
    const twisty = expandable ? element('span', 'twisty') : undefined;
    if (twisty) {
      twisty.setAttribute('aria-hidden', 'true');
      line.append(twisty);
    } else item.removeAttribute('aria-expanded');
    const name = element('span', 'name');
    name.title = node.label;
    name.textContent = node.label;
    line.append(name);
    item.replaceChildren(line);
    // Un repère est une image nommée, hors du nom du nœud, qui reste son libellé seul.
    if (node.mark) item.append(mark(node.mark, MARK_NAMES[node.mark], markId(index)));
    if (node.overlap) item.append(mark('overlap', 'chevauchement', overlapId(index)));
    return { node, name, twisty };
  }
}

/** Pose l'attribut, s'il n'a pas déjà cette valeur. */
function attribute(item: HTMLElement, name: string, value: string): void {
  if (item.getAttribute(name) !== value) item.setAttribute(name, value);
}

// Les identifiants des repères du nœud de ce rang, son repère du diff net et son losange : uniques dans la page, où
// l'arbre de l'outline n'est qu'une fois.
function markId(index: number): string {
  return `outline-mark-${index}`;
}
function overlapId(index: number): string {
  return `outline-overlap-${index}`;
}

/** Un repère, de cette classe : une image nommée, que désigne l'identifiant `id`. */
function mark(kind: string, name: string, id: string): HTMLElement {
  const mark = element('span', `mark ${kind}`);
  mark.id = id;
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', name);
  mark.title = name;
  return mark;
}
