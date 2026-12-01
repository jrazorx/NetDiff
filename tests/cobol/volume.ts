// COBOL synthétique uniquement (ADR-0002) : un programme fictif de la taille voulue, fait de
// paragraphes numérotés dont toutes les lignes sont uniques, et un change set qui le retouche à
// intervalles réguliers. Sans hasard : le nombre de différences et de rangées se connaît d'avance.
// Pour les tests de volume et de performance de l'affichage.

/**
 * Un paragraphe fictif de 8 lignes, dont chaque ligne est unique dans le programme. Ses imbrications
 * descendent jusqu'en colonne 21 : les guides d'indentation s'y dessinent (colonnes 15 et 18).
 */
function paragraph(n: number): string[] {
  const id = String(n).padStart(5, '0');
  return [
    `       P${id}-TRAITER.`,
    `           MOVE WS-ZONE-${id} TO WS-CIBLE-${id}`,
    `              ADD 1 TO WS-CPT-${id}`,
    `                 IF WS-CODE-${id} = SPACES`,
    `                    PERFORM P${id}-ERREUR`,
    `                 END-IF-${id}`,
    `              CONTINUE.`,
    `      * FIN DU PARAGRAPHE P${id}`,
  ];
}

export interface SyntheticChangeSet {
  readonly before: string;
  readonly after: string;
  /** Le nombre de différences du change set. */
  readonly differences: number;
  /** Le nombre de rangées de la vue côte à côte, tout déplié : une par ligne de l'Avant, plus les lignes ajoutées. */
  readonly rows: number;
}

/**
 * Un programme de `lines` lignes et son change set : tous les `every` paragraphes, à tour de rôle, une
 * ligne modifiée, deux lignes ajoutées ou une ligne supprimée.
 */
export function syntheticChangeSet(lines: number, every: number): SyntheticChangeSet {
  const before: string[] = ['       PROCEDURE DIVISION.'];
  const after: string[] = ['       PROCEDURE DIVISION.'];
  let differences = 0;
  let added = 0;
  for (let n = 1; before.length < lines; n++) {
    const block = paragraph(n);
    before.push(...block);
    if (n % every !== 0) {
      after.push(...block);
      continue;
    }
    const id = String(n).padStart(5, '0');
    differences++;
    switch ((n / every) % 3) {
      case 1: // une ligne modifiée
        after.push(block[0]!, `           MOVE WS-AUTRE-${id} TO WS-CIBLE-${id}`, ...block.slice(2));
        break;
      case 2: // deux lignes ajoutées
        after.push(...block.slice(0, 3), `           MOVE 1 TO WS-RC-${id}`, `           MOVE 2 TO WS-RS-${id}`, ...block.slice(3));
        added += 2;
        break;
      default: // une ligne supprimée
        after.push(...block.slice(0, 2), ...block.slice(3));
    }
  }
  return { before: text(before), after: text(after), differences, rows: before.length + added };
}

function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join('');
}
