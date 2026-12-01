// L'analyse d'une source entière. Deux clauses de l'ENVIRONMENT DIVISION valent pour toute la source :
// `DECIMAL-POINT IS COMMA` (LR, SPECIAL-NAMES) et `WITH DEBUGGING MODE` (LR, SOURCE-COMPUTER). Quand
// l'analyse en rencontre une, hors commentaire, elle reprend la source au début avec la clause dans l'état
// initial : chaque ligne ne dépend ensuite que d'elle-même et de l'état laissé par la précédente.

import { INITIAL_STATE, lexLineInto, type LexState } from './lexer';
import { SourceTokensBuilder, type SourceTokens, type TokenKind } from './tokens';

/** Ce qu'on peut imposer à l'analyse d'une source, quel que soit son texte. */
export interface SourceOptions {
  /**
   * Lire les lignes `D` comme du code, comme si la source avait la clause `WITH DEBUGGING MODE`. Le moteur
   * compare ainsi les lignes `D` des deux côtés d'un diff, même quand la clause n'est que d'un côté (spec #20,
   * « Lignes `D` lues comme du code pour comparer (pb2) »).
   */
  readonly debuggingMode?: boolean;
}

export function lexSource(lines: readonly string[], { debuggingMode = false }: SourceOptions = {}): SourceTokens {
  let initial = debuggingMode ? Object.freeze({ ...INITIAL_STATE, debuggingMode }) : INITIAL_STATE;
  for (;;) {
    const result = lexFrom(lines, initial);
    if (result.tokens) return result.tokens;
    initial = result.restart;
  }
}

type Pass = { tokens: SourceTokens; restart?: never } | { tokens?: never; restart: LexState };

/** Analyse la source depuis l'état initial donné, ou s'arrête dès qu'une clause de source manque à cet état. */
function lexFrom(lines: readonly string[], initial: LexState): Pass {
  const builder = new SourceTokensBuilder(lines.length);
  const clauses = new SourceClauses();
  let found: SourceClause | null = null;
  let state = initial;
  for (const line of lines) {
    builder.startLine();
    // Les deux clauses sont dans l'ENVIRONMENT DIVISION : inutile de les chercher au-delà.
    const watch = state.division !== 'data' && state.division !== 'procedure';
    state = lexLineInto(line, state, (start, end, kind) => {
      builder.token(end, kind);
      if (!watch) return;
      const clause = clauses.next(line, start, end, kind);
      if (clause && !initial[clause]) found ??= clause;
    });
    if (found) return { restart: Object.freeze({ ...initial, [found]: true }) };
  }
  return { tokens: builder.build() };
}

type SourceClause = 'decimalPointIsComma' | 'debuggingMode';

/** Repère les clauses de source dans la suite des mots réservés, d'une ligne à l'autre. */
class SourceClauses {
  #previous = '';
  #beforePrevious = '';

  /** La clause que ce jeton achève, s'il en achève une. */
  next(line: string, start: number, end: number, kind: TokenKind): SourceClause | null {
    switch (kind) {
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
    const word = line.slice(start, end).toUpperCase();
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
