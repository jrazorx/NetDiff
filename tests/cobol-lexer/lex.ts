// Aides des tests de l'analyseur lexical : les jetons d'une ligne ou d'une source, lus comme des
// paires [catégorie, texte], pour que chaque test se lise comme la règle d'IBM qu'il vérifie.

import { INITIAL_STATE, lexLine, lexSource, lineTokens, type LexState, type TokenKind } from '../../src/cobol-lexer/index.ts';

export type Lexeme = readonly [TokenKind, string];

/** Les jetons d'une ligne seule, analysée depuis l'état initial (ou l'état donné). */
export function lexemes(line: string, state: LexState = INITIAL_STATE): Lexeme[] {
  return lexLine(line, state).tokens.map((token) => [token.kind, line.slice(token.start, token.end)] as const);
}

/** Les jetons d'une ligne seule, sans les blancs : ce qui se lit. */
export function words(line: string, state: LexState = INITIAL_STATE): Lexeme[] {
  return lexemes(line, state).filter(([kind]) => kind !== 'whitespace');
}

/** Les jetons, sans les blancs, de chaque ligne d'une source analysée en entier. */
export function sourceWords(lines: readonly string[]): Lexeme[][] {
  const tokens = lexSource(lines);
  return lines.map((line, index) =>
    lineTokens(tokens, index)
      .filter((token) => token.kind !== 'whitespace')
      .map((token) => [token.kind, line.slice(token.start, token.end)] as const),
  );
}

/** Les jetons, sans les blancs ni les zones de séquence et d'identification, d'une ligne d'une source. */
export function codeWords(lines: readonly string[], index: number): Lexeme[] {
  return sourceWords(lines)[index]!.filter(([kind]) => kind !== 'sequence' && kind !== 'identification');
}

/** L'état atteint après les lignes données, analysées l'une après l'autre depuis l'état initial. */
export function stateAfter(lines: readonly string[]): LexState {
  let state = INITIAL_STATE;
  for (const line of lines) state = lexLine(line, state).state;
  return state;
}
