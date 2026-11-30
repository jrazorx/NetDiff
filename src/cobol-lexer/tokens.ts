// Les jetons de l'analyseur lexical COBOL : une ligne est découpée en jetons contigus qui la recouvrent
// en entier, chacun avec sa catégorie.

/**
 * Les catégories de jetons, union fermée. L'ordre fixe le code de chaque catégorie dans `SourceTokens` :
 * une catégorie nouvelle (les blocs `EXEC`, par exemple) s'ajoute à la fin.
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
] as const;

export type TokenKind = (typeof TOKEN_KINDS)[number];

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

const KIND_CODE = new Map<TokenKind, number>(TOKEN_KINDS.map((kind, code) => [kind, code]));

/** Range les jetons de chaque ligne dans des tableaux typés. */
export function packTokens(lines: readonly (readonly Token[])[]): SourceTokens {
  let count = 0;
  for (const tokens of lines) count += tokens.length;
  const lineStarts = new Uint32Array(lines.length + 1);
  const ends = new Uint32Array(count);
  const kinds = new Uint8Array(count);
  let t = 0;
  lines.forEach((tokens, index) => {
    lineStarts[index] = t;
    for (const token of tokens) {
      ends[t] = token.end;
      kinds[t] = KIND_CODE.get(token.kind)!;
      t++;
    }
  });
  lineStarts[lines.length] = t;
  return { lineStarts, ends, kinds };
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
