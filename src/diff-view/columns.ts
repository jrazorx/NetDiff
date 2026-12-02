// Les colonnes d'une ligne COBOL en format de référence (LR, Reference format), telles que l'affichage les
// compte : en caractères, une paire de substitution UTF-16 n'occupant qu'une colonne. Colonnes 1 à 6 : la
// séquence ; 7 : l'indicateur ; 8 à 11 : la zone A ; de la Colonne B (12) à la colonne 72 : la suite du
// code ; 73 et au-delà : l'identification. Seules les colonnes 7 à 72 sont affichées.

import type { TextRange } from './syntax';

/** La première colonne de la zone A, juste après l'indicateur. */
export const ZONE_A = 8;

/** La Colonne B, où commencent les instructions. */
export const COLUMN_B = 12;

/** La dernière colonne du code. */
export const LAST_COLUMN = 72;

/** La colonne de l'indicateur, la première affichée. */
const INDICATOR = 7;

const SPACE = 0x20;

/** Une paire de substitution UTF-16 : un caractère hors du plan de base, écrit sur deux unités. */
const SURROGATE = /[\uD800-\uDFFF]/;

/** Le nombre d'unités UTF-16 du caractère de rang `index` de la ligne : 2 pour une paire de substitution, 1 sinon. */
function charLength(line: string, index: number): 1 | 2 {
  const code = line.charCodeAt(index);
  if (code < 0xd800 || code > 0xdbff) return 1;
  const next = line.charCodeAt(index + 1);
  return next >= 0xdc00 && next <= 0xdfff ? 2 : 1;
}

/** Les caractères affichés d'une ligne, colonnes 7 à 72, en rangs dans la ligne. */
export function visibleRange(line: string): TextRange {
  if (!SURROGATE.test(line)) return { start: Math.min(INDICATOR - 1, line.length), end: Math.min(LAST_COLUMN, line.length) };
  let start = line.length;
  let index = 0;
  for (let column = 1; column <= LAST_COLUMN && index < line.length; column++) {
    if (column === INDICATOR) start = index;
    index += charLength(line, index);
  }
  return { start: Math.min(start, index), end: index };
}

/** Le texte affiché d'une ligne : ses colonnes 7 à 72. */
export function visibleColumns(line: string): string {
  const { start, end } = visibleRange(line);
  return line.slice(start, end);
}

/** La colonne du premier caractère non blanc des colonnes 8 à 72 ; 0 s'il n'y en a pas. */
export function indentOf(line: string): number {
  for (let column = 1, index = 0; column <= LAST_COLUMN && index < line.length; column++) {
    if (column >= ZONE_A && line.charCodeAt(index) !== SPACE) return column;
    index += charLength(line, index);
  }
  return 0;
}
