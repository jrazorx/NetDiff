// COBOL synthétique uniquement (ADR-0002) : le programme fictif PGMFACT1 du prototype d'affichage, en
// minuscules comme le code que montre le comparateur RDz. Ses blocs changés sont les cas d'appariement
// et de surlignage du prototype.

import { text } from './pgm0.ts';

/** Une ligne écrite à partir de la colonne 7 (indicateur), colonnes 1-6 à blanc. */
export const cobol = (line: string) => `      ${line}`;

/** Le contexte inchangé autour du bloc changé : des lignes toutes distinctes, pour que le diff isole le bloc. */
const HEAD = [' procedure division.', ' p0100-debut.', '     perform p0120-calcul-ht', '     .'];
const TAIL = ['     write enreg-edition from ws-ligne-edition', '     .', ' p0990-fin.', '     goback', '     .'];

/** Les lignes de PGMFACT1 autour d'un bloc de lignes entières, colonnes 1-6 comprises. */
export function pgmfact1Lines(block: readonly string[]): string[] {
  return [...HEAD.map(cobol), ...block, ...TAIL.map(cobol)];
}

/** Le texte de PGMFACT1 autour d'un bloc de lignes écrites à partir de la colonne 7. */
export function pgmfact1(block: readonly string[]): string {
  return text(pgmfact1Lines(block.map(cobol)));
}
