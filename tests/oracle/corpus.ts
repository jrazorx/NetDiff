// Le corpus fixe de l'oracle `git diff --histogram` : des paires Avant / Après de COBOL synthétique,
// toutes reproductibles (graines fixes). Les lignes ont leurs colonnes 1-6 à blanc, rien au-delà de
// la colonne 72 et aucun espace de fin : git, qui compare les lignes entières, voit alors les mêmes
// lignes égales que NetDiff, qui compare les clés.

import { LESS_INDENTED, MORE_INDENTED_FIRST, pb1Pair } from '../cobol/pb1.ts';
import { PGM0_LINES } from '../cobol/pgm0.ts';
import { drawLines, editProgram, paragraph, seededRandom, syntheticProgram } from '../cobol/synthetic.ts';

export interface OraclePair {
  readonly name: string;
  readonly family: 'référence' | 'éditions réalistes' | 'lignes répétitives' | 'grandes sources';
  readonly before: readonly string[];
  readonly after: readonly string[];
}

const STAR = '      *';
const PERIOD = '           .';
const SEPARATOR = '      *----------------------------------------------------------------*';

function errorBlock(condition: string, code: string): string[] {
  return [`           IF ${condition}`, `              MOVE '${code}' TO WS-ERR`, '              PERFORM 9000-ERREUR', '           END-IF'];
}

function spacesCheck(name: string, cleared: string): string[] {
  return [`           IF ${name} = SPACES`, `              MOVE SPACES TO ${cleared}`, '              PERFORM 9000-ERREUR', '           END-IF'];
}

function separatedParagraph(name: string, value: string): string[] {
  return [SEPARATOR, `       ${name}.`, SEPARATOR, `           MOVE ${value} TO WS-LIB`, '           PERFORM 9000-ERREUR', PERIOD, STAR];
}

/** Les cas de référence : ceux de la recherche (expériences e1 à e8 et famille G), ceux des tests du moteur et le cas pb1 de la spec v1.1. */
function referencePairs(): OraclePair[] {
  const pairs: Array<Omit<OraclePair, 'family'>> = [];
  const head = PGM0_LINES.slice(0, 13);
  const tail = PGM0_LINES.slice(17);

  pairs.push({
    name: 'e1 / G1 : bloc IF entre deux blocs semblables',
    before: [...head, ...errorBlock('WS-CODE = SPACES', 'E001'), ...errorBlock('WS-MONTANT < ZERO', 'E002'), ...tail],
    after: [...head, ...errorBlock('WS-CODE = SPACES', 'E001'), ...errorBlock('WS-DATE = SPACES', 'E003'), ...errorBlock('WS-MONTANT < ZERO', 'E002'), ...tail],
  });

  const separatedHead = ['       PROCEDURE DIVISION.', '       0000-PRINCIPAL.', '           PERFORM 2000-A', '           GOBACK', PERIOD, STAR];
  pairs.push({
    name: 'e2 / G2 : paragraphe devant un paragraphe semblable',
    before: [...separatedHead, ...separatedParagraph('2000-A', 'SPACES'), ...separatedParagraph('3000-B', 'ZERO')],
    after: [...separatedHead, ...separatedParagraph('2000-A', 'SPACES'), ...separatedParagraph('2500-C', 'LOW-VALUE'), ...separatedParagraph('3000-B', 'ZERO')],
  });

  pairs.push({
    name: 'e3 : réécriture du corps d’un paragraphe',
    before: PGM0_LINES,
    after: [...PGM0_LINES.slice(0, 13), '           EVALUATE TRUE', '           WHEN WS-CODE = SPACES', "              MOVE 'E001' TO WS-ERR", '              PERFORM 9000-ERREUR', '           WHEN OTHER', '              ADD 1 TO WS-CPT', '           END-EVALUATE', ...PGM0_LINES.slice(18)],
  });

  pairs.push({
    name: 'e4 / H1 : 2000-TRAITER déplacé en fin de source',
    before: PGM0_LINES,
    after: [...PGM0_LINES.slice(0, 12), ...PGM0_LINES.slice(20), ...PGM0_LINES.slice(19, 20), ...PGM0_LINES.slice(12, 19)],
  });

  const pattern = [STAR, PERIOD, STAR, STAR, STAR, PERIOD, STAR, STAR, STAR];
  for (const at of [2, 3, 4, 6]) {
    pairs.push({
      name: `e5 / G4 : motif * . * * * . * * *, ligne ${at + 1} remplacée`,
      before: pattern,
      after: pattern.map((line, index) => (index === at ? '           MOVE ZERO TO WS-X' : line)),
    });
  }

  const pair = (value: string) => [`           MOVE ${value} TO WS-LIB`, PERIOD];
  pairs.push({
    name: 'e7 / G3 : six MOVE SPACES / . dont le 4ᵉ change',
    before: ['       1000-INIT.', ...[1, 2, 3, 4, 5, 6].flatMap(() => pair('SPACES'))],
    after: ['       1000-INIT.', ...[1, 2, 3, 4, 5, 6].flatMap((n) => pair(n === 4 ? 'LOW-VALUE' : 'SPACES'))],
  });

  const read = (name: string, file: string) => [`       ${name}.`, `           READ ${file}`, PERIOD, STAR];
  pairs.push({
    name: 'e8 : paragraphe entre deux paragraphes séparés par *',
    before: ['       PROCEDURE DIVISION.', STAR, ...read('2100-LIRE-A', 'FA'), ...read('2200-LIRE-B', 'FB')],
    after: ['       PROCEDURE DIVISION.', STAR, ...read('2100-LIRE-A', 'FA'), ...read('2150-LIRE-C', 'FC'), ...read('2200-LIRE-B', 'FB')],
  });

  pairs.push({
    name: 'PARA-3000 ajouté en fin de source',
    before: PGM0_LINES,
    after: [...PGM0_LINES, STAR, '       3000-CONTROLER.', ...errorBlock('WS-MONTANT < ZERO', 'E002'), PERIOD],
  });

  pairs.push({
    name: 'I1 : réécriture complète',
    before: PGM0_LINES,
    after: ['       PROCEDURE DIVISION.', '       0000-PRINCIPAL.', '           PERFORM 1500-NOUVEAU', '           GOBACK', PERIOD, STAR, '       1500-NOUVEAU.', '           INITIALIZE WS-ZONES', PERIOD],
  });

  const init = ['       PROCEDURE DIVISION.', '       1000-INIT.', '           MOVE SPACES TO WS-CLIENT', PERIOD, STAR];
  const error = ['       9000-ERREUR.', '           DISPLAY WS-ERR', PERIOD];
  pairs.push({
    name: 'histogram ≠ Myers : bloc supprimé et paragraphe ajouté',
    before: [...init, '       1100-TRAITER.', ...spacesCheck('WS-CLIENT', 'WS-LIB'), ...spacesCheck('WS-COMPTE', 'WS-COMPTE'), PERIOD, STAR, ...error],
    after: [...init, '       1100-TRAITER.', ...spacesCheck('WS-COMPTE', 'WS-COMPTE'), PERIOD, STAR, '       1200-CONTROLER.', '           MOVE ZERO TO WS-TOTAL', ...spacesCheck('WS-COMPTE', 'WS-LIB'), PERIOD, STAR, ...error],
  });

  const block = ['           MOVE SPACES TO WS-LIB', '           MOVE ZERO TO WS-CPT', '           ADD 1 TO WS-CPT'];
  const shifted = [...block, '           MOVE SPACES TO WS-LIB-1', '           MOVE SPACES TO WS-LIB-2', '           MOVE SPACES TO WS-LIB-3', block[1]!, '           ADD 1 TO WS-TOTAL', ...block];
  pairs.push({ name: 'git t4074 : re-diff après glissement, ajout', before: [...block, ...block, ...block], after: shifted });
  pairs.push({ name: 'git t4074 : re-diff après glissement, suppression', before: shifted, after: [...block, ...block, ...block] });

  const pb1: Array<[string, readonly string[], readonly string[]]> = [
    ['pb1 : bloc IF ajouté sous un bloc de même fin, PERFORM et END-IF moins indentés plus haut', LESS_INDENTED, ['']],
    ['pb1 : PERFORM et END-IF moins indentés plus haut, sans ligne blanche', LESS_INDENTED, []],
    ['pb1 : bloc IF ajouté sous un bloc de même fin, premier END-IF plus indenté', MORE_INDENTED_FIRST, ['']],
    ['pb1 : premier END-IF plus indenté, sans ligne blanche', MORE_INDENTED_FIRST, []],
  ];
  for (const [name, upper, separator] of pb1) {
    const { before, after } = pb1Pair(upper, separator);
    pairs.push({ name, before, after });
  }

  return pairs.map((p) => ({ ...p, family: 'référence' }));
}

/** Comme l'expérience aléatoire de la recherche : des programmes de 12 paragraphes, de 1 à 4 éditions réalistes. */
function realisticPairs(count: number): OraclePair[] {
  return Array.from({ length: count }, (_, i) => {
    const random = seededRandom(1000 + i);
    const before = ['       PROCEDURE DIVISION.', ...Array.from({ length: 12 }, (_, p) => paragraph(random, p + 1)).flat()];
    const after = editProgram(random, before, 1 + Math.floor(random() * 4));
    return { name: `programme ${i + 1}`, family: 'éditions réalistes', before, after };
  });
}

/** De petits textes tirés de quelques lignes répétées : glissements, fusions et repli Myers. */
function repetitivePairs(count: number): OraclePair[] {
  const vocabulary = [STAR, PERIOD, '           END-IF', '           PERFORM 9000-ERREUR', '           MOVE SPACES TO WS-LIB'];
  return Array.from({ length: count }, (_, i) => {
    const random = seededRandom(5000 + i);
    const words = vocabulary.slice(0, 2 + Math.floor(random() * (vocabulary.length - 1)));
    const before = drawLines(random, words, 10 + Math.floor(random() * 150));
    const after = [...before];
    const edits = 1 + Math.floor(random() * 6);
    for (let k = 0; k < edits; k++) {
      const at = Math.floor(random() * (after.length + 1));
      const r = random();
      if (r < 0.4) after.splice(at, 0, ...drawLines(random, words, 1 + Math.floor(random() * 3)));
      else if (r < 0.7) after.splice(at, 1 + Math.floor(random() * 3));
      else after.splice(at, 1, '           MOVE ZERO TO WS-CPT');
    }
    return { name: `texte répétitif ${i + 1}`, family: 'lignes répétitives', before, after };
  });
}

function largePairs(count: number): OraclePair[] {
  return Array.from({ length: count }, (_, i) => {
    const random = seededRandom(9000 + i);
    const before = syntheticProgram(random, 5_000);
    return { name: `source de 5 000 lignes ${i + 1}`, family: 'grandes sources', before, after: editProgram(random, before, 50) };
  });
}

export function oracleCorpus(): OraclePair[] {
  return [...referencePairs(), ...realisticPairs(300), ...repetitivePairs(150), ...largePairs(10)];
}
