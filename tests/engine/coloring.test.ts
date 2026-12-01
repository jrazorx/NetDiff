// Les jetons de coloration du diff net : le moteur renvoie ceux de chaque ligne affichée, base
// reconstituée et Après, chaque côté analysé sur son propre texte ; et, à la demande, ceux du diff d'un
// écart tiers que le relecteur ouvre. COBOL synthétique uniquement.

import { describe, expect, test } from 'vitest';
import { lineTokens, type SourceTokens } from '../../src/cobol-lexer/index.ts';
import { computeNetDiff, thirdPartyGapLines } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';

/** Les jetons d'une ligne affichée, sans les blancs, en paires [catégorie, texte]. */
function lexemes(lines: readonly string[], tokens: SourceTokens, index: number): [string, string][] {
  return lineTokens(tokens, index)
    .filter((token) => token.kind !== 'whitespace')
    .map((token) => [token.kind, lines[index]!.slice(token.start, token.end)]);
}

/** Une copy synthétique comme celles que montre le comparateur RDz : minuscules, lignes D, marqueurs :XXXXXX:. */
const COPY = [
  '      * copy fictive cpyfac1 : zone de facturation',
  '       01  :PFX:-FACTURE.',
  "           05  :PFX:-code       pic x(4)   value 'F001'.",
  '      D    05  :PFX:-trace      pic x(8).',
  '           05  :PFX:-montant    pic s9(7)v99 comp-3.',
];

/** Un programme dont le paragraphe SOURCE-COMPUTER est `sourceComputer`, avec une ligne D. */
function debugProgram(sourceComputer: string): string[] {
  return [
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMDBG2.',
    '       ENVIRONMENT DIVISION.',
    '       CONFIGURATION SECTION.',
    sourceComputer,
    '       PROCEDURE DIVISION.',
    "      D    display 'trace'.",
    '           goback.',
  ];
}

const WITHOUT_DEBUGGING_MODE = '       SOURCE-COMPUTER. IBM-3090.';
const WITH_DEBUGGING_MODE = '       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.';

/** La ligne D, jugée commentaire : sa source n'a pas la clause `WITH DEBUGGING MODE`. */
const D_LINE_AS_COMMENT = [
  ['sequence', '      '],
  ['comment', 'D'],
  ['comment', "    display 'trace'."],
];

/** La ligne D, jugée code : sa source a la clause. */
const D_LINE_AS_CODE = [
  ['sequence', '      '],
  ['debug-indicator', 'D'],
  ['keyword', 'display'],
  ['string', "'trace'"],
  ['punctuation', '.'],
];

describe('jetons de coloration du diff net', () => {
  test('le moteur renvoie les jetons de chaque ligne affichée, des deux côtés', () => {
    const after = [...COPY.slice(0, 4), '           05  :PFX:-taux       pic 9v999.', ...COPY.slice(4)];

    const result = computeNetDiff({ changeSets: [{ before: text(COPY), after: text(after) }] });

    expect(result.tokens.reconstructedBase.lineStarts.length).toBe(result.reconstructedBase.length + 1);
    expect(result.tokens.after.lineStarts.length).toBe(result.after.length + 1);
    expect(lexemes(result.reconstructedBase, result.tokens.reconstructedBase, 2)).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['level', '05'],
      ['copy-tag', ':PFX:'],
      ['word', '-code'],
      ['keyword', 'pic'],
      ['picture', 'x(4)'],
      ['keyword', 'value'],
      ['string', "'F001'"],
      ['punctuation', '.'],
    ]);
    expect(lexemes(result.after, result.tokens.after, 4)).toEqual([
      ['sequence', '      '],
      ['indicator', ' '],
      ['level', '05'],
      ['copy-tag', ':PFX:'],
      ['word', '-taux'],
      ['keyword', 'pic'],
      ['picture', '9v999'],
      ['punctuation', '.'],
    ]);
  });

  test('les lignes D : chaque côté est jugé sur son propre texte', () => {
    // Le change set active le mode débogage : la base n'a pas la clause, l'Après l'a.
    const before = text(debugProgram(WITHOUT_DEBUGGING_MODE));
    const after = text(debugProgram(WITH_DEBUGGING_MODE));

    const result = computeNetDiff({ changeSets: [{ before, after }] });

    expect(lexemes(result.reconstructedBase, result.tokens.reconstructedBase, 6)).toEqual(D_LINE_AS_COMMENT);
    expect(lexemes(result.after, result.tokens.after, 6)).toEqual(D_LINE_AS_CODE);
  });

  test('sans texte, aucun jeton', () => {
    const result = computeNetDiff({ changeSets: [] });

    expect(result.tokens.reconstructedBase.lineStarts).toEqual(new Uint32Array([0]));
    expect(result.tokens.after.ends).toEqual(new Uint32Array([]));
  });
});

describe('jetons de coloration du diff d’un écart tiers', () => {
  test('le diff d’un écart tiers ouvert a les lignes de l’Après et de l’Avant suivant, telles que collées, et leurs jetons, chaque côté jugé sur son propre texte', () => {
    // Un tiers active le mode débogage entre l'Après 1 et l'Avant 2, collés en CRLF.
    const after = debugProgram(WITHOUT_DEBUGGING_MODE);
    const nextBefore = debugProgram(WITH_DEBUGGING_MODE);

    const gap = thirdPartyGapLines(after.join('\r\n'), `${nextBefore.join('\r\n')}\r\n`);

    expect(gap.base).toEqual(after);
    expect(gap.after).toEqual(nextBefore);
    expect(lexemes(gap.base, gap.tokens.base, 6)).toEqual(D_LINE_AS_COMMENT);
    expect(lexemes(gap.after, gap.tokens.after, 6)).toEqual(D_LINE_AS_CODE);
  });
});
