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
}

export const INITIAL_STATE: LexState = Object.freeze({ openLiteral: null, quoteInColumn72: null });

export interface LexResult {
  readonly tokens: Token[];
  readonly state: LexState;
}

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
  /** Fin de la colonne 7, et fin de la colonne 72 (fin de la zone B), en indices de la chaîne. */
  readonly indicatorEnd: number;
  readonly textEnd: number;
  readonly sequenceEnd: number;
  /** La ligne atteint la colonne 72. */
  readonly reachesColumn72: boolean;
  readonly input: LexState;
  openLiteral: Quote | null = null;
  quoteInColumn72: Quote | null = null;

  constructor(line: string, state: LexState) {
    this.line = line;
    this.input = state;
    const columns = columnIndexes(line);
    this.sequenceEnd = columns.sequenceEnd;
    this.indicatorEnd = columns.indicatorEnd;
    this.textEnd = columns.textEnd;
    this.reachesColumn72 = columns.reachesColumn72;
  }

  run(): void {
    this.push(this.sequenceEnd, 'sequence');
    const indicator = this.line[this.sequenceEnd];
    if (indicator === '*' || indicator === '/') {
      this.commentLine();
    } else if (this.isBlank()) {
      // Ligne blanche (LR, Reference format) : elle peut figurer n'importe où, et ne change rien à l'état.
      this.passThrough();
      this.push(this.indicatorEnd, 'indicator');
      this.push(this.textEnd, 'whitespace');
    } else {
      this.push(this.indicatorEnd, 'indicator');
      if (indicator === '-') this.continuation();
      this.code();
    }
    this.push(this.line.length, 'identification');
  }

  /** Une ligne de commentaire, colonne 7 comprise : elle ne change rien à l'état (un littéral continué l'enjambe). */
  commentLine(): void {
    this.passThrough();
    this.push(this.indicatorEnd, 'comment');
    this.push(this.textEnd, 'comment');
  }

  /** Les colonnes 7 à 72 sont blanches. */
  isBlank(): boolean {
    for (let i = this.sequenceEnd; i < this.textEnd; i++) if (this.line.charCodeAt(i) !== SPACE) return false;
    return true;
  }

  /** La ligne ne change rien à l'état. */
  passThrough(): void {
    this.openLiteral = this.input.openLiteral;
    this.quoteInColumn72 = this.input.quoteInColumn72;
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
      } else if (isWordChar(c)) {
        const end = wordEnd(line, start, textEnd);
        const word = line.slice(start, end).toUpperCase();
        const next = line.charCodeAt(end);
        if ((next === QUOTE || next === APOSTROPHE) && LITERAL_PREFIXES.has(word)) {
          this.literal(end);
          continue;
        }
        this.push(end, RESERVED_WORDS.has(word) ? 'keyword' : 'word');
      } else {
        this.push(start + 1, 'punctuation');
      }
    }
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
        if (i + 1 === textEnd && this.reachesColumn72) this.quoteInColumn72 = line[i] as Quote;
        this.push(i + 1, 'string');
        return;
      }
      i += 2;
    }
    this.openLiteral = String.fromCharCode(quote) as Quote;
    this.push(textEnd, 'string');
  }

  nextState(): LexState {
    const { input, openLiteral, quoteInColumn72 } = this;
    if (openLiteral === input.openLiteral && quoteInColumn72 === input.quoteInColumn72) return input;
    return Object.freeze({ openLiteral, quoteInColumn72 });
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

/** Caractères d'un mot COBOL (LR, Characters) : lettres, chiffres, `-` et `_` ; au-delà de l'ASCII, les mots nationaux. */
function isWordChar(c: number): boolean {
  return (
    (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39) || c === 0x2d || c === 0x5f || c > 0x7f
  );
}

function wordEnd(line: string, from: number, end: number): number {
  let i = from;
  while (i < end && isWordChar(line.charCodeAt(i))) i++;
  return i;
}
