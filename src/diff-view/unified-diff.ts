// Le diff net en diff unifié, en texte brut, pour un commentaire de revue. Le format est celui de
// `diff -u` et de `git diff` : 3 lignes de contexte, des blocs `@@ -début,nombre +début,nombre @@`, les
// lignes `-` de chaque différence puis ses lignes `+`. Deux différences séparées par 6 lignes inchangées
// au plus partagent un bloc, puisque leurs contextes se touchent.
//
// Chaque ligne est écrite comme à l'écran : la zone de séquence à blanc, les colonnes 7 à 72, sans les
// espaces de fin. La zone 73-80 n'est pas copiée. Les colonnes restent alignées : une source dont les
// colonnes 1-6 sont à blanc donne exactement le texte de `git diff`.

import type { Difference, NetDiff } from '../engine';
import { visibleColumns } from './side-by-side';

/** Les lignes inchangées gardées autour de chaque différence, comme `diff -u` et `git diff`. */
const CONTEXT_LINES = 3;

/** Le diff net en diff unifié ; la chaîne vide s'il n'a aucune différence, comme `diff -u`. */
export function unifiedDiff({ reconstructedBase, after, differences }: NetDiff): string {
  if (differences.length === 0) return '';
  const lines = ['--- base reconstituée', '+++ Après'];
  let first = 0;
  while (first < differences.length) {
    let last = first;
    while (last + 1 < differences.length && contextsTouch(differences[last]!, differences[last + 1]!)) last++;
    lines.push(...hunk(reconstructedBase, after, differences.slice(first, last + 1)));
    first = last + 1;
  }
  return lines.map((line) => `${line}\n`).join('');
}

/** Deux différences successives partagent un bloc quand leurs contextes se touchent ou se recouvrent. */
function contextsTouch(previous: Difference, next: Difference): boolean {
  return next.base.start - previous.base.end <= 2 * CONTEXT_LINES;
}

/** Un bloc : son en-tête, puis ses différences et le contexte qui les entoure et les sépare. */
function hunk(base: readonly string[], after: readonly string[], differences: readonly Difference[]): string[] {
  const first = differences[0]!;
  const last = differences.at(-1)!;
  // Hors des différences, les lignes se correspondent une à une : le contexte est le même des deux côtés,
  // aux espaces et à la casse près quand un toggle les ignore. On copie alors celui de l'Après.
  const before = Math.min(CONTEXT_LINES, first.base.start);
  const following = Math.min(CONTEXT_LINES, base.length - last.base.end);
  const baseStart = first.base.start - before;
  const afterStart = first.after.start - before;
  const header = `@@ -${range(baseStart, last.base.end + following)} +${range(afterStart, last.after.end + following)} @@`;

  const lines = [header];
  let line = afterStart;
  for (const difference of differences) {
    for (; line < difference.after.start; line++) lines.push(formatted(' ', after[line]!));
    for (let k = difference.base.start; k < difference.base.end; k++) lines.push(formatted('-', base[k]!));
    for (; line < difference.after.end; line++) lines.push(formatted('+', after[line]!));
  }
  for (const end = last.after.end + following; line < end; line++) lines.push(formatted(' ', after[line]!));
  return lines;
}

/**
 * Une plage de lignes d'en-tête, indices à partir de 0, fin exclue : `début,nombre`, le nombre omis
 * quand il vaut 1 ; une plage vide se repère par la ligne qui la précède (0 en tête de fichier).
 */
function range(start: number, end: number): string {
  const count = end - start;
  if (count === 0) return `${start},0`;
  return count === 1 ? `${start + 1}` : `${start + 1},${count}`;
}

/** Une ligne du diff : son signe, la zone de séquence à blanc et les colonnes 7 à 72, sans espaces de fin. */
function formatted(sign: ' ' | '-' | '+', line: string): string {
  return sign + `      ${visibleColumns(line)}`.replace(/ +$/, '');
}
