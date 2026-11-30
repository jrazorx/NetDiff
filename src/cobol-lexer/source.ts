// L'analyse d'une source entière. Deux clauses de l'ENVIRONMENT DIVISION valent pour toute la source :
// `DECIMAL-POINT IS COMMA` (LR, SPECIAL-NAMES) et `WITH DEBUGGING MODE` (LR, SOURCE-COMPUTER). Quand
// l'analyse en rencontre une, hors commentaire, elle reprend la source au début avec la clause dans l'état
// initial : chaque ligne ne dépend ensuite que d'elle-même et de l'état laissé par la précédente.

import { INITIAL_STATE, lexLine, type LexState } from './lexer';
import { packTokens, type SourceTokens, type Token } from './tokens';

export function lexSource(lines: readonly string[]): SourceTokens {
  let initial = INITIAL_STATE;
  for (;;) {
    const result = lexFrom(lines, initial);
    if (result.tokens) return packTokens(result.tokens);
    initial = result.restart;
  }
}

type Pass = { tokens: Token[][]; restart?: never } | { tokens?: never; restart: LexState };

/** Analyse la source depuis l'état initial donné, ou s'arrête dès qu'une clause de source manque à cet état. */
function lexFrom(lines: readonly string[], initial: LexState): Pass {
  const tokens: Token[][] = [];
  const clauses = new SourceClauses();
  let state = initial;
  for (const line of lines) {
    const result = lexLine(line, state);
    for (const token of result.tokens) {
      const clause = clauses.next(line, token);
      if (clause && !initial[clause]) return { restart: Object.freeze({ ...initial, [clause]: true }) };
    }
    tokens.push(result.tokens);
    state = result.state;
  }
  return { tokens };
}

type SourceClause = 'decimalPointIsComma' | 'debuggingMode';

/** Repère les clauses de source dans la suite des mots réservés, d'une ligne à l'autre. */
class SourceClauses {
  #previous = '';
  #beforePrevious = '';

  /** La clause que ce jeton achève, s'il en achève une. */
  next(line: string, token: Token): SourceClause | null {
    switch (token.kind) {
      case 'whitespace':
      case 'comment':
      case 'sequence':
      case 'indicator':
      case 'debug-indicator':
      case 'identification':
        return null;
      case 'keyword':
        break;
      default:
        this.#previous = this.#beforePrevious = '';
        return null;
    }
    const word = line.slice(token.start, token.end).toUpperCase();
    const previous = this.#previous;
    const beforePrevious = this.#beforePrevious;
    this.#beforePrevious = previous;
    this.#previous = word;
    // DECIMAL-POINT IS COMMA, IS facultatif.
    if (word === 'COMMA' && (previous === 'DECIMAL-POINT' || (previous === 'IS' && beforePrevious === 'DECIMAL-POINT'))) {
      return 'decimalPointIsComma';
    }
    // [WITH] DEBUGGING MODE.
    if (word === 'MODE' && previous === 'DEBUGGING') return 'debuggingMode';
    return null;
  }
}
