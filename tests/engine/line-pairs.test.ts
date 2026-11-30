// L'appariement des lignes dans une différence et le surlignage par mots entiers (ADR-0005) : les cas du
// prototype d'affichage, réécrits en tests du moteur. COBOL synthétique uniquement : le programme
// fictif PGMFACT1 du prototype, en minuscules comme le code que montre le comparateur RDz.

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type NetDiff } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';

/** Une ligne écrite à partir de la colonne 7 (indicateur), colonnes 1-6 à blanc. */
const cobol = (line: string) => `      ${line}`;

/** Le contexte inchangé autour du bloc changé : des lignes toutes distinctes, pour que le diff isole le bloc. */
const HEAD = [' procedure division.', ' p0100-debut.', '     perform p0120-calcul-ht', '     .'];
const TAIL = ['     write enreg-edition from ws-ligne-edition', '     .', ' p0990-fin.', '     goback', '     .'];

/** Le diff net d'un change set qui remplace les lignes `removed` par les lignes `added`, au milieu de PGMFACT1. */
function netDiffOf(removed: readonly string[], added: readonly string[]): NetDiff {
  return netDiffOfLines(removed.map(cobol), added.map(cobol));
}

/** Le même, avec des lignes entières, colonnes 1-6 comprises. */
function netDiffOfLines(removed: readonly string[], added: readonly string[]): NetDiff {
  const before = [...HEAD.map(cobol), ...removed, ...TAIL.map(cobol)];
  const after = [...HEAD.map(cobol), ...added, ...TAIL.map(cobol)];
  return computeNetDiff({ changeSets: [{ before: text(before), after: text(after) }] });
}

/** Le texte d'une ligne dans ses colonnes 7 à 72, sans blancs autour. */
const code = (line: string) => line.slice(6, 72).trim();

/** Les paires de la seule différence, lues comme du texte : leurs deux lignes, et les mots surlignés de chacune. */
function pairsOf(result: NetDiff) {
  expect(result.differences).toHaveLength(1);
  return result.pairs[0]!.map((pair) => {
    const baseLine = result.reconstructedBase[pair.base]!;
    const afterLine = result.after[pair.after]!;
    return {
      base: code(baseLine),
      after: code(afterLine),
      removed: pair.removed.map(({ start, end }) => baseLine.slice(start, end)),
      added: pair.added.map(({ start, end }) => afterLine.slice(start, end)),
    };
  });
}

/** Les deux lignes de chaque paire de la seule différence. */
const pairedLines = (result: NetDiff) => pairsOf(result).map(({ base, after }) => ({ base, after }));

describe('bloc déséquilibré : appariement par ressemblance', () => {
  test('une ligne D insérée au-dessus d’un MOVE modifié : 1 ajoutée, puis 1 modifiée', () => {
    const result = netDiffOf(
      ['     move ws-mt-ht to ws-edit-mt'],
      ["D    display 'p0420 mt-ht=' ws-mt-ht", '     move ws-mt-ht to ws-edit-mt-ht'],
    );

    expect(pairedLines(result)).toEqual([{ base: 'move ws-mt-ht to ws-edit-mt', after: 'move ws-mt-ht to ws-edit-mt-ht' }]);
  });

  test('une requête SQL prolongée puis une variable hôte ajoutée : 2 lignes modifiées, puis 1 ajoutée', () => {
    const result = netDiffOf(
      [
        '     exec sql',
        '         select cli_nom, cli_remise',
        '           into :ws-cli-nom, :ws-cli-remise',
        '           from tclient',
        '     end-exec',
      ],
      [
        '     exec sql',
        '         select cli_nom, cli_remise, cli_taux_t0007',
        '           into :ws-cli-nom, :ws-cli-remise,',
        '                :ws-t0007-taux',
        '           from tclient',
        '     end-exec',
      ],
    );

    expect(pairsOf(result)).toEqual([
      {
        base: 'select cli_nom, cli_remise',
        after: 'select cli_nom, cli_remise, cli_taux_t0007',
        removed: [],
        added: [', cli_taux_t0007'],
      },
      { base: 'into :ws-cli-nom, :ws-cli-remise', after: 'into :ws-cli-nom, :ws-cli-remise,', removed: [], added: [','] },
    ]);
  });

  test('3 suites de nature différente, une suppression, une paire et des ajouts : la différence reste appariée', () => {
    const result = netDiffOf(
      ['     initialize ws-cumuls', '     move ws-qte to ws-cumul-qte'],
      ['     move ws-qte to ws-cumul-qte-t0007', '     perform p0450-remise', '     add 1 to ws-nb-remises'],
    );

    expect(pairedLines(result)).toEqual([{ base: 'move ws-qte to ws-cumul-qte', after: 'move ws-qte to ws-cumul-qte-t0007' }]);
  });

  test('des MOVE qui ne partagent que des mots réservés ne s’apparient pas', () => {
    // MOVE SPACES TO pèse 12 caractères sur 18 de chaque côté : compté, il apparierait ces lignes.
    const result = netDiffOf(['     move spaces to ws-lib'], ['     move spaces to ws-err', '     move spaces to ws-cpt']);

    expect(result.pairs).toEqual([[]]);
  });

  test('la ressemblance ignore les colonnes 1-6 et 73-80, la casse et les espaces', () => {
    const result = netDiffOfLines(
      [`${'000100     MOVE WS-MONTANT TO WS-TOTAL'.padEnd(72)}PGMFACT1`],
      ["      D    display 'trace'", '           move   ws-montant to  ws-total-t0007'],
    );

    expect(pairedLines(result)).toEqual([
      { base: 'MOVE WS-MONTANT TO WS-TOTAL', after: 'move   ws-montant to  ws-total-t0007' },
    ]);
  });

  test('la ressemblance ignore la colonne 7 : une ligne mise en commentaire reste appariée au code qu’elle était', () => {
    const result = netDiffOf(['     move ws-a to ws-b'], ['*    move ws-a to ws-b', '     move ws-a to ws-c']);

    expect(pairsOf(result)).toEqual([
      { base: 'move ws-a to ws-b', after: '*    move ws-a to ws-b', removed: [' '], added: ['*'] },
    ]);
  });
});

describe('différence montrée entière, sans surlignage', () => {
  test('un IF réécrit en EVALUATE : les paires s’émietteraient en plus de 3 suites', () => {
    const result = netDiffOf(
      ["     if ws-top-client = 'o'", '        move ws-cli-cat to ws-edit-cat', '        perform p0431-categorie-std', '     end-if'],
      [
        '     evaluate true',
        "        when ws-top-client = 'o'",
        '           move ws-cli-cat-t0007 to ws-edit-cat',
        '           perform p0432-categorie-t0007',
        '     end-evaluate',
      ],
    );

    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 4, end: 8 }, after: { start: 4, end: 9 } },
    ]);
    expect(result.pairs).toEqual([[]]);
  });

  test('un bloc déséquilibré de plus de 400 couples de lignes n’est pas apparié', () => {
    // Chaque ligne modifiée ressemble à sa version d'avant ; une ligne est ajoutée à la fin du bloc.
    const block = (lines: number) => ({
      removed: Array.from({ length: lines }, (_, k) => `     move ws-zone-${k} to ws-cible-${k}`),
      added: [...Array.from({ length: lines }, (_, k) => `     move ws-zone-${k} to ws-cible-${k}-t0007`), '     continue'],
    });
    const small = block(19); // 19 × 20 = 380 couples
    const large = block(20); // 20 × 21 = 420 couples

    expect(netDiffOf(small.removed, small.added).pairs[0]).toHaveLength(19);
    expect(netDiffOf(large.removed, large.added).pairs).toEqual([[]]);
  });

  test('des MOVE réécrits sans rapport entre eux : aucune paire trouvée', () => {
    const result = netDiffOf(
      ['     move ws-qte to ws-cumul-qte', '     move ws-mt-ht to ws-cumul-ht'],
      ['     initialize ws-cumuls', '     move zero to ws-cumul-remise', '     move ws-mt-ttc to ws-cumul-ttc'],
    );

    expect(result.pairs).toEqual([[]]);
  });
});

describe('bloc équilibré : appariement par position', () => {
  test('1 → 1 : une modification, dont seul le mot changé est surligné', () => {
    const result = netDiffOf(['     move 30 to ws-delai-paiement'], ['     move 45 to ws-delai-paiement']);

    expect(pairsOf(result)).toEqual([
      { base: 'move 30 to ws-delai-paiement', after: 'move 45 to ws-delai-paiement', removed: ['30'], added: ['45'] },
    ]);
  });

  test('un mot retiré et le mot ajouté qui le remplace forment un même groupe : chacun est le vis-à-vis de l’autre', () => {
    const result = netDiffOf(['     move 30 to ws-delai-paiement'], ['     move 45 to ws-delai']);

    const [pair] = result.pairs[0]!;
    expect(pair!.removed.map(({ group }) => group)).toEqual([0, 1]);
    expect(pair!.added.map(({ group }) => group)).toEqual([0, 1]);
  });

  test('un nom prolongé est surligné comme un mot entier, tirets compris, jamais par fragment', () => {
    const result = netDiffOf(['     if ws-cpt > 10'], ['     if ws-cpt-t0007 not < ws-seuil-remise']);

    expect(pairsOf(result)).toEqual([
      {
        base: 'if ws-cpt > 10',
        after: 'if ws-cpt-t0007 not < ws-seuil-remise',
        removed: ['ws-cpt', '>', '10'],
        added: ['ws-cpt-t0007', 'not', '< ws-seuil-remise'],
      },
    ]);
  });

  test('un nom qui porte un marqueur :XXXXXX: est un seul mot', () => {
    const result = netDiffOf(['     05  :PFX:-code       pic x(4).'], ['     05  :PFX:-code-pays  pic x(4).']);

    expect(pairsOf(result)[0]).toMatchObject({ removed: [':PFX:-code'], added: [':PFX:-code-pays'] });
  });

  test('des blancs changés ne sont surlignés que s’ils sont seuls à changer', () => {
    const result = netDiffOf(['     move ws-a  to ws-b'], ['     move ws-a to ws-b']);

    expect(pairsOf(result)[0]).toMatchObject({ removed: ['  '], added: [' '] });
  });

  test('dans un littéral et dans un commentaire, ce sont les mots du texte qui sont surlignés', () => {
    const result = netDiffOf(
      ["     display 'Fin normale de pgmfact1'", '*    remise accordee au client'],
      ["     display 'Fin anormale de pgmfact1'", '*    remise commerciale accordee au client'],
    );

    expect(pairsOf(result).map(({ removed, added }) => ({ removed, added }))).toEqual([
      { removed: ['normale'], added: ['anormale'] },
      { removed: [], added: ['commerciale'] },
    ]);
  });
});
