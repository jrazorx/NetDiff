// La place d'une différence ou d'un chevauchement d'un côté du diff net (spec #46) : la ligne de ce côté où
// l'outline le situe, pour y mettre en évidence le nœud qui la contient, et y poser ses repères.

import type { Difference, NetDiff, NetDiffTarget, SideKind } from './index';

/**
 * La place d'une différence ou d'un chevauchement du côté `side` : sa première ligne de ce côté ; quand il n'en
 * a aucune (un ajout vu depuis la base, une suppression vue depuis l'Après, un bandeau, un chevauchement sur les
 * lignes d'une différence de l'autre côté), la ligne juste au-dessus de l'endroit où il se place de ce côté ;
 * null quand il se place en tête de source.
 */
export function placeOn(
  { differences, overlaps }: Pick<NetDiff, 'differences' | 'overlaps'>,
  side: SideKind,
  target: NetDiffTarget,
): number | null {
  if (target.overlap === undefined) {
    const lines = differences[target.difference]![side];
    return lines.start < lines.end ? lines.start : lineAbove(lines.start);
  }
  const { place, difference } = overlaps[target.overlap]!;
  if (place.kind === 'banner') return lineAbove(place[side]);
  if (place.side === side) return place.lines.start;
  // Des lignes d'une différence, de l'autre côté : il se place là où est la différence de ce côté.
  if (difference !== null) return lineAbove(differences[difference]![side].start);
  // Des lignes de contexte de la base : elles sont aussi dans l'Après.
  return afterOfContext(differences, place.lines.start);
}

/** La ligne juste au-dessus de la ligne `line`, ou null en tête de source. */
function lineAbove(line: number): number | null {
  return line > 0 ? line - 1 : null;
}

/** La ligne de l'Après qui montre la ligne de contexte `line` de la base : décalée par les différences qui la précèdent. */
function afterOfContext(differences: readonly Difference[], line: number): number {
  let low = 0;
  let high = differences.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (differences[middle]!.base.end <= line) low = middle + 1;
    else high = middle;
  }
  const previous = differences[low - 1];
  return previous ? line - previous.base.end + previous.after.end : line;
}
