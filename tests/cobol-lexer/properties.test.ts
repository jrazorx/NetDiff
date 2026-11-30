// Propriétés de l'analyseur lexical (spec, « Testing Decisions ») : il ne lève jamais d'exception ; ses
// jetons sont contigus, sans chevauchement, et redonnent la ligne ; les colonnes 1-6 et 73 et suivantes
// donnent toujours séquence et identification ; le résultat ne dépend que de la ligne et de l'état d'entrée.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { INITIAL_STATE, lexLine, lexSource, lineTokens, type LexState, type Token } from '../../src/cobol-lexer/index.ts';

/** Des morceaux de COBOL qui ouvrent ou ferment les états de l'analyseur : littéraux, pseudo-texte, EXEC… */
const FRAGMENTS = [
  ' ', '  ', '.', ',', "'", '"', "''", 'x"', "X'", 'N"', 'NX"', "Z'", 'G"', 'U"', '==', '*>', '>>', ':', ':TAG:',
  '(', ')', '-', '+', '*', '/', '=', 'MOVE', 'move', 'TO', 'PIC', 'pic', 'PICTURE', 'IS', '9(5)V99', 'X(10)',
  'COPY', 'REPLACING', 'BY', 'LEADING', 'TRAILING', 'EXEC', 'SQL', 'CICS', 'END-EXEC', 'DIVISION', 'PROCEDURE',
  'DATA', 'SECTION', 'WITH', 'DEBUGGING', 'MODE', 'DECIMAL-POINT', 'COMMA', 'AUTHOR', 'IDENTIFICATION', 'EXIT',
  'PARAGRAPH', 'CBL', 'PROCESS', 'EJECT', 'SKIP2', 'TITLE', 'EXIT', '01', '05', '77', '88', '1000', '1,5', '1.5',
  '+12', '-0.5E+3', 'ws-a', 'WS-CLIENT', 'é', '😀', '\t', ' ',
  '--', ':WS-ID', 'SELECT', 'INTO', 'INDICATOR', 'INCLUDE', 'SEND', 'MAP', 'RESP', 'LENGTH', 'OF',
];

/** Une ligne : des morceaux de COBOL, ou n'importe quels caractères. */
const lineArb = fc.oneof(
  fc.array(fc.constantFrom(...FRAGMENTS), { maxLength: 30 }).map((parts) => parts.join('')),
  fc.tuple(fc.constantFrom('      ', '000100', 'ABC', ''), fc.constantFrom(' ', '*', '/', 'D', 'd', '-', '$', ''), fc.array(fc.constantFrom(...FRAGMENTS), { maxLength: 25 }))
    .map(([sequence, indicator, parts]) => sequence + indicator + parts.join('')),
  fc.string({ maxLength: 100 }),
  fc.string({ unit: 'binary', maxLength: 100 }),
);

/** Un état atteignable : celui que laissent quelques lignes analysées depuis l'état initial. */
const stateArb = fc.array(lineArb, { maxLength: 6 }).map((lines) => {
  let state = INITIAL_STATE;
  for (const line of lines) state = lexLine(line, state).state;
  return state;
});

function text(line: string, tokens: readonly Token[]): string {
  return tokens.map((token) => line.slice(token.start, token.end)).join('');
}

/** La fin de la colonne `column` (comptée en caractères) dans la ligne. */
function columnEnd(line: string, column: number): number {
  return Array.from(line).slice(0, column).join('').length;
}

describe('analyseur lexical : propriétés', () => {
  test.prop([lineArb, stateArb])('il ne lève jamais d’exception', (line, state) => {
    expect(() => lexLine(line, state)).not.toThrow();
  });

  test.prop([lineArb, stateArb])('ses jetons sont contigus, non vides, et redonnent la ligne', (line, state) => {
    const { tokens } = lexLine(line, state);

    let position = 0;
    for (const token of tokens) {
      expect(token.start).toBe(position);
      expect(token.end).toBeGreaterThan(token.start);
      position = token.end;
    }
    expect(position).toBe(line.length);
    expect(text(line, tokens)).toBe(line);
  });

  test.prop([lineArb, stateArb])('les colonnes 1-6 donnent la séquence, les colonnes 73 et suivantes l’identification', (line, state) => {
    const { tokens } = lexLine(line, state);
    const sequenceEnd = columnEnd(line, 6);
    const identificationStart = columnEnd(line, 72);

    const sequence = tokens.filter((token) => token.kind === 'sequence');
    const identification = tokens.filter((token) => token.kind === 'identification');
    expect(sequence).toEqual(sequenceEnd > 0 ? [{ start: 0, end: sequenceEnd, kind: 'sequence' }] : []);
    expect(identification).toEqual(
      identificationStart < line.length ? [{ start: identificationStart, end: line.length, kind: 'identification' }] : [],
    );
  });

  test.prop([fc.array(lineArb, { maxLength: 6 }), lineArb, fc.array(lineArb, { maxLength: 6 })])(
    'le résultat ne dépend que de la ligne et de l’état d’entrée',
    (before, line, others) => {
      let state: LexState = INITIAL_STATE;
      for (const previous of before) state = lexLine(previous, state).state;
      const first = lexLine(line, state);
      // D'autres lignes analysées entre-temps ne changent rien.
      let other: LexState = INITIAL_STATE;
      for (const previous of others) other = lexLine(previous, other).state;

      expect(lexLine(line, state)).toEqual(first);
      expect(lexLine(line, structuredClone(state))).toEqual(first);
    },
  );

  test.prop([fc.array(lineArb, { maxLength: 12 })])('une source entière redonne, ligne à ligne, les jetons contigus de chaque ligne', (lines) => {
    const tokens = lexSource(lines);

    lines.forEach((line, index) => expect(text(line, lineTokens(tokens, index))).toBe(line));
  });
});
