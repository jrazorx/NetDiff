// L'analyseur lexical d'une ligne COBOL en format fixe, d'après IBM Enterprise COBOL for z/OS 6.5
// (Language Reference, « LR »). Il prend une ligne et l'état laissé par la ligne précédente, et rend des
// jetons contigus qui recouvrent toute la ligne, avec l'état suivant. Rien d'autre n'entre en compte.

import type { Token, TokenKind } from './tokens';
import { RESERVED_WORDS } from './words';

/** Le délimiteur d'un littéral alphanumérique ou national. */
export type Quote = "'" | '"';

/** L'état transmis d'une ligne à la suivante : petit, immuable. */
export interface LexState {
  /** Le délimiteur d'un littéral resté ouvert en fin de ligne : une ligne de suite `-` le poursuit. */
  readonly openLiteral: Quote | null;
  /**
   * Le délimiteur qui a fermé un littéral en colonne 72 : si la ligne de suite commence par deux
   * délimiteurs, c'était la première moitié d'un délimiteur doublé, et le littéral continue.
   */
  readonly quoteInColumn72: Quote | null;
  /** Clause `DECIMAL-POINT IS COMMA` (LR, SPECIAL-NAMES) : la virgule et le point échangent leurs rôles dans les nombres. */
  readonly decimalPointIsComma: boolean;
  /** Clause `WITH DEBUGGING MODE` (LR, SOURCE-COMPUTER) : les lignes `D` sont du code, et non des commentaires. */
  readonly debuggingMode: boolean;
}

export const INITIAL_STATE: LexState = Object.freeze({
  openLiteral: null,
  quoteInColumn72: null,
  decimalPointIsComma: false,
  debuggingMode: false,
});

const STATE_KEYS = Object.keys(INITIAL_STATE) as (keyof LexState)[];

export interface LexResult {
  readonly tokens: Token[];
  readonly state: LexState;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Colonnes de référence (LR, Reference format) : séquence 1-6, indicateur 7, zone A 8-11, zone B 12-72. */
const SEQUENCE_END = 6;
const TEXT_END = 72;

const SURROGATE = /[\uD800-\uDFFF]/;

/**
 * Les préfixes de littéraux (LR, Literals) : hexadécimal `X`, à zéro final `Z`, DBCS `G` ou `N`, national
 * `N` et `NX`, UTF-8 `U` et `UX`. Le délimiteur ouvrant suit le préfixe sans espace.
 */
const LITERAL_PREFIXES: ReadonlySet<string> = new Set(['X', 'Z', 'G', 'N', 'NX', 'U', 'UX']);

export function lexLine(line: string, state: LexState): LexResult {
  const lexer = new LineLexer(line, state);
  lexer.run();
  return { tokens: lexer.tokens, state: lexer.nextState() };
}

class LineLexer {
  readonly line: string;
  readonly tokens: Token[] = [];
  /** Début du prochain jeton. */
  pos = 0;
  /** Fins des colonnes 6, 7 et 72 (fin de la zone B), en indices de la chaîne. */
  readonly sequenceEnd: number;
  readonly indicatorEnd: number;
  readonly textEnd: number;
  /** La ligne atteint la colonne 72. */
  readonly reachesColumn72: boolean;
  readonly input: LexState;
  /** L'état laissé à la ligne suivante, construit au fil de la ligne. */
  readonly state: Mutable<LexState>;

  constructor(line: string, state: LexState) {
    this.line = line;
    this.input = state;
    // Un littéral ouvert ne survit pas à une ligne de code : seule une ligne de suite le poursuit.
    this.state = { ...state, openLiteral: null, quoteInColumn72: null };
    const columns = columnIndexes(line);
    this.sequenceEnd = columns.sequenceEnd;
    this.indicatorEnd = columns.indicatorEnd;
    this.textEnd = columns.textEnd;
    this.reachesColumn72 = columns.reachesColumn72;
  }

  run(): void {
    this.push(this.sequenceEnd, 'sequence');
    const indicator = this.line[this.sequenceEnd];
    const debugging = indicator === 'D' || indicator === 'd';
    if (indicator === '*' || indicator === '/' || (debugging && !this.input.debuggingMode)) {
      this.commentLine();
    } else if ((indicator === ' ' || indicator === undefined || debugging) && this.isBlank()) {
      // Ligne blanche (LR, Reference format), ligne `D` blanche comprise (LR, Debugging lines) : elle peut
      // figurer n'importe où, et ne change rien à l'état.
      this.passThrough();
      this.push(this.indicatorEnd, debugging ? 'debug-indicator' : 'indicator');
      this.push(this.textEnd, 'whitespace');
    } else {
      this.push(this.indicatorEnd, debugging ? 'debug-indicator' : 'indicator');
      if (indicator === '-') this.continuation();
      this.code();
    }
    this.push(this.line.length, 'identification');
  }

  nextState(): LexState {
    const { input, state } = this;
    for (const key of STATE_KEYS) if (state[key] !== input[key]) return Object.freeze(state);
    return input;
  }

  /**
   * Une ligne de commentaire (LR, Comment lines), ou une ligne `D` sans mode débogage, colonne 7 comprise :
   * elle ne change rien à l'état (un littéral continué l'enjambe).
   */
  commentLine(): void {
    this.passThrough();
    this.push(this.indicatorEnd, 'comment');
    this.push(this.textEnd, 'comment');
  }

  /** Les colonnes 8 à 72 sont blanches. */
  isBlank(): boolean {
    for (let i = this.indicatorEnd; i < this.textEnd; i++) if (this.line.charCodeAt(i) !== SPACE) return false;
    return true;
  }

  /** La ligne ne change rien à l'état. */
  passThrough(): void {
    Object.assign(this.state, this.input);
  }

  /**
   * Une ligne de suite (LR, Continuation lines) : si un littéral est resté ouvert, son premier caractère non
   * blanc est un délimiteur, et le littéral reprend juste après ; si le littéral s'est fermé en colonne 72,
   * elle commence par deux délimiteurs, et le littéral reprend après eux.
   */
  continuation(): void {
    const { line, textEnd } = this;
    const { openLiteral, quoteInColumn72 } = this.input;
    if (!openLiteral && !quoteInColumn72) return;
    const first = skipSpaces(line, this.pos, textEnd);
    this.push(first, 'whitespace');
    if (openLiteral && line[first] === openLiteral) this.scanLiteral(first + 1, line.charCodeAt(first));
    else if (quoteInColumn72 && line[first] === quoteInColumn72 && line[first + 1] === quoteInColumn72) {
      this.scanLiteral(first + 2, line.charCodeAt(first));
    }
  }

  /** Les colonnes 8 à 72. */
  code(): void {
    const { line, textEnd } = this;
    while (this.pos < textEnd) {
      const start = this.pos;
      const c = line.charCodeAt(start);
      if (c === SPACE) {
        this.push(skipSpaces(line, start, textEnd), 'whitespace');
      } else if (c === STAR && line.charCodeAt(start + 1) === GREATER && line.charCodeAt(start - 1) === SPACE) {
        // Commentaire flottant (LR, Comment lines) : précédé d'un espace séparateur, jusqu'à la fin de la ligne.
        this.push(textEnd, 'comment');
      } else if (c === QUOTE || c === APOSTROPHE) {
        this.literal(start);
      } else if (this.startsNumber(start)) {
        this.push(this.numberEnd(start), 'number');
      } else if (isWordStart(c)) {
        this.word(start);
      } else {
        this.push(start + 1, 'punctuation');
      }
    }
  }

  /** Un mot, ou le préfixe d'un littéral. */
  word(start: number): void {
    const { line } = this;
    const end = wordEnd(line, start, this.textEnd);
    const word = line.slice(start, end).toUpperCase();
    const next = line.charCodeAt(end);
    if ((next === QUOTE || next === APOSTROPHE) && LITERAL_PREFIXES.has(word)) {
      this.literal(end);
      return;
    }
    this.push(end, RESERVED_WORDS.has(word) ? 'keyword' : 'word');
  }

  /**
   * Un littéral numérique commence ici (LR, Numeric literals) : un chiffre qui ne commence pas un mot
   * (`1000-INIT` en est un), ou un signe ou un point décimal suivi d'un chiffre, après un séparateur.
   */
  startsNumber(start: number): boolean {
    const { line } = this;
    const c = line.charCodeAt(start);
    if (isDigit(c)) return !isWordChar(line.charCodeAt(this.numberEnd(start)));
    const afterSeparator = start === this.indicatorEnd || line.charCodeAt(start - 1) === SPACE || line[start - 1] === '(';
    if (!afterSeparator) return false;
    if (c === PLUS || c === MINUS) {
      const next = line.charCodeAt(start + 1);
      return isDigit(next) || (line[start + 1] === this.decimalPoint() && isDigit(line.charCodeAt(start + 2)));
    }
    return line[start] === this.decimalPoint() && isDigit(line.charCodeAt(start + 1));
  }

  /** La fin du littéral numérique qui commence en `start` : signe, chiffres, point décimal, exposant d'un flottant. */
  numberEnd(start: number): number {
    const { line, textEnd } = this;
    const point = this.decimalPoint();
    let i = start;
    if (line.charCodeAt(i) === PLUS || line.charCodeAt(i) === MINUS) i++;
    while (i < textEnd && isDigit(line.charCodeAt(i))) i++;
    if (line[i] !== point || !isDigit(line.charCodeAt(i + 1)) || i + 1 >= textEnd) return i;
    i += 1;
    while (i < textEnd && isDigit(line.charCodeAt(i))) i++;
    // Flottant : mantisse avec un point décimal, E, exposant signé ou non.
    if (line[i] !== 'E' && line[i] !== 'e') return i;
    const sign = line.charCodeAt(i + 1) === PLUS || line.charCodeAt(i + 1) === MINUS ? 1 : 0;
    let exponent = i + 1 + sign;
    if (exponent >= textEnd || !isDigit(line.charCodeAt(exponent))) return i;
    while (exponent < textEnd && isDigit(line.charCodeAt(exponent))) exponent++;
    return exponent;
  }

  decimalPoint(): string {
    return this.state.decimalPointIsComma ? ',' : '.';
  }

  /**
   * Un littéral, préfixe compris, dont le délimiteur ouvrant est en `opening` (LR, Literals) : il va jusqu'au
   * même délimiteur, un délimiteur doublé en fait partie.
   */
  literal(opening: number): void {
    this.scanLiteral(opening + 1, this.line.charCodeAt(opening));
  }

  /**
   * Le reste d'un littéral, à partir de `from`, jusqu'au délimiteur fermant : le jeton commence à la position
   * courante. Resté ouvert en colonne 72, ou fermé en colonne 72, il peut continuer sur la ligne de suite.
   */
  scanLiteral(from: number, quote: number): void {
    const { line, textEnd } = this;
    let i = from;
    for (;;) {
      while (i < textEnd && line.charCodeAt(i) !== quote) i++;
      if (i >= textEnd) break;
      if (i + 1 >= textEnd || line.charCodeAt(i + 1) !== quote) {
        if (i + 1 === textEnd && this.reachesColumn72) this.state.quoteInColumn72 = line[i] as Quote;
        this.push(i + 1, 'string');
        return;
      }
      i += 2;
    }
    this.state.openLiteral = String.fromCharCode(quote) as Quote;
    this.push(textEnd, 'string');
  }

  /** Ajoute le jeton qui va de la position courante à `end`, s'il n'est pas vide. */
  push(end: number, kind: TokenKind): void {
    if (end <= this.pos) return;
    this.tokens.push({ start: this.pos, end, kind });
    this.pos = end;
  }
}

const SPACE = 0x20;
const QUOTE = 0x22;
const APOSTROPHE = 0x27;
const STAR = 0x2a;
const PLUS = 0x2b;
const MINUS = 0x2d;
const GREATER = 0x3e;

/** Les fins des colonnes 6, 7 et 72, comptées en caractères : une paire de substitution UTF-16 n'occupe qu'une colonne. */
function columnIndexes(line: string): {
  sequenceEnd: number;
  indicatorEnd: number;
  textEnd: number;
  reachesColumn72: boolean;
} {
  if (!SURROGATE.test(line)) {
    return {
      sequenceEnd: Math.min(SEQUENCE_END, line.length),
      indicatorEnd: Math.min(SEQUENCE_END + 1, line.length),
      textEnd: Math.min(TEXT_END, line.length),
      reachesColumn72: line.length >= TEXT_END,
    };
  }
  const ends: number[] = [];
  let index = 0;
  for (let column = 1; column <= TEXT_END && index < line.length; column++) {
    const c = line.charCodeAt(index);
    const next = line.charCodeAt(index + 1);
    index += c >= 0xd800 && c <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? 2 : 1;
    ends[column] = index;
  }
  const at = (column: number) => ends[Math.min(column, ends.length - 1)] ?? 0;
  return {
    sequenceEnd: at(SEQUENCE_END),
    indicatorEnd: at(SEQUENCE_END + 1),
    textEnd: at(TEXT_END),
    reachesColumn72: ends.length > TEXT_END,
  };
}

function skipSpaces(line: string, from: number, end: number): number {
  let i = from;
  while (i < end && line.charCodeAt(i) === SPACE) i++;
  return i;
}

function isDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39;
}

/** Caractères d'un mot COBOL (LR, Characters) : lettres, chiffres, `-` et `_` ; au-delà de l'ASCII, les mots nationaux. */
function isWordChar(c: number): boolean {
  return (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || isDigit(c) || c === MINUS || c === 0x5f || c > 0x7f;
}

/** Un mot ne commence ni par `-` ni par `_` (LR, User-defined words). */
function isWordStart(c: number): boolean {
  return c !== MINUS && c !== 0x5f && isWordChar(c);
}

function wordEnd(line: string, from: number, end: number): number {
  let i = from;
  while (i < end && isWordChar(line.charCodeAt(i))) i++;
  return i;
}
