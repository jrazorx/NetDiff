// Budget de la coloration : analyser une source de 50 000 lignes ne coûte qu'une petite fraction du
// budget de calcul du diff net (2 s pour 10 change sets sur 50 000 lignes) : au plus un dixième.

import { describe, expect, test } from 'vitest';
import { lexSource } from '../../src/cobol-lexer/index.ts';
import { seededRandom, syntheticProgram } from '../cobol/synthetic.ts';
import { fastest } from '../timing.ts';

const LINES = 50_000;
const BUDGET_MS = 200;

/** Un programme synthétique complet : divisions, données avec PIC, lignes D, commentaires, littéraux, marqueurs, COPY. */
function program(): string[] {
  const random = seededRandom(9);
  const data: string[] = [
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMVOL.',
    '       ENVIRONMENT DIVISION.',
    '       CONFIGURATION SECTION.',
    '       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.',
    '       DATA DIVISION.',
    '       WORKING-STORAGE SECTION.',
  ];
  for (let n = 0; n < 2_000; n++) {
    const id = String(n).padStart(4, '0');
    data.push(
      `       01  :PFX:-REC-${id}.`,
      `           05  ws-code-${id}      pic x(4)  value 'A${id}'.`,
      `           05  WS-MONTANT-${id}   PIC S9(7)V99 COMP-3 VALUE ZERO.`,
      `      * zone ${id} : commentaire accentué, réservée à l'équipe`,
    );
  }
  data.push('           COPY CPYVOL REPLACING ==:PFX:== BY ==WS==.');
  const procedure = syntheticProgram(random, LINES - data.length).map((line, index) =>
    index % 7 === 3 ? `      D    DISPLAY 'TRACE ${index}' WS-CLIENT` : index % 5 === 0 ? line.toLowerCase() : line,
  );
  return [...data, ...procedure];
}

describe(`budget : la coloration de ${LINES} lignes`, () => {
  test(`coûte moins de ${BUDGET_MS} ms, un dixième du budget de calcul`, () => {
    const lines = program();
    expect(lines.length).toBeGreaterThanOrEqual(LINES);
    lexSource(lines); // échauffement du compilateur à la volée

    const { result: tokens, ms } = fastest(() => lexSource(lines), BUDGET_MS);

    console.log(`Coloration de ${lines.length} lignes : ${ms.toFixed(1)} ms, ${tokens.kinds.length} jetons`);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
});
