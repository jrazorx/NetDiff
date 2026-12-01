// La découpe d'une ligne en mots COBOL, commune au surlignage des mots changés (moteur) et à la mise en
// évidence d'un mot cliqué (affichage) : chaque jeton des colonnes 7 à 72 est un mot, sauf les morceaux
// d'un nom collés sans blanc, qui n'en forment qu'un. Un nom qui porte des marqueurs :XXXXXX: est ainsi un
// seul mot, tirets compris (`WS-:PFX:-CPT`), et une variable hôte aussi (`:WS-:PFX:-ID`) ; mais une
// variable hôte et son indicateur (`:WS-NOM:WS-IND`) sont deux mots.

import { TOKEN_KINDS, type SourceTokens, type TokenKind } from './tokens';

/** Les morceaux d'un nom : un nom qui porte des marqueurs est une suite de ces jetons, sans blanc entre eux. */
const NAME_PARTS: ReadonlySet<TokenKind> = new Set(['word', 'paragraph-name', 'section-name', 'copy-tag', 'host-variable']);

/** Vrai pour un mot qui est un nom : de donnée, de condition, de procédure… ou une variable hôte. */
export function isNameKind(kind: TokenKind): boolean {
  return NAME_PARTS.has(kind);
}

/**
 * Passe à `visit` les mots COBOL de la ligne `index`, colonnes 7 à 72, dans l'ordre : leur début, leur fin
 * (exclue) et leur catégorie, celle de leur premier jeton. Les blancs, les littéraux et les commentaires
 * sont des mots comme les autres : à l'appelant de les garder ou non.
 */
export function forEachWord(
  line: string,
  { lineStarts, ends, kinds }: SourceTokens,
  index: number,
  visit: (start: number, end: number, kind: TokenKind) => void,
): void {
  const last = lineStarts[index + 1]!;
  // Le mot en cours, que le jeton suivant peut prolonger s'il est un nom.
  let wordStart = -1;
  let wordEnd = 0;
  let wordKind: TokenKind = 'whitespace';
  for (let t = lineStarts[index]!, start = 0; t < last; start = ends[t++]!) {
    const kind = TOKEN_KINDS[kinds[t]!]!;
    if (kind === 'sequence' || kind === 'identification') continue;
    const end = ends[t]!;
    // Un deux-points ouvre une nouvelle variable hôte, même collée à la précédente : son indicateur.
    const continues = wordStart >= 0 && NAME_PARTS.has(wordKind) && NAME_PARTS.has(kind) && !(kind === 'host-variable' && line.charCodeAt(start) === 0x3a);
    if (continues) {
      wordEnd = end;
      continue;
    }
    if (wordStart >= 0) visit(wordStart, wordEnd, wordKind);
    wordStart = start;
    wordEnd = end;
    wordKind = kind;
  }
  if (wordStart >= 0) visit(wordStart, wordEnd, wordKind);
}
