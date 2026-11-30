// COBOL synthétique uniquement (ADR-0002) : une chaîne de deux change sets sur PGM0, avec un
// chevauchement de chaque sorte.

import { PGM0, PGM0_LINES, text } from './pgm0.ts';

const B = '           ';

/**
 * - change set 1 : `ADD 1` devient `ADD 2`, il ajoute `MOVE ZERO TO WS-TOTAL` et `DISPLAY 'TRACE'` ;
 * - écart tiers : il réécrit `MOVE ZERO TO WS-TOTAL` en `INITIALIZE WS-TOTAL` (chevauchement en contexte),
 *   supprime `DISPLAY 'TRACE'` (bandeau), change `MOVE 'E001'` en `MOVE 'E101'` et supprime `MOVE SPACES` ;
 * - change set 2 : il remet `MOVE 'E001'` (écrasement probable) et rajoute `MOVE SPACES` (réintroduction).
 */
const AFTER_1 = [
  ...PGM0_LINES.slice(0, 10),
  `${B}MOVE ZERO TO WS-TOTAL`,
  ...PGM0_LINES.slice(10, 17),
  `${B}ADD 2 TO WS-CPT`,
  ...PGM0_LINES.slice(18, 22),
  `${B}DISPLAY 'TRACE'`,
  ...PGM0_LINES.slice(22),
];
const BEFORE_2 = AFTER_1.filter((line) => !line.includes("'TRACE'") && !line.includes('MOVE SPACES TO WS-LIB')).map((line) =>
  line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL').replace("'E001'", "'E101'"),
);
const AFTER_2 = [...BEFORE_2.slice(0, 8), `${B}MOVE SPACES TO WS-LIB`, ...BEFORE_2.slice(8)].map((line) => line.replace("'E101'", "'E001'"));

export const OVERLAP_CHAIN = [
  { before: PGM0, after: text(AFTER_1) },
  { before: text(BEFORE_2), after: text(AFTER_2) },
] as const;
