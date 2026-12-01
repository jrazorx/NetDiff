// Les toggles « Ignorer les espaces » et « Ignorer la casse » (spec, stories 87 à 92 ; ADR-0003) : ils
// changent la clé de comparaison de chaque ligne, hors des littéraux repérés par l'analyseur lexical,
// pour tout le calcul. Repères dans PGM0 (indices à partir de 0) : 14 MOVE 'E001' TO WS-ERR,
// 17 ADD 1 TO WS-CPT.

import { fc, test as propertyTest } from '@fast-check/vitest';
import { describe, expect, test } from 'vitest';
import { computeNetDiff, type ComparisonOptions, type NetDiff } from '../../src/engine/index.ts';
import { chainScript, runModel } from '../cobol/chain-model.ts';
import { at, LESS_INDENTED, MORE_INDENTED_FIRST, pb1Pair } from '../cobol/pb1.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { chainOf, changes, inserted, nested, replaced, zoneB } from './chain-notation.ts';

const IGNORE_SPACES: ComparisonOptions = { ignoreWhitespace: true, ignoreCase: false };
const IGNORE_CASE: ComparisonOptions = { ignoreWhitespace: false, ignoreCase: true };
const BOTH: ComparisonOptions = { ignoreWhitespace: true, ignoreCase: true };

/** La ligne, qui doit aller exactement jusqu'à la colonne 72. */
function toColumn72(line: string): string {
  expect(line).toHaveLength(72);
  return line;
}

function netDiff(before: readonly string[], after: readonly string[], options?: ComparisonOptions) {
  return computeNetDiff({ changeSets: [{ before: text(before), after: text(after) }] }, options);
}

describe('« Ignorer les espaces »', () => {
  test('une différence d’espaces seulement disparaît', () => {
    const after = replaced(replaced(PGM0_LINES, 17, nested('ADD 1 TO WS-CPT')), 14, nested("MOVE  'E001'   TO WS-ERR"));

    expect(changes(netDiff(PGM0_LINES, after))).toEqual([
      "-MOVE 'E001' TO WS-ERR",
      "+MOVE  'E001'   TO WS-ERR",
      '-ADD 1 TO WS-CPT',
      '+ADD 1 TO WS-CPT',
    ]);
    expect(netDiff(PGM0_LINES, after, IGNORE_SPACES).differences).toEqual([]);
  });

  test('un bloc inséré garde sa place : l’indentation qui la choisit reste celle des lignes, comme dans git diff -w', () => {
    const block = [zoneB('IF WS-A = 1'), `${zoneB('')}    MOVE 1 TO WS-X`, zoneB('END-IF')];
    const before = ['       1000-INIT.', ...block, zoneB('.')];
    const after = ['       1000-INIT.', ...block, ...block, zoneB('.')];

    const expected = [{ kind: 'addition', base: { start: 1, end: 1 }, after: { start: 1, end: 4 } }];
    expect(netDiff(before, after).differences).toEqual(expected);
    expect(netDiff(before, after, IGNORE_SPACES).differences).toEqual(expected);
  });
});

// Le cas pb1 (spec v1.1, stories 1 à 6 ; tests/cobol/pb1.ts) : un bloc `IF … END-IF` ajouté sous un autre qui
// finit par les mêmes lignes. C'est l'indentation réelle de ses lignes qui place l'ajout, comme dans git diff -w,
// même quand une ligne de même texte est indentée autrement ailleurs dans la source.
describe('le placement d’une différence suit l’indentation de chacune de ses lignes (pb1)', () => {
  /** La paire pb1 et le diff attendu : l'ajout du séparateur au second END-IF, sous le premier bloc entier. */
  function pb1(...args: Parameters<typeof pb1Pair>) {
    const { before, after, added } = pb1Pair(...args);
    return { before, after, expected: [{ kind: 'addition', base: { start: added.start, end: added.start }, after: added }] };
  }

  test('sous une ligne PERFORM moins indentée plus haut, l’ajout va de la ligne blanche au second END-IF, avec et sans « Ignorer les espaces »', () => {
    const { before, after, expected } = pb1(LESS_INDENTED, ['']);

    expect(netDiff(before, after).differences).toEqual(expected);
    expect(netDiff(before, after, IGNORE_SPACES).differences).toEqual(expected);
  });

  test.each([
    ['sans ligne blanche entre les deux blocs', LESS_INDENTED, []],
    ['quand le premier END-IF de la source est plus indenté que les autres', MORE_INDENTED_FIRST, ['']],
    ['quand le premier END-IF de la source est plus indenté que les autres, sans ligne blanche', MORE_INDENTED_FIRST, []],
  ])('%s, l’ajout est le second bloc entier, avec et sans « Ignorer les espaces »', (_, upper, separator) => {
    const { before, after, expected } = pb1(upper, separator);

    expect(netDiff(before, after).differences).toEqual(expected);
    expect(netDiff(before, after, IGNORE_SPACES).differences).toEqual(expected);
  });

  test('avec « Ignorer la casse », seul ou avec « Ignorer les espaces », la même règle place l’ajout, quand c’est la casse qui rend ses lignes égales à d’autres', () => {
    // Plus haut, les lignes moins indentées sont en minuscules ; le second bloc finit en minuscules.
    const upper = LESS_INDENTED.map((line) => line.toLowerCase());
    for (const separator of [[''], []]) {
      const { before, after, expected } = pb1(upper, separator, ['perform err-prc', 'end-if']);

      expect(netDiff(before, after).differences).toEqual(expected);
      expect(netDiff(before, after, IGNORE_CASE).differences).toEqual(expected);
      expect(netDiff(before, after, BOTH).differences).toEqual(expected);
    }
  });

  test('le long de la chaîne, un tiers qui modifie le premier bloc ne touche pas au code du Work Item, avec et sans « Ignorer les espaces »', () => {
    const { before: before1, after: after1 } = pb1([zoneB('PERFORM ERR-Prc')], []);
    // Le tiers change l'appel du premier bloc ; le change set 2 du Work Item change ensuite le paragraphe ERR-Prc.
    const firstCall = (lines: readonly string[]) => lines.indexOf(at(18, 'PERFORM ERR-Prc'));
    const before2 = replaced(after1, firstCall(after1), at(18, 'PERFORM LOG-Prc'));
    const after2 = replaced(before2, before2.indexOf(zoneB('DISPLAY WS-ERR')), zoneB('DISPLAY WS-ERR WS-CODE'));
    const chain = chainOf(before1, after1, before2, after2);

    const expected = [
      '+IF WS-DATE = SPACES',
      "+MOVE 'E002' TO WS-ERR",
      '+PERFORM ERR-Prc',
      '+END-IF',
      '-DISPLAY WS-ERR',
      '+DISPLAY WS-ERR WS-CODE',
    ];
    for (const options of [undefined, IGNORE_SPACES]) {
      const result = computeNetDiff(chain, options);
      expect(changes(result)).toEqual(expected);
      expect(result.reconstructedBase).toEqual(replaced(before1, firstCall(before1), at(18, 'PERFORM LOG-Prc')));
      expect(result.overlaps).toEqual([]);
    }
  });
});

describe('« Ignorer la casse »', () => {
  test('une différence de casse seulement disparaît', () => {
    const after = replaced(replaced(PGM0_LINES, 21, zoneB('Display Ws-Err')), 8, zoneB('move spaces to ws-lib'));

    expect(changes(netDiff(PGM0_LINES, after))).toEqual([
      '-MOVE SPACES TO WS-LIB',
      '+move spaces to ws-lib',
      '-DISPLAY WS-ERR',
      '+Display Ws-Err',
    ]);
    expect(netDiff(PGM0_LINES, after, IGNORE_CASE).differences).toEqual([]);
  });
});

describe('les littéraux', () => {
  test('des espaces ou une casse changés dans un littéral restent une différence, avec les deux toggles', () => {
    const before = replaced(PGM0_LINES, 21, zoneB("DISPLAY 'Erreur : ' WS-ERR"));
    const after = replaced(replaced(before, 21, zoneB("display  'Erreur :  '  ws-err")), 14, nested("move 'e001' to ws-err"));

    expect(changes(netDiff(before, after, BOTH))).toEqual([
      "-MOVE 'E001' TO WS-ERR",
      "+move 'e001' to ws-err",
      "-DISPLAY 'Erreur : ' WS-ERR",
      "+display  'Erreur :  '  ws-err",
    ]);
  });

  test('le texte continué d’un littéral sur sa ligne de suite reste un littéral, y compris après un délimiteur doublé en colonne 72', () => {
    // Littéral resté ouvert en colonne 72, puis fermé en colonne 72 : la ligne de suite commence alors
    // par deux délimiteurs, et le littéral continue après eux (LR, Continuation lines).
    const open = toColumn72(zoneB("DISPLAY 'Le lot est termine sans erreur, merci de relire le c"));
    const closed = toColumn72(zoneB("DISPLAY 'Le lot est termine sans erreur, merci de relire les'"));
    const before = [...PGM0_LINES.slice(0, 21), open, "      -    'ompte Rendu' WS-ERR", closed, "      -    ''Compte Rendu' WS-ERR", ...PGM0_LINES.slice(22)];
    const after = [...PGM0_LINES.slice(0, 21), open, "      -    'ompte  rendu' WS-ERR", closed, "      -    ''Compte  rendu' WS-ERR", ...PGM0_LINES.slice(22)];

    expect(changes(netDiff(before, after, BOTH))).toEqual([
      "--    'ompte Rendu' WS-ERR",
      "+-    'ompte  rendu' WS-ERR",
      "--    ''Compte Rendu' WS-ERR",
      "+-    ''Compte  rendu' WS-ERR",
    ]);
  });
});

describe('tout le calcul suit les toggles (ADR-0003)', () => {
  test('une réindentation par un tiers de code du Work Item ne lui retire pas son travail avec « Ignorer les espaces »', () => {
    const after1 = inserted(PGM0_LINES, 10, zoneB('MOVE ZERO TO WS-TOTAL'), zoneB('MOVE ZERO TO WS-NB'));
    // Le tiers réindente tout le paragraphe 1000-INIT, lignes du Work Item comprises.
    const before2 = after1.map((line, index) => (index >= 8 && index <= 11 ? nested(line.trim()) : line));
    const after2 = replaced(before2, 19, zoneB('ADD 2 TO WS-CPT'));
    const chain = chainOf(PGM0_LINES, after1, before2, after2);

    // Sans le toggle, les lignes réindentées sont celles du tiers : le Work Item a perdu son travail.
    expect(changes(computeNetDiff(chain))).toEqual(['-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    const result = computeNetDiff(chain, IGNORE_SPACES);
    expect(changes(result)).toEqual(['+MOVE ZERO TO WS-TOTAL', '+MOVE ZERO TO WS-NB', '-ADD 1 TO WS-CPT', '+ADD 2 TO WS-CPT']);
    // La base reconstituée montre la réindentation du tiers.
    expect(result.reconstructedBase.slice(8, 10)).toEqual([nested('MOVE SPACES TO WS-LIB'), nested('MOVE ZERO TO WS-CPT')]);
  });

  test('un écart tiers qui ne change que des espaces et la casse sépare des change sets connectés, avec les deux toggles', () => {
    const after1 = replaced(PGM0_LINES, 17, zoneB('ADD 2 TO WS-CPT'));
    // Le tiers réindente et passe en minuscules le paragraphe 2000-TRAITER, sauf la ligne de son littéral.
    const before2 = after1.map((line, index) => (index >= 12 && index <= 18 && index !== 14 ? `   ${line.toLowerCase()}` : line));
    const after2 = replaced(before2, 4, zoneB('STOP RUN'));
    const chain = chainOf(PGM0_LINES, after1, before2, after2);

    expect(computeNetDiff(chain).thirdPartyGaps[0]).toMatchObject({ connected: false, summary: '+6 / −6' });
    const result = computeNetDiff(chain, BOTH);
    expect(result.thirdPartyGaps[0]).toMatchObject({ connected: true, summary: 'connectés', differences: [] });
    expect(changes(result)).toEqual(['-GOBACK', '+STOP RUN', '-ADD 1 TO WS-CPT', '+add 2 to ws-cpt']);
  });
});

describe('sur toute chaîne', () => {
  // Deux lignes qu'un toggle confond sont égales une fois repliées : sans aucun espace pour « Ignorer les
  // espaces », en minuscules pour « Ignorer la casse », littéraux compris.
  const removeSpaces = (key: string) => key.replaceAll(' ', '');
  const lowerCase = (key: string) => key.toLowerCase();
  describe.each([
    ['« Ignorer les espaces »', IGNORE_SPACES, removeSpaces],
    ['« Ignorer la casse »', IGNORE_CASE, lowerCase],
    ['les deux toggles', BOTH, (key: string) => lowerCase(removeSpaces(key))],
  ])('%s', (_, options, fold) => {
    propertyTest.prop([chainScript(), fc.boolean()])(
      'ne change rien (différences, base reconstituée, chevauchements…) quand il ne confond aucune ligne de la chaîne avec une autre',
      (script, overlaps) => {
        const model = runModel(script, { overlaps });
        const keys = new Set(model.states.flat().map((line) => line.slice(6, 72).trimEnd()));
        fc.pre(new Set([...keys].map(fold)).size === keys.size);

        // Les mots surlignés dans une paire suivent les toggles : seules les paires de lignes restent les mêmes.
        const pairedLines = ({ pairs, ...netDiff }: NetDiff) => ({
          ...netDiff,
          pairs: pairs.map((linePairs) => linePairs.map(({ base, after }) => ({ base, after }))),
        });
        expect(pairedLines(computeNetDiff(model.chain, options))).toEqual(pairedLines(computeNetDiff(model.chain)));
      },
    );
  });
});
