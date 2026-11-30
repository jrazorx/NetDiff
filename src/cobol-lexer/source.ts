// L'analyse d'une source entière, ligne après ligne.

import { INITIAL_STATE, lexLine } from './lexer';
import { packTokens, type SourceTokens, type Token } from './tokens';

export function lexSource(lines: readonly string[]): SourceTokens {
  const tokens: Token[][] = [];
  let state = INITIAL_STATE;
  for (const line of lines) {
    const result = lexLine(line, state);
    tokens.push(result.tokens);
    state = result.state;
  }
  return packTokens(tokens);
}
