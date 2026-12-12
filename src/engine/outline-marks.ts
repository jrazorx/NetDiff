// Les repères du diff net dans l'outline de chaque côté (spec #46 ; ADR-0008) : ajouté, supprimé ou modifié,
// et un losange pour un chevauchement. Ils sont posés une fois, dans le Worker, avec l'outline : la page ne
// fait que les afficher.

import type { DifferencesAndOverlaps, Outline, OutlineMark, SideKind } from './index';
import { deepestNode, headersUpTo, type MutableNode } from './outline';
import { placeOn } from './place';
import { ofSide, otherSide } from './sides';

/** Les outlines des deux côtés, telles que `outlineOf` les construit. */
interface Outlines {
  readonly reconstructedBase: MutableNode[];
  readonly after: MutableNode[];
}

/** Le repère d'un nœud dont l'identité n'existe que de son côté : ajouté dans l'Après, supprimé dans la base reconstituée. */
const ONLY_HERE: Readonly<Record<SideKind, OutlineMark>> = { base: 'deleted', after: 'added' };

/**
 * Pose les repères du diff net `net` sur les outlines des deux côtés, et les rend. Un nœud est ajouté ou
 * supprimé quand son identité n'existe pas de l'autre côté ; sinon, il est modifié quand le diff net touche
 * sa portée de ce côté. Le losange se pose sur le nœud le plus profond qui contient la place d'un chevauchement.
 * « Modifié » et le losange remontent ensuite aux parents.
 */
export function markOutlines(outlines: Outlines, net: DifferencesAndOverlaps): { reconstructedBase: Outline; after: Outline } {
  const keys = { base: identities(outlines.reconstructedBase), after: identities(outlines.after) };
  for (const side of ['base', 'after'] as const) markSide(ofSide(outlines, side), side, keys, net);
  return outlines;
}

/**
 * Pose les repères de l'outline `outline` du côté `side` : ajouté ou supprimé sur les nœuds dont l'identité
 * (`keys`, celles des nœuds de chaque côté) n'est pas de l'autre côté, « modifié » sur les autres que le diff net
 * touche ; puis la remontée aux parents.
 */
function markSide(outline: MutableNode[], side: SideKind, keys: Readonly<Record<SideKind, readonly string[]>>, net: DifferencesAndOverlaps): void {
  const others = new Set(keys[otherSide(side)]);
  outline.forEach((node, index) => {
    if (!others.has(keys[side][index]!)) node.mark = ONLY_HERE[side];
  });
  const touch = (node: number | null) => {
    if (node !== null && outline[node]!.mark === null) outline[node]!.mark = 'modified';
  };
  net.differences.forEach((difference, index) => {
    const { start, end } = difference[side];
    // Sans ligne de ce côté : le nœud de sa place, la ligne juste au-dessus de l'endroit où elle manque.
    if (start === end) return touch(deepestNode(outline, placeOn(net, side, { difference: index })));
    // Le nœud de sa première ligne, puis chaque nœud dont l'en-tête est dans la différence : ce sont les nœuds
    // les plus profonds de ses autres lignes, ou leurs parents.
    touch(deepestNode(outline, start));
    for (let node = headersUpTo(outline, start); node < outline.length && outline[node]!.line < end; node++) touch(node);
  });
  net.overlaps.forEach((_, index) => {
    const node = deepestNode(outline, placeOn(net, side, { overlap: index }));
    if (node !== null) outline[node]!.overlap = true;
  });
  // Un parent précède ses enfants : en parcourant l'outline depuis la fin, chaque nœud a reçu ce que lui
  // transmettent ses enfants avant de le transmettre à son parent.
  for (let index = outline.length - 1; index >= 0; index--) {
    const { parent, mark, overlap } = outline[index]!;
    if (parent === null) continue;
    if (mark !== null && outline[parent]!.mark === null) outline[parent]!.mark = 'modified';
    if (overlap) outline[parent]!.overlap = true;
  }
}

/**
 * L'identité de chaque nœud de `outline`, comme dans le comparateur d'Eclipse : son genre, son libellé en
 * majuscules (les blancs qui séparent ses mots réduits à un espace, comme le lit le compilateur), le chemin de
 * ses parents, et son rang parmi les homonymes du même parent. Un libellé tient sur une ligne : le saut de
 * ligne sépare les éléments du chemin.
 */
function identities(outline: Outline): string[] {
  const keys: string[] = [];
  const homonyms = new Map<string, number>();
  outline.forEach(({ kind, label, parent }) => {
    const name = `${parent === null ? '' : keys[parent]}\n${kind} ${label.toUpperCase().replace(/\s+/g, ' ')}`;
    const rank = homonyms.get(name) ?? 0;
    homonyms.set(name, rank + 1);
    keys.push(`${name}\n${rank}`);
  });
  return keys;
}
