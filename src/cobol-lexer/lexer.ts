// L'analyseur lexical d'une ligne COBOL en format fixe, d'après IBM Enterprise COBOL for z/OS 6.5
// (Language Reference, « LR »). Il prend une ligne et l'état laissé par la ligne précédente, et rend des
// jetons contigus qui recouvrent toute la ligne, avec l'état suivant. Rien d'autre n'entre en compte.

import { CICS_WORDS, SQL_WORDS } from './exec-words';
import type { Token, TokenKind } from './tokens';
import { CONTEXT_SENSITIVE_WORDS, RESERVED_WORDS, STATEMENT_OPENERS } from './words';

/** Le délimiteur d'un littéral alphanumérique ou national. */
export type Quote = "'" | '"';

export type Division = 'identification' | 'environment' | 'data' | 'procedure';

/** Le bloc `EXEC … END-EXEC` en cours, d'après le mot qui suit `EXEC` : SQL, CICS, ou un autre (DLI, SQLIMS…). */
export type ExecBlock = 'none' | 'sql' | 'cics' | 'other';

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
  /** La division en cours, d'après son en-tête ; `null` avant le premier, et dans une copy. */
  readonly division: Division | null;
  /** Le prochain mot commence une phrase ou une entrée : début de source, ou point séparateur juste avant. */
  readonly sentenceStart: boolean;
  /** `PIC` ou `PICTURE` vient d'être lu : le motif est attendu, après un `IS` facultatif. */
  readonly picture: boolean;
  /** Un pseudo-texte `==…==` est ouvert (LR, COPY et REPLACE statements) : il peut s'étendre sur plusieurs lignes. */
  readonly pseudoText: boolean;
  /**
   * Le verbe de l'instruction en cours, ou le paragraphe ou la clause qui l'ouvre, en majuscules : il décide
   * si un mot dépendant du contexte est réservé. Effacé par un point séparateur.
   */
  readonly statement: string | null;
  /** Une entrée de commentaire est en cours (LR, IDENTIFICATION DIVISION, Optional paragraphs) : elle occupe la zone B des lignes suivantes. */
  readonly commentEntry: boolean;
  /** Le bloc `EXEC` ouvert, jusqu'à `END-EXEC` : son texte suit les règles de son langage, pas celles du COBOL. */
  readonly exec: ExecBlock;
  /**
   * Les parenthèses ouvertes dans un bloc `EXEC CICS` : ce qu'elles contiennent est l'argument d'une option
   * (CICS, EXEC CICS command format : `option(arg)`), une valeur COBOL qui peut s'étendre sur plusieurs lignes.
   */
  readonly execParentheses: number;
}

export const INITIAL_STATE: LexState = Object.freeze({
  openLiteral: null,
  quoteInColumn72: null,
  decimalPointIsComma: false,
  debuggingMode: false,
  division: null,
  sentenceStart: true,
  picture: false,
  pseudoText: false,
  statement: null,
  commentEntry: false,
  exec: 'none',
  execParentheses: 0,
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

/** Les en-têtes de division : le mot qui précède `DIVISION`. */
const DIVISIONS: ReadonlyMap<string, Division> = new Map([
  ['IDENTIFICATION', 'identification'],
  ['ID', 'identification'],
  ['ENVIRONMENT', 'environment'],
  ['DATA', 'data'],
  ['PROCEDURE', 'procedure'],
]);

/** `*CONTROL` ou `*CBL` (LR, *CONTROL (*CBL) statement), suivi d'un espace ou d'une virgule, dès la colonne 7. */
const CONTROL_STATEMENT = /^\*(?:CONTROL|CBL)(?:[ ,]|$)/i;

/** `CBL` ou `PROCESS` (LR, PROCESS (CBL) statement), qui peut commencer dès la colonne 1 sans numéro de séquence. */
const OPTIONS_STATEMENT = /^ *(?:CBL|PROCESS)(?=[ ,]|$)/i;

/** Les instructions de mise en page du listing (LR, EJECT ; SKIP1, SKIP2, SKIP3 ; TITLE), seules sur leur ligne. */
const LISTING_STATEMENTS: ReadonlySet<string> = new Set(['EJECT', 'SKIP1', 'SKIP2', 'SKIP3', 'TITLE']);

/** Les verbes suivis d'un second verbe qui leur appartient : EXIT PERFORM, JSON GENERATE, XML PARSE… */
const COMPOUND_VERBS: ReadonlySet<string> = new Set(['EXIT', 'JSON', 'XML']);

/** Les paragraphes de l'IDENTIFICATION DIVISION suivis d'une entrée de commentaire. */
const COMMENT_ENTRY_PARAGRAPHS: ReadonlySet<string> = new Set(['AUTHOR', 'INSTALLATION', 'DATE-WRITTEN', 'DATE-COMPILED', 'SECURITY']);

/** Largeur de la zone A, colonnes 8 à 11. */
const AREA_A_WIDTH = 4;

/** Un morceau d'un nom, qui finit en `end` : un mot, ou un marqueur :XXXXXX: (`tag`). */
interface NamePart {
  readonly end: number;
  readonly tag: boolean;
}

/** Reçoit les jetons d'une ligne, dans l'ordre : chacun commence où finit le précédent. */
export type TokenSink = (start: number, end: number, kind: TokenKind) => void;

export function lexLine(line: string, state: LexState): LexResult {
  const tokens: Token[] = [];
  const next = lexLineInto(line, state, (start, end, kind) => tokens.push({ start, end, kind }));
  return { tokens, state: next };
}

/** Analyse une ligne et passe ses jetons à `sink`, sans les allouer : rend l'état suivant. */
export function lexLineInto(line: string, state: LexState, sink: TokenSink): LexState {
  const lexer = new LineLexer(line, state, sink);
  lexer.run();
  return lexer.nextState();
}

class LineLexer {
  readonly line: string;
  readonly sink: TokenSink;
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
  /** Aucun jeton du code n'a encore été lu sur la ligne. */
  firstToken = true;
  /** Le dernier mot lu sur la ligne, en majuscules. */
  previousWord = '';
  /** Un paragraphe à entrée de commentaire vient d'être lu : après son point, le reste de la ligne est un commentaire. */
  commentEntryParagraph = false;

  constructor(line: string, state: LexState, sink: TokenSink) {
    this.line = line;
    this.sink = sink;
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
    if (this.optionsLine()) {
      this.push(this.indicatorEnd, indicator === ' ' ? 'indicator' : 'directive');
      this.directive();
    } else if (indicator === '*' || indicator === '/' || (debugging && !this.input.debuggingMode)) {
      this.commentLine();
    } else if ((indicator === ' ' || indicator === undefined || debugging) && this.isBlank()) {
      // Ligne blanche (LR, Reference format), ligne `D` blanche comprise (LR, Debugging lines) : elle peut
      // figurer n'importe où, et ne change rien à l'état.
      this.passThrough();
      this.push(this.indicatorEnd, debugging ? 'debug-indicator' : 'indicator');
      this.push(this.textEnd, 'whitespace');
    } else if (this.input.commentEntry && this.areaAIsBlank()) {
      // La suite d'une entrée de commentaire, en zone B.
      this.passThrough();
      this.push(this.indicatorEnd, 'indicator');
      this.push(skipSpaces(this.line, this.pos, this.textEnd), 'whitespace');
      this.push(this.textEnd, 'comment');
    } else {
      this.state.commentEntry = false;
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

  /** Les colonnes 8 à 11 sont blanches. */
  areaAIsBlank(): boolean {
    const end = Math.min(this.indicatorEnd + AREA_A_WIDTH, this.textEnd);
    for (let i = this.indicatorEnd; i < end; i++) if (this.line.charCodeAt(i) !== SPACE) return false;
    return true;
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

  /**
   * Une ligne d'options qui empiète sur la colonne 7 : `*CBL` ou `*CONTROL` en colonne 7, ou `CBL` ou
   * `PROCESS` qui commence avant la colonne 8, avant tout en-tête de division.
   */
  optionsLine(): boolean {
    const { line, sequenceEnd } = this;
    if (line.charCodeAt(sequenceEnd) === STAR && CONTROL_STATEMENT.test(line.slice(sequenceEnd, this.textEnd))) return true;
    if (this.state.division !== null) return false;
    const first = skipSpaces(line, 0, sequenceEnd + 1);
    if (first > sequenceEnd || !/[CcPp]/.test(line[first] ?? '')) return false;
    return OPTIONS_STATEMENT.test(line);
  }

  /** Le premier mot de la ligne commence une directive de compilation. */
  startsDirective(start: number): boolean {
    const { line, textEnd } = this;
    const c = line.charCodeAt(start);
    if (c === GREATER) return line.charCodeAt(start + 1) === GREATER;
    if (c === STAR) return CONTROL_STATEMENT.test(line.slice(start, textEnd));
    const end = wordEnd(line, start, textEnd);
    if (end - start < 3 || end - start > 7) return false;
    const word = line.slice(start, end).toUpperCase();
    return LISTING_STATEMENTS.has(word) || (this.state.division === null && (word === 'CBL' || word === 'PROCESS'));
  }

  /**
   * Le reste d'une ligne de directive : la directive et ses options, ses littéraux (TITLE), son point final
   * facultatif. Elle se tient hors des phrases : une entrée de données peut la suivre.
   */
  directive(): void {
    const { line, textEnd } = this;
    const sentenceStart = this.state.sentenceStart;
    while (this.pos < textEnd) {
      const start = this.pos;
      const c = line.charCodeAt(start);
      if (c === SPACE) {
        this.push(skipSpaces(line, start, textEnd), 'whitespace');
      } else if (c === STAR && line.charCodeAt(start + 1) === GREATER && line.charCodeAt(start - 1) === SPACE) {
        this.push(textEnd, 'comment');
      } else if (c === QUOTE || c === APOSTROPHE) {
        this.literal(start);
      } else {
        let end = start;
        while (end < textEnd && line.charCodeAt(end) !== SPACE && line.charCodeAt(end) !== QUOTE && line.charCodeAt(end) !== APOSTROPHE) end++;
        if (line.charCodeAt(end - 1) === PERIOD && end - start > 1) end--;
        this.push(end, c === PERIOD && end === start + 1 ? 'punctuation' : 'directive');
      }
    }
    this.state.sentenceStart = sentenceStart;
  }

  /** Les colonnes 8 à 72. */
  code(): void {
    const { line, textEnd } = this;
    while (this.pos < textEnd) {
      const start = this.pos;
      const c = line.charCodeAt(start);
      if (c !== SPACE && this.firstToken && this.startsDirective(start)) {
        this.directive();
      } else if (c === SPACE) {
        this.push(skipSpaces(line, start, textEnd), 'whitespace');
      } else if (c === STAR && line.charCodeAt(start + 1) === GREATER && line.charCodeAt(start - 1) === SPACE) {
        // Commentaire flottant (LR, Comment lines) : précédé d'un espace séparateur, jusqu'à la fin de la ligne.
        this.push(textEnd, 'comment');
      } else if (this.state.exec !== 'none') {
        this.execText(start);
      } else if (c === EQUALS && line.charCodeAt(start + 1) === EQUALS) {
        // Délimiteur de pseudo-texte : ses deux caractères sont sur la même ligne (LR, Continuation lines).
        this.push(start + 2, 'pseudo-text');
        this.state.pseudoText = !this.state.pseudoText;
      } else if (this.state.pseudoText) {
        this.pseudoText(start);
      } else if (this.state.picture) {
        this.picture(start);
      } else if (c === QUOTE || c === APOSTROPHE) {
        this.literal(start);
      } else if (this.startsNumber(start)) {
        this.number(start);
      } else if (isWordStart(c) || copyTagEnd(line, start, textEnd) > 0) {
        this.word(start);
      } else {
        this.push(start + 1, 'punctuation');
      }
    }
  }

  /**
   * Le texte d'un bloc `EXEC` (PG, Coding SQL statements ; Coding CICS statements) : des mots, des littéraux,
   * des nombres et des séparateurs, jusqu'à `END-EXEC`. Ni niveaux, ni paragraphes, ni marqueurs :XXXXXX: :
   * `:WS-ID` y est une variable hôte. Dans `EXEC SQL`, les mots de Db2 13 sont des mots SQL.
   */
  execText(start: number): void {
    const { line, textEnd } = this;
    const c = line.charCodeAt(start);
    const sql = this.state.exec === 'sql';
    if (sql && c === MINUS && line.charCodeAt(start + 1) === MINUS && line.charCodeAt(start - 1) === SPACE) {
      // Commentaire SQL (Db2, SQL comments) : en COBOL, un espace précède les deux tirets ; il va jusqu'à la
      // fin de la ligne. Les commentaires entre crochets /* */ sont refusés en COBOL.
      this.push(textEnd, 'comment');
    } else if (c === QUOTE || c === APOSTROPHE) {
      this.literal(start);
    } else if (this.startsNumber(start)) {
      this.push(this.numberEnd(start), 'number');
    } else if (sql && c === COLON && this.startsHostVariable(start)) {
      this.hostVariable(start);
    } else if (isWordStart(c) || copyTagEnd(line, start, textEnd) > 0) {
      this.execWord(start);
    } else {
      if (this.state.exec === 'cics' && c === LEFT_PARENTHESIS) this.state.execParentheses++;
      else if (this.state.exec === 'cics' && c === RIGHT_PARENTHESIS) this.state.execParentheses = Math.max(0, this.state.execParentheses - 1);
      this.push(start + 1, 'punctuation');
    }
  }

  /**
   * Un mot d'un bloc `EXEC`, avec ses marqueurs :XXXXXX: : `END-EXEC` ferme le bloc. Dans `EXEC SQL`, un mot
   * de Db2 13 est un mot SQL. Dans `EXEC CICS`, une commande ou une option de CICS TS 6.x est un mot CICS ;
   * dans les parenthèses d'un argument, une valeur COBOL : des noms, et des mots réservés (`LENGTH OF`).
   */
  execWord(start: number): void {
    const parts = this.nameParts(start);
    const end = parts[parts.length - 1]!.end;
    if (parts.length > 1 || parts[0]!.tag) {
      this.pushParts(parts, 'word');
      return;
    }
    const word = this.line.slice(start, end).toUpperCase();
    const { exec, execParentheses } = this.state;
    if (word === 'END-EXEC') {
      this.state.exec = 'none';
      this.state.execParentheses = 0;
      this.keyword(end, word);
    } else if (exec === 'sql') {
      this.push(end, SQL_WORDS.has(word) ? 'sql-keyword' : 'word');
    } else if (exec === 'cics' && execParentheses > 0) {
      this.push(end, RESERVED_WORDS.has(word) ? 'keyword' : 'word');
    } else if (exec === 'cics') {
      this.push(end, CICS_WORDS.has(word) ? 'cics-keyword' : 'word');
    } else {
      this.push(end, 'word');
    }
  }

  /**
   * Le deux-points en `start` commence une variable hôte : un nom le suit. `:TAG:` suivi d'un tiret, d'un
   * séparateur ou de la fin de la ligne est un marqueur de copy, comme hors du bloc ; suivi d'une lettre ou
   * d'un chiffre, c'est une variable hôte et son indicateur (`:WS-NOM:WS-IND`).
   */
  startsHostVariable(start: number): boolean {
    const { line, textEnd } = this;
    const tag = copyTagEnd(line, start, textEnd);
    if (tag > 0 && !isWordStart(line.charCodeAt(tag))) return false;
    return this.nameParts(start + 1).length > 0;
  }

  /**
   * Une variable hôte (Db2, References to host variables : `:host-identifier`, et en COBOL la forme
   * qualifiée `:structure.champ`) : le deux-points, le nom, et le champ qui suit un point. Le nom peut
   * porter des marqueurs :XXXXXX:, jetons à part.
   */
  hostVariable(start: number): void {
    const { line } = this;
    const parts: NamePart[] = [{ end: start + 1, tag: false }, ...this.nameParts(start + 1)];
    const end = parts[parts.length - 1]!.end;
    if (line.charCodeAt(end) === PERIOD) {
      const field = this.nameParts(end + 1);
      if (field.length > 0) parts.push({ end: end + 1, tag: false }, ...field);
    }
    this.pushParts(parts, 'host-variable');
  }

  /** `EXEC` et le langage qui le suit sur la même ligne (PG : `EXEC SQL` tient sur une ligne). */
  exec(end: number): void {
    const { line, textEnd } = this;
    this.keyword(end, 'EXEC');
    const languageStart = skipSpaces(line, end, textEnd);
    const languageEnd = wordEnd(line, languageStart, textEnd);
    const language = line.slice(languageStart, languageEnd).toUpperCase();
    this.state.exec = language === 'SQL' ? 'sql' : language === 'CICS' ? 'cics' : 'other';
    if (languageEnd > languageStart && isWordStart(line.charCodeAt(languageStart))) {
      this.push(languageStart, 'whitespace');
      this.keyword(languageEnd, language);
    }
  }

  /**
   * Le contenu d'un pseudo-texte : des mots de texte, colorés comme pseudo-texte, sauf les littéraux et les
   * marqueurs :XXXXXX:, qui gardent leur catégorie.
   */
  pseudoText(start: number): void {
    const { line, textEnd } = this;
    const c = line.charCodeAt(start);
    if (c === QUOTE || c === APOSTROPHE) {
      this.literal(start);
      return;
    }
    const tag = copyTagEnd(line, start, textEnd);
    if (tag > 0) {
      this.push(tag, 'copy-tag');
      return;
    }
    let end = start + 1;
    for (; end < textEnd; end++) {
      const d = line.charCodeAt(end);
      if (d === SPACE || d === QUOTE || d === APOSTROPHE || (d === EQUALS && line.charCodeAt(end + 1) === EQUALS)) break;
      if (d === COLON && copyTagEnd(line, end, textEnd) > 0) break;
    }
    this.push(end, 'pseudo-text');
  }

  /**
   * Un mot, ou le préfixe d'un littéral. Un mot peut porter des marqueurs :XXXXXX: (LR, COPY statement,
   * remplacement d'une partie de mot) : chaque marqueur est un jeton à part, et les morceaux du mot qui les
   * entourent sont des noms.
   */
  word(start: number): void {
    const { line } = this;
    const parts = this.nameParts(start);
    const end = parts[parts.length - 1]!.end;
    if (parts.length > 1 || parts[0]!.tag) {
      this.pushParts(parts, this.procedureName(start, end) ?? 'word');
      return;
    }
    const word = line.slice(start, end).toUpperCase();
    const next = line.charCodeAt(end);
    if ((next === QUOTE || next === APOSTROPHE) && LITERAL_PREFIXES.has(word)) {
      this.literal(end);
      return;
    }
    if (LISTING_STATEMENTS.has(word)) {
      this.push(end, 'directive');
      return;
    }
    if (word === 'EXEC') {
      this.exec(end);
      return;
    }
    if (RESERVED_WORDS.has(word) || this.isContextKeyword(word)) {
      this.keyword(end, word);
      return;
    }
    this.push(end, this.procedureName(start, end) ?? 'word');
    if (STATEMENT_OPENERS.has(word)) this.state.statement = word;
  }

  /**
   * Les morceaux du nom qui commence en `from` : des mots et des marqueurs :XXXXXX:, collés les uns aux
   * autres. Vide si rien n'y commence un nom.
   */
  nameParts(from: number): NamePart[] {
    const { line, textEnd } = this;
    const parts: NamePart[] = [];
    let end = from;
    for (;;) {
      const tag = copyTagEnd(line, end, textEnd);
      if (tag > 0) {
        parts.push({ end: tag, tag: true });
        end = tag;
      } else if (end < textEnd && (parts.length > 0 ? isWordChar : isWordStart)(line.charCodeAt(end))) {
        end = wordEnd(line, end, textEnd);
        parts.push({ end, tag: false });
      } else {
        return parts;
      }
    }
  }

  /** Les morceaux d'un nom : chaque marqueur est un jeton `copy-tag`, les morceaux voisins qui n'en sont pas forment un jeton `kind`. */
  pushParts(parts: readonly NamePart[], kind: TokenKind): void {
    parts.forEach((part, index) => {
      if (!part.tag && parts[index + 1]?.tag === false) return;
      this.push(part.end, part.tag ? 'copy-tag' : kind);
    });
  }

  /** Un mot dépendant du contexte, dans la construction où il est réservé. */
  isContextKeyword(word: string): boolean {
    const statement = this.state.statement;
    return statement !== null && CONTEXT_SENSITIVE_WORDS.get(word)?.includes(statement) === true;
  }

  /** Un mot réservé. */
  keyword(end: number, word: string): void {
    const previous = this.previousWord;
    const division = DIVISIONS.get(previous);
    if (word === 'DIVISION' && division) this.state.division = division;
    else if (word === 'PROGRAM' && previous === 'END') this.state.division = null;
    if (this.state.division === 'identification' && this.firstToken && COMMENT_ENTRY_PARAGRAPHS.has(word)) {
      this.commentEntryParagraph = true;
    }
    this.push(end, 'keyword');
    this.previousWord = word;
    if (word === 'PIC' || word === 'PICTURE') this.state.picture = true;
    // EXIT PERFORM, JSON GENERATE, XML PARSE… : le second verbe appartient à l'instruction du premier.
    if (STATEMENT_OPENERS.has(word) && !COMPOUND_VERBS.has(previous)) this.state.statement = word;
  }

  /**
   * Le motif d'une clause PICTURE (LR, PICTURE character-strings) : tout jusqu'au prochain espace, sauf
   * le point, la virgule ou le point-virgule final, séparateur de la clause. `DECIMAL-POINT IS COMMA`
   * échange le point et la virgule dans le motif, sans changer où il finit.
   */
  picture(start: number): void {
    const { line } = this;
    let end = start;
    while (end < this.textEnd && line.charCodeAt(end) !== SPACE) end++;
    const word = line.slice(start, end).toUpperCase();
    if (word === 'IS') {
      this.push(end, 'keyword');
      return;
    }
    const last = line[end - 1];
    if (end - start > 1 && (last === '.' || last === ',' || last === ';')) end--;
    this.push(end, 'picture');
    this.state.picture = false;
  }

  /**
   * Un nom de paragraphe ou de section, là où il est défini (LR, Sections and paragraphs) : premier mot de la
   * ligne, en zone A, suivi d'un point, ou de `SECTION`. Il peut être tout en chiffres.
   */
  procedureName(start: number, end: number): 'paragraph-name' | 'section-name' | null {
    const { line } = this;
    if (!this.firstToken || start >= this.indicatorEnd + AREA_A_WIDTH) return null;
    if (line[end] === '.') return 'paragraph-name';
    const next = skipSpaces(line, end, this.textEnd);
    const nextEnd = wordEnd(line, next, this.textEnd);
    return next > end && line.slice(next, nextEnd).toUpperCase() === 'SECTION' ? 'section-name' : null;
  }

  /** Un littéral numérique, ou un numéro de niveau, ou un nom de paragraphe tout en chiffres. */
  number(start: number): void {
    const end = this.numberEnd(start);
    const text = this.line.slice(start, end);
    if (this.isLevel(text)) this.push(end, 'level');
    else if (/^\d+$/.test(text)) this.push(end, this.procedureName(start, end) ?? 'number');
    else this.push(end, 'number');
  }

  /**
   * Un numéro de niveau (LR, Level-numbers) : 01 à 49, 66, 77 ou 88, sur un ou deux chiffres, en tête d'une
   * entrée de données. Hors de la PROCEDURE DIVISION seulement : une copy n'a pas d'en-tête de division.
   */
  isLevel(text: string): boolean {
    if (!this.state.sentenceStart || this.state.division === 'procedure' || text.length > 2 || !/^\d+$/.test(text)) return false;
    const level = Number(text);
    return (level >= 1 && level <= 49) || level === 66 || level === 77 || level === 88;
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
    const start = this.pos;
    if (end <= start) return;
    this.sink(start, end, kind);
    this.pos = end;
    if (SILENT[kind]) return;
    // Un point séparateur termine la phrase, ou l'entrée de données ; tout autre jeton la poursuit.
    this.state.sentenceStart = kind === 'punctuation' && this.line.charCodeAt(start) === PERIOD;
    if (this.state.sentenceStart) this.state.statement = null;
    if (this.state.sentenceStart && this.commentEntryParagraph) {
      // AUTHOR. et la suite : une entrée de commentaire, jusqu'à la prochaine ligne écrite en zone A.
      this.commentEntryParagraph = false;
      this.state.commentEntry = true;
      this.push(skipSpaces(this.line, this.pos, this.textEnd), 'whitespace');
      this.push(this.textEnd, 'comment');
    }
    this.firstToken = false;
    if (kind !== 'keyword') this.previousWord = '';
  }
}

/** Les jetons qui ne comptent pas dans la suite des mots : zones, blancs, commentaires. */
const SILENT: Readonly<Partial<Record<TokenKind, true>>> = {
  sequence: true,
  indicator: true,
  'debug-indicator': true,
  identification: true,
  whitespace: true,
  comment: true,
};

const SPACE = 0x20;
const PERIOD = 0x2e;
const COLON = 0x3a;
const EQUALS = 0x3d;
const QUOTE = 0x22;
const APOSTROPHE = 0x27;
const STAR = 0x2a;
const PLUS = 0x2b;
const MINUS = 0x2d;
const GREATER = 0x3e;
const LEFT_PARENTHESIS = 0x28;
const RIGHT_PARENTHESIS = 0x29;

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

/**
 * La fin du marqueur :XXXXXX: qui commence en `from` (deux-points, caractères d'un mot, deux-points), ou -1.
 * Les deux-points d'une référence partielle, `WS-A(1:5)`, ne sont jamais suivis d'un mot et de deux-points.
 */
function copyTagEnd(line: string, from: number, end: number): number {
  if (line.charCodeAt(from) !== COLON) return -1;
  let i = from + 1;
  while (i < end && isWordChar(line.charCodeAt(i))) i++;
  return i > from + 1 && i < end && line.charCodeAt(i) === COLON ? i + 1 : -1;
}

function wordEnd(line: string, from: number, end: number): number {
  let i = from;
  while (i < end && isWordChar(line.charCodeAt(i))) i++;
  return i;
}
