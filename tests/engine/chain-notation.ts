// La notation des scénarios de la recherche (docs/research/diff-net-algorithme-et-cas-de-test.md, §4) :
// une chaîne s'écrit comme la suite de ses états (Avant 1, Après 1, Avant 2, …), et un diff net se lit
// comme la liste de ses lignes changées, `-X` pour une ligne de la base, `+X` pour une ligne de l'Après.

import type { Chain, NetDiff } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';

/** La chaîne dont les états sont, dans l'ordre, Avant 1, Après 1, Avant 2, Après 2… */
export function chainOf(...states: (readonly string[])[]): Chain {
  const changeSets = [];
  for (let i = 0; i < states.length; i += 2) {
    changeSets.push({ before: text(states[i]!), after: text(states[i + 1]!) });
  }
  return { changeSets };
}

/** Le texte d'une ligne dans ses colonnes 7 à 72, sans blancs autour : `ADD 1 TO WS-CPT`, `*`. */
export function code(line: string): string {
  return line.slice(6, 72).trim();
}

/** Les lignes changées du diff net, dans l'ordre : pour chaque différence, ses `-` puis ses `+`. */
export function changes(netDiff: NetDiff): string[] {
  return netDiff.differences.flatMap((difference) => [
    ...netDiff.reconstructedBase.slice(difference.base.start, difference.base.end).map((line) => `-${code(line)}`),
    ...netDiff.after.slice(difference.after.start, difference.after.end).map((line) => `+${code(line)}`),
  ]);
}

/** Une instruction en zone B (colonne 12). */
export function zoneB(statement: string): string {
  return `           ${statement}`;
}

/** Une instruction imbriquée d'un niveau (colonne 15). */
export function nested(statement: string): string {
  return `              ${statement}`;
}

/** `lines` dont la ligne d'indice `index` est remplacée par `replacement` (aucune ligne pour la supprimer). */
export function replaced(lines: readonly string[], index: number, ...replacement: string[]): string[] {
  return [...lines.slice(0, index), ...replacement, ...lines.slice(index + 1)];
}

/** `lines` avec `insertion` insérées avant la ligne d'indice `index`. */
export function inserted(lines: readonly string[], index: number, ...insertion: string[]): string[] {
  return [...lines.slice(0, index), ...insertion, ...lines.slice(index)];
}
