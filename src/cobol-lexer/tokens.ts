// Les jetons de l'analyseur lexical COBOL : une ligne est découpée en jetons contigus qui la recouvrent
// en entier, chacun avec sa catégorie.

/**
 * Les catégories de jetons, union fermée. L'ordre fixe le code de chaque catégorie dans `SourceTokens` :
 * une catégorie nouvelle (les blocs `EXEC`, par exemple) s'ajoute à la fin.
 *
 * La colonne 7 est toujours un jeton à elle seule : `indicator`, `debug-indicator`, `comment`, ou
 * `directive` quand une directive y commence. Un mot qui porte des marqueurs :XXXXXX: est une suite de
 * jetons collés (`word` ou `paragraph-name`, et `copy-tag`), sans blanc entre eux.
 */
export const TOKEN_KINDS = [
  /** Colonnes 1 à 6 : zone de séquence, n'importe quel caractère. */
  'sequence',
  /** Colonne 7 d'une ligne de code : blanc, `-` (ligne de suite) ou caractère non prévu. */
  'indicator',
  /** Colonne 7 d'une ligne `D` compilée comme du code (clause `WITH DEBUGGING MODE` active). */
  'debug-indicator',
  /** Colonnes 73 et suivantes : zone d'identification, hors du code. */
  'identification',
  /** Ligne de commentaire (`*`, `/`, ligne `D` sans mode débogage), colonne 7 comprise ; `*>` et la suite ; entrée de commentaire. */
  'comment',
  /** Espaces hors des littéraux. */
  'whitespace',
  /** Mot réservé d'IBM, ou mot dépendant du contexte dans sa construction. */
  'keyword',
  /** Mot défini par le programmeur : nom de donnée, de condition, de fichier, de procédure cité, de programme, de copy… */
  'word',
  /** Nom de paragraphe, là où il est défini (zone A, suivi d'un point). */
  'paragraph-name',
  /** Nom de section, là où elle est définie (suivi de `SECTION`). */
  'section-name',
  /** Numéro de niveau d'une entrée de données : 01 à 49, 66, 77, 88. */
  'level',
  /** Motif d'une clause `PIC` / `PICTURE`, sans le point final de la clause. */
  'picture',
  /** Littéral numérique : signe, virgule décimale et exposant compris. */
  'number',
  /** Littéral alphanumérique, national, DBCS, hexadécimal ou à zéro final : préfixe et délimiteurs compris, et sa suite sur une ligne de suite. */
  'string',
  /** Marqueur `:XXXXXX:` d'une partie de mot à remplacer par `COPY … REPLACING`. */
  'copy-tag',
  /** Pseudo-texte : les délimiteurs `==` et les mots entre eux (les littéraux et marqueurs qu'il contient gardent leur catégorie). */
  'pseudo-text',
  /** Directive de compilation : `>>…`, ligne `CBL` / `PROCESS`, `*CBL` / `*CONTROL`, `EJECT`, `SKIP1` à `SKIP3`, `TITLE`. */
  'directive',
  /** Séparateurs et opérateurs : `.`, `,`, `;`, `(`, `)`, `:`, `+`, `-`, `*`, `/`, `**`, `=`, `<`, `>`, `<=`, `>=`, `<>`… */
  'punctuation',
  /** Mot SQL de Db2 13 dans un bloc `EXEC SQL` : mot réservé, mot-clé d'une instruction, type de données. */
  'sql-keyword',
  /**
   * Variable hôte d'un bloc `EXEC SQL`, deux-points compris : `:WS-ID`, son indicateur `:WS-IND`, ou un
   * champ qualifié `:WS-REC.WS-ID`. C'est un nom de donnée COBOL, pas un mot réservé.
   */
  'host-variable',
  /** Commande ou option de CICS TS 6.x dans un bloc `EXEC CICS`, hors des parenthèses de ses arguments. */
  'cics-keyword',
] as const;

export type TokenKind = (typeof TOKEN_KINDS)[number];

/**
 * Vrai pour un mot réservé, quel que soit son langage : mot réservé COBOL, mot SQL d'un bloc `EXEC SQL`,
 * commande ou option d'un bloc `EXEC CICS`. Ces mots ne disent rien de ce qu'une ligne manipule :
 * l'appariement des lignes d'une différence les ignore (ADR-0005). Une variable hôte est un nom de donnée.
 */
export function isReservedKind(kind: TokenKind): boolean {
  return kind === 'keyword' || kind === 'sql-keyword' || kind === 'cics-keyword';
}

/** Un jeton : les caractères `start` (inclus) à `end` (exclu) de la ligne, en indices de la chaîne JavaScript. */
export interface Token {
  readonly start: number;
  readonly end: number;
  readonly kind: TokenKind;
}

/**
 * Les jetons de toutes les lignes d'une source, en tableaux typés : compacts, et copiés sans peine du
 * Worker à la page. Les jetons de la ligne `i` sont ceux d'indice `lineStarts[i]` à `lineStarts[i + 1]`
 * (exclu) ; chacun commence où finit le précédent de sa ligne, le premier en 0.
 */
export interface SourceTokens {
  readonly lineStarts: Uint32Array;
  /** La fin de chaque jeton, en indice dans sa ligne (exclue). */
  readonly ends: Uint32Array;
  /** La catégorie de chaque jeton, en indice dans `TOKEN_KINDS`. */
  readonly kinds: Uint8Array;
}

/** Le code de chaque catégorie dans `SourceTokens`. */
export const KIND_CODE = Object.fromEntries(TOKEN_KINDS.map((kind, code) => [kind, code])) as Readonly<Record<TokenKind, number>>;

/** Range les jetons d'une source, ligne après ligne, dans des tableaux typés qui grandissent au besoin. */
export class SourceTokensBuilder {
  #lineStarts: Uint32Array;
  #ends: Uint32Array;
  #kinds: Uint8Array;
  #lines = 0;
  #count = 0;

  constructor(lineCount: number) {
    this.#lineStarts = new Uint32Array(lineCount + 1);
    this.#ends = new Uint32Array(lineCount * 8 + 16);
    this.#kinds = new Uint8Array(lineCount * 8 + 16);
  }

  /** Commence la ligne suivante. */
  startLine(): void {
    this.#lineStarts[this.#lines++] = this.#count;
  }

  token(end: number, kind: TokenKind): void {
    if (this.#count === this.#ends.length) {
      const ends = new Uint32Array(this.#ends.length * 2);
      ends.set(this.#ends);
      this.#ends = ends;
      const kinds = new Uint8Array(this.#kinds.length * 2);
      kinds.set(this.#kinds);
      this.#kinds = kinds;
    }
    this.#ends[this.#count] = end;
    this.#kinds[this.#count] = KIND_CODE[kind];
    this.#count++;
  }

  build(): SourceTokens {
    this.#lineStarts[this.#lines] = this.#count;
    return {
      lineStarts: this.#lineStarts.slice(0, this.#lines + 1),
      ends: this.#ends.slice(0, this.#count),
      kinds: this.#kinds.slice(0, this.#count),
    };
  }
}

/** Les jetons de la ligne `line` (à partir de 0). */
export function lineTokens(source: SourceTokens, line: number): Token[] {
  const tokens: Token[] = [];
  const first = source.lineStarts[line]!;
  const last = source.lineStarts[line + 1]!;
  let start = 0;
  for (let t = first; t < last; t++) {
    const end = source.ends[t]!;
    tokens.push({ start, end, kind: TOKEN_KINDS[source.kinds[t]!]! });
    start = end;
  }
  return tokens;
}
