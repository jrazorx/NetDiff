// COBOL synthétique uniquement (ADR-0002) : une chaîne de trois change sets sur PGM0, et deux erreurs de
// saisie de la recherche sur l'algorithme (§4.L) : L1, une paire Avant / Après collée à l'envers, et L2,
// deux change sets collés dans le désordre.

import { PGM0_LINES } from './pgm0.ts';

const B = '           ';

/**
 * Les états vrais : le change set 1 change `ADD 1` en `ADD 2` ; l'écart tiers 1 ajoute
 * `MOVE ZERO TO WS-TOTAL` ; le change set 2 change `DISPLAY WS-ERR` en `DISPLAY WS-ERR WS-CODE` ; l'écart
 * tiers 2 est vide ; le change set 3 change `GOBACK` en `STOP RUN`.
 */
const S0 = PGM0_LINES;
export const S1 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));
export const S2 = [...S1.slice(0, 10), `${B}MOVE ZERO TO WS-TOTAL`, ...S1.slice(10)];
export const S3 = S2.map((line) => (line === `${B}DISPLAY WS-ERR` ? `${B}DISPLAY WS-ERR WS-CODE` : line));
export const S5 = S3.map((line) => (line === `${B}GOBACK` ? `${B}STOP RUN` : line));

/** La chaîne collée dans le bon ordre : Avant 1, Après 1, Avant 2… */
export const IN_ORDER: readonly (readonly string[])[] = [S0, S1, S2, S3, S3, S5];

/** L1 : l'Avant et l'Après du change set 2 collés à l'envers. Les échanger ramène les écarts tiers de 5 lignes à 1. */
export const INVERTED_PAIR: readonly (readonly string[])[] = [S0, S1, S3, S2, S3, S5];

/** L2 : les change sets 2 et 3 collés dans le désordre. Les échanger ramène les écarts tiers de 7 lignes à 1. */
export const OUT_OF_ORDER: readonly (readonly string[])[] = [S0, S1, S3, S5, S2, S3];
