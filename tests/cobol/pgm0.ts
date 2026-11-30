// COBOL synthétique uniquement (ADR-0002) : la source fictive PGM0 de la recherche
// sur l'algorithme (docs/research/diff-net-algorithme-et-cas-de-test.md, §4.0).
// Colonnes 1-6 à blanc, indicateur en colonne 7, zone A en colonne 8, zone B en colonne 12.

export const PGM0_LINES = [
  '       PROCEDURE DIVISION.',
  '       0000-PRINCIPAL.',
  '           PERFORM 1000-INIT',
  '           PERFORM 2000-TRAITER',
  '           GOBACK',
  '           .',
  '      *',
  '       1000-INIT.',
  '           MOVE SPACES TO WS-LIB',
  '           MOVE ZERO TO WS-CPT',
  '           .',
  '      *',
  '       2000-TRAITER.',
  '           IF WS-CODE = SPACES',
  "              MOVE 'E001' TO WS-ERR",
  '              PERFORM 9000-ERREUR',
  '           END-IF',
  '           ADD 1 TO WS-CPT',
  '           .',
  '      *',
  '       9000-ERREUR.',
  '           DISPLAY WS-ERR',
  '           .',
] as const;

/** Un texte tel que le donne un copier-coller depuis le comparateur RDz : une ligne par élément, fin de ligne LF. */
export function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join('');
}

export const PGM0 = text(PGM0_LINES);

/** PGM0 dont la ligne d'indice `index` (à partir de 0) est remplacée par `lines`. */
export function replaceLine(index: number, ...lines: string[]): string[] {
  return [...PGM0_LINES.slice(0, index), ...lines, ...PGM0_LINES.slice(index + 1)];
}

/** PGM0 avec `lines` insérées avant la ligne d'indice `index` (à partir de 0). */
export function insertBefore(index: number, ...lines: string[]): string[] {
  return [...PGM0_LINES.slice(0, index), ...lines, ...PGM0_LINES.slice(index)];
}
