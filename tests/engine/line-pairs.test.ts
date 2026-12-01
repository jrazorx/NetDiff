// L'appariement des lignes dans une différence et le surlignage par mots entiers (ADR-0005) : les cas du
// prototype d'affichage, réécrits en tests du moteur. COBOL synthétique uniquement.

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type ComparisonOptions, type NetDiff } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';
import { cobol, pgmfact1, pgmfact1Lines } from '../cobol/pgmfact1.ts';

/** Le diff net d'un change set qui remplace les lignes `removed` par les lignes `added`, au milieu de PGMFACT1. */
function netDiffOf(removed: readonly string[], added: readonly string[], options?: ComparisonOptions): NetDiff {
  return computeNetDiff({ changeSets: [{ before: pgmfact1(removed), after: pgmfact1(added) }] }, options);
}

/** Le même, avec des lignes entières, colonnes 1-6 comprises. */
function netDiffOfLines(removed: readonly string[], added: readonly string[]): NetDiff {
  return computeNetDiff({ changeSets: [{ before: text(pgmfact1Lines(removed)), after: text(pgmfact1Lines(added)) }] });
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

  test('des lignes SQL qui ne partagent que des mots SQL ne s’apparient pas', () => {
    // SELECT, FROM et WHERE pèsent 15 caractères sur 21 de chaque côté : comptés, ils apparieraient ces lignes.
    const result = netDiffOf(
      ['     exec sql', '         select nom from t1 where id = 1', '     end-exec'],
      ['     exec sql', '         select tx from t2 where cd = 2', '         select lb from t3 where no = 3', '     end-exec'],
    );

    expect(result.pairs).toEqual([[]]);
  });

  test('une variable hôte compte comme le nom de donnée COBOL qu’elle est', () => {
    const result = netDiffOf(
      ['     move ws-cli-remise to ws-taux-remise'],
      ['     exec sql', '         select cli_remise into :ws-cli-remise from tclient', '     end-exec'],
    );

    expect(pairedLines(result)).toEqual([
      { base: 'move ws-cli-remise to ws-taux-remise', after: 'select cli_remise into :ws-cli-remise from tclient' },
    ]);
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

  test('une variable hôte qui porte un marqueur :XXXXXX: est un seul mot ; son indicateur reste un mot à part', () => {
    const result = netDiffOf(
      ['     exec sql select nom into :ws-:PFX:-nom:ws-ind end-exec'],
      ['     exec sql select nom into :ws-:PFX:-nom-cli:ws-ind end-exec'],
    );

    expect(pairsOf(result)[0]).toMatchObject({ removed: [':ws-:PFX:-nom'], added: [':ws-:PFX:-nom-cli'] });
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

describe('les toggles', () => {
  const IGNORE_CASE: ComparisonOptions = { ignoreWhitespace: false, ignoreCase: true };
  const IGNORE_SPACES: ComparisonOptions = { ignoreWhitespace: true, ignoreCase: false };
  const words = (result: NetDiff) => pairsOf(result).map(({ removed, added }) => ({ removed, added }));

  test('avec « Ignorer la casse », un mot dont seule la casse change n’est pas surligné', () => {
    const removed = ['     MOVE WS-A TO WS-B'];
    const added = ['     move ws-a to ws-c'];

    expect(words(netDiffOf(removed, added))).toEqual([
      { removed: ['MOVE', 'WS-A', 'TO', 'WS-B'], added: ['move', 'ws-a', 'to', 'ws-c'] },
    ]);
    expect(words(netDiffOf(removed, added, IGNORE_CASE))).toEqual([{ removed: ['WS-B'], added: ['ws-c'] }]);
  });

  test('avec « Ignorer la casse », la casse changée dans un littéral reste surlignée', () => {
    const result = netDiffOf(["     display 'Fin normale' ws-a"], ["     DISPLAY 'FIN NORMALE' WS-B"], IGNORE_CASE);

    expect(words(result)).toEqual([{ removed: ['Fin', 'normale', 'ws-a'], added: ['FIN', 'NORMALE', 'WS-B'] }]);
  });

  test('avec « Ignorer les espaces », des blancs changés ne sont jamais surlignés', () => {
    const removed = ['     move ws-a  to ws-b'];
    const added = ['     move ws-a to ws-c'];

    expect(words(netDiffOf(removed, added))).toEqual([{ removed: ['  ', 'ws-b'], added: [' ', 'ws-c'] }]);
    expect(words(netDiffOf(removed, added, IGNORE_SPACES))).toEqual([{ removed: ['ws-b'], added: ['ws-c'] }]);
  });

  test('l’appariement ne dépend pas des toggles : la ressemblance ignore déjà la casse et les espaces', () => {
    const removed = ['     MOVE WS-MONTANT TO WS-TOTAL'];
    const added = ["D    display 'trace'", '     move   ws-montant to  ws-total-t0007'];

    for (const options of [undefined, IGNORE_CASE, IGNORE_SPACES]) {
      expect(pairedLines(netDiffOf(removed, added, options))).toEqual([
        { base: 'MOVE WS-MONTANT TO WS-TOTAL', after: 'move   ws-montant to  ws-total-t0007' },
      ]);
    }
  });
});

describe('les lignes D se comparent comme du code des deux côtés (pb2)', () => {
  const IGNORE_SPACES: ComparisonOptions = { ignoreWhitespace: true, ignoreCase: false };
  const IGNORE_CASE: ComparisonOptions = { ignoreWhitespace: false, ignoreCase: true };

  /** Le côté du change set qui a la clause `WITH DEBUGGING MODE` : l'Avant, l'Après, ou les deux. */
  type DebuggingMode = 'avant' | 'après' | 'les deux';

  /** Un programme fictif autour d'un bloc de lignes écrites à partir de la colonne 7, avec ou sans la clause. */
  function debugProgram(block: readonly string[], debuggingMode: boolean): string {
    return text([
      '       IDENTIFICATION DIVISION.',
      '       PROGRAM-ID. PGMDBG3.',
      '       ENVIRONMENT DIVISION.',
      '       CONFIGURATION SECTION.',
      `       SOURCE-COMPUTER. IBM-3090${debuggingMode ? ' WITH DEBUGGING MODE' : ''}.`,
      '       PROCEDURE DIVISION.',
      '       P0100-DEBUT.',
      ...block.map(cobol),
      '           GOBACK.',
    ]);
  }

  /** Le diff net d'un change set qui remplace les lignes `removed` par `added`, la clause du côté `debuggingMode`. */
  function debugNetDiff(removed: readonly string[], added: readonly string[], debuggingMode: DebuggingMode, options?: ComparisonOptions) {
    const before = debugProgram(removed, debuggingMode !== 'après');
    const after = debugProgram(added, debuggingMode !== 'avant');
    return computeNetDiff({ changeSets: [{ before, after }] }, options);
  }

  /** Les paires de la dernière différence, celle du bloc, lues comme du texte : leurs deux lignes, et les mots surlignés de chacune. */
  function blockPairs(result: NetDiff) {
    return result.pairs.at(-1)!.map((pair) => {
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

  const words = (result: NetDiff) => blockPairs(result).map(({ removed, added }) => ({ removed, added }));

  test.each<DebuggingMode>(['après', 'avant'])(
    'ligne D modifiée, clause seulement dans l’%s : avec « Ignorer les espaces », seuls les noms changés sont surlignés, jamais les espaces d’un littéral inchangé',
    (debuggingMode) => {
      const result = debugNetDiff(
        ["D    display 'trace montant : ' ws-mt-ht"],
        ["D    display 'trace montant : ' ws-mt-ttc"],
        debuggingMode,
        IGNORE_SPACES,
      );

      expect(words(result)).toEqual([{ removed: ['ws-mt-ht'], added: ['ws-mt-ttc'] }]);
    },
  );

  test.each<DebuggingMode>(['après', 'avant'])(
    'ligne D modifiée, clause seulement dans l’%s : avec « Ignorer la casse », seuls les noms changés sont surlignés, jamais la casse d’un littéral inchangé',
    (debuggingMode) => {
      const result = debugNetDiff(
        ["D    DISPLAY 'trace montant' WS-MT-HT"],
        ["D    display 'trace montant' WS-MT-TTC"],
        debuggingMode,
        IGNORE_CASE,
      );

      expect(words(result)).toEqual([{ removed: ['WS-MT-HT'], added: ['WS-MT-TTC'] }]);
    },
  );

  test('un bloc déséquilibré de lignes D (2 → 3) s’apparie de la même façon, que le mode debug soit d’un seul côté ou des deux', () => {
    const removed = ["D    display 'trace montant : ' ws-mt-ht", "D    display 'trace remise : ' ws-remise"];
    const added = [
      "D    display 'trace montant : ' ws-mt-ht-t0007",
      "D    display 'trace taux : ' ws-taux-t0007",
      "D    display 'trace remise : ' ws-remise-t0007",
    ];

    for (const options of [undefined, IGNORE_SPACES, IGNORE_CASE]) {
      const bothSides = blockPairs(debugNetDiff(removed, added, 'les deux', options));
      expect(bothSides).toEqual([
        {
          base: "D    display 'trace montant : ' ws-mt-ht",
          after: "D    display 'trace montant : ' ws-mt-ht-t0007",
          removed: ['ws-mt-ht'],
          added: ['ws-mt-ht-t0007'],
        },
        {
          base: "D    display 'trace remise : ' ws-remise",
          after: "D    display 'trace remise : ' ws-remise-t0007",
          removed: ['ws-remise'],
          added: ['ws-remise-t0007'],
        },
      ]);
      expect(blockPairs(debugNetDiff(removed, added, 'après', options))).toEqual(bothSides);
      expect(blockPairs(debugNetDiff(removed, added, 'avant', options))).toEqual(bothSides);
    }
  });
});
