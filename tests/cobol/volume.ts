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

/**
 * Les états successifs d'un programme de `lines` lignes : le programme, puis `edits` retouches, chacune
 * sur un autre jeu de paragraphes. La retouche r touche les paragraphes dont le numéro plus r est un multiple
 * de `every`, à tour de rôle : une ligne modifiée, deux lignes ajoutées ou une ligne supprimée. Tant que
 * `edits` reste sous `every`, deux retouches ne touchent jamais le même paragraphe : rangés en change sets
 * et écarts tiers, les états ne font aucun chevauchement.
 */
export function syntheticStates(lines: number, edits: number, every: number): string[] {
  const blocks: string[][] = [];
  for (let n = 1; 1 + blocks.length * 8 < lines; n++) blocks.push(paragraph(n));
  const states: string[] = [];
  for (let state = 0; state <= edits; state++) {
    const out = ['       PROCEDURE DIVISION.'];
    blocks.forEach((block, index) => {
      const n = index + 1;
      // La seule retouche qui touche ce paragraphe, si elle est déjà faite dans cet état.
      const edit = (every - (n % every)) % every;
      if (edit === 0 || edit > state) return out.push(...block);
      const id = String(n).padStart(5, '0');
      switch (((n + edit) / every) % 3) {
        case 1:
          return out.push(block[0]!, `           MOVE WS-AUTRE-${id} TO WS-CIBLE-${id}`, ...block.slice(2));
        case 2:
          return out.push(...block.slice(0, 3), `           MOVE 1 TO WS-RC-${id}`, `           MOVE 2 TO WS-RS-${id}`, ...block.slice(3));
        default:
          return out.push(...block.slice(0, 2), ...block.slice(3));
      }
    });
    states.push(text(out));
  }
  return states;
}

/** Une chaîne de change sets, telle qu'on la colle, et ce que son outline doit montrer. */
export interface OutlineChain {
  readonly changeSets: readonly { readonly before: string; readonly after: string }[];
  /** Les nœuds de l'outline de chaque côté : divisions, sections et paragraphes. */
  readonly nodes: { readonly reconstructedBase: number; readonly after: number };
  /** Les paragraphes que le Work Item ajoute, supprime et renomme : un renommé est supprimé et ajouté. */
  readonly added: number;
  readonly deleted: number;
  readonly renamed: number;
  /** Les numéros des paragraphes dont le change set 1 modifie une ligne, `MOVE WS-ZONE-n` devenu `MOVE WS-AUTRE-n`. */
  readonly modified: readonly number[];
  /** Le libellé d'un paragraphe au milieu de la zone inchangée, et le nombre de lignes de cette zone. */
  readonly quiet: { readonly paragraph: string; readonly lines: number };
}

/** Les paragraphes d'une section de la PROCEDURE DIVISION, dans `outlineChain`. */
const SECTION_PARAGRAPHS = 20;

/**
 * Un programme fictif de `lines` lignes, à quatre divisions, dont la PROCEDURE DIVISION range les paragraphes de
 * `paragraph` par sections de 20, et la chaîne de deux change sets d'un Work Item qui le retouche : tous les
 * `every` paragraphes, à tour de rôle, une ligne modifiée, un paragraphe ajouté à sa suite, le paragraphe
 * supprimé, ou son en-tête renommé. L'écart tiers réécrit une ligne sur deux de celles que le change set 1 a
 * modifiées (des chevauchements), et le change set 2 retouche la ligne suivante. Les paragraphes qui commencent
 * entre les lignes `quiet.from` et `quiet.to` ne sont pas touchés : le diff net les replie en une seule zone.
 */
export function outlineChain(lines: number, every: number, quiet: { readonly from: number; readonly to: number }): OutlineChain {
  const head = [
    '      * PGMVOL : PROGRAMME FICTIF',
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMVOL.',
    '       ENVIRONMENT DIVISION.',
    '       CONFIGURATION SECTION.',
    '       SOURCE-COMPUTER. IBM-370.',
    '       INPUT-OUTPUT SECTION.',
    '       FILE-CONTROL.',
    '           SELECT F-ENTREE ASSIGN TO ENTREE.',
    '       DATA DIVISION.',
    '       FILE SECTION.',
    '       FD  F-ENTREE.',
    '       01  E-ENREG PIC X(80).',
    '       WORKING-STORAGE SECTION.',
    '       01  WS-DONNEES.',
    ...Array.from({ length: 200 }, (_, i) => `           05 WS-DONNEE-${String(i + 1).padStart(3, '0')} PIC X(8).`),
    '       LINKAGE SECTION.',
    '       01  LK-PARM PIC X(8).',
    '       PROCEDURE DIVISION USING LK-PARM.',
  ];
  // Avant 1, Après 1, Avant 2 et Après 2.
  const states: string[][] = [[...head], [...head], [...head], [...head]];
  // Les quatre divisions, et les sections de l'ENVIRONMENT et de la DATA DIVISION.
  let nodes = 9;
  let added = 0;
  let deleted = 0;
  let renamed = 0;
  const modified: number[] = [];
  let quietParagraph = '';
  for (let n = 1; states[0]!.length < lines; n++) {
    if ((n - 1) % SECTION_PARAGRAPHS === 0) {
      const header = `       S${String((n - 1) / SECTION_PARAGRAPHS + 1).padStart(4, '0')} SECTION.`;
      states.forEach((state) => state.push(header));
      nodes++;
    }
    const at = states[0]!.length;
    const block = paragraph(n);
    const id = String(n).padStart(5, '0');
    states[0]!.push(...block);
    if (at >= quiet.from && at < quiet.to && !quietParagraph && at >= (quiet.from + quiet.to) / 2) quietParagraph = `P${id}-TRAITER`;
    if (n % every !== 0 || (at >= quiet.from && at < quiet.to)) {
      states.slice(1).forEach((state) => state.push(...block));
      nodes++;
      continue;
    }
    const turn = n / every;
    switch (turn % 4) {
      case 1: {
        // Une ligne modifiée, réécrite une fois sur deux par l'écart tiers ; le change set 2 modifie la suivante.
        const moved = `           MOVE WS-AUTRE-${id} TO WS-CIBLE-${id}`;
        const gap = turn % 8 === 1 ? `           MOVE WS-TIERS-${id} TO WS-CIBLE-${id}` : moved;
        states[1]!.push(block[0]!, moved, ...block.slice(2));
        states[2]!.push(block[0]!, gap, ...block.slice(2));
        states[3]!.push(block[0]!, gap, `              ADD 2 TO WS-CPT-${id}`, ...block.slice(3));
        nodes++;
        modified.push(n);
        break;
      }
      case 2: {
        // Un paragraphe ajouté à sa suite.
        const ajout = [`       P${id}-AJOUT.`, `           MOVE 1 TO WS-RC-${id}`, `           MOVE 2 TO WS-RS-${id}.`];
        states.slice(1).forEach((state) => state.push(...block, ...ajout));
        nodes += 2;
        added++;
        break;
      }
      case 3:
        // Le paragraphe supprimé.
        deleted++;
        break;
      default: {
        // L'en-tête renommé.
        const header = `       P${id}-TRAITEMENT.`;
        states.slice(1).forEach((state) => state.push(header, ...block.slice(1)));
        nodes++;
        renamed++;
      }
    }
  }
  const [before1, after1, before2, after2] = states.map(text);
  return {
    changeSets: [
      { before: before1!, after: after1! },
      { before: before2!, after: after2! },
    ],
    // La base reconstituée a les nœuds de l'Avant 1 : l'écart tiers ne touche aucun en-tête.
    nodes: { reconstructedBase: nodes - added + deleted, after: nodes },
    added,
    deleted,
    renamed,
    modified,
    quiet: { paragraph: quietParagraph, lines: Math.min(quiet.to, states[0]!.length) - quiet.from },
  };
}

function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join('');
}
