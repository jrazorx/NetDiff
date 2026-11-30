// La coloration COBOL d'une cellule de code : les jetons de l'analyseur lexical, rendus par des nœuds
// texte et des `<span>` à classe, jamais par innerHTML. Seules les colonnes 7 à 72 sont affichées : les
// jetons de séquence (1-6) et d'identification (73 et suivantes) sont laissés de côté.
//
// Les jetons voisins de même couleur sont fusionnés, et les blancs rejoignent le jeton qui les précède
// (ou, en début de ligne, celui qui les suit) : un blanc n'a pas de couleur visible. Une ligne d'une seule
// couleur (un commentaire, `END-IF`) n'a donc aucun `<span>` : sa classe est posée sur la cellule.
//
// Dans une ligne appariée, chaque groupe de mots changés est un `<del>` ou un `<ins>` qui regroupe ses
// morceaux colorés : une suite de même couleur est coupée aux bords des mots changés.

import { TOKEN_KINDS, type SourceTokens, type TokenKind } from '../cobol-lexer';
import type { ChangedWords } from '../engine';

/** La classe de chaque catégorie colorée ; les autres (noms, séparateurs, blancs, indicateur) gardent la couleur du code. */
const CLASS_OF_KIND: Partial<Record<TokenKind, string>> = {
  keyword: 'syn-keyword',
  comment: 'syn-comment',
  string: 'syn-string',
  number: 'syn-number',
  picture: 'syn-picture',
  level: 'syn-level',
  'paragraph-name': 'syn-name',
  'section-name': 'syn-name',
  'copy-tag': 'syn-copy-tag',
  'pseudo-text': 'syn-pseudo-text',
  directive: 'syn-directive',
  'debug-indicator': 'syn-debug',
  // Les blocs EXEC : les mots SQL et CICS se lisent comme les mots réservés COBOL ; une variable hôte,
  // nom de donnée COBOL cité dans le SQL, a sa couleur, distincte des marqueurs :XXXXXX:.
  'sql-keyword': 'syn-keyword',
  'cics-keyword': 'syn-keyword',
  'host-variable': 'syn-host-variable',
};

/** Par code de catégorie : sa classe, '' pour la couleur du code, null pour un jeton hors des colonnes 7 à 72. */
const CLASS_OF_CODE: readonly (string | null)[] = TOKEN_KINDS.map((kind) =>
  kind === 'sequence' || kind === 'identification' ? null : (CLASS_OF_KIND[kind] ?? ''),
);
const WHITESPACE = TOKEN_KINDS.indexOf('whitespace');
const INDICATOR = TOKEN_KINDS.indexOf('indicator');

/**
 * Les mots changés d'une ligne appariée : `<del>` dans la ligne de la base, `<ins>` dans celle de l'Après.
 * Chacun porte sa paire (`data-pair`, la ligne de la base) et son groupe (`data-group`) : son vis-à-vis de
 * l'autre ligne a les mêmes.
 */
export interface WordMarks {
  readonly words: readonly ChangedWords[];
  readonly tag: 'del' | 'ins';
  readonly pair: number;
}

/** Écrit dans `cell` les colonnes 7 à 72 de la ligne `index`, colorées d'après ses jetons, et ses mots changés. */
export function fillCode(cell: Element, line: string, tokens: SourceTokens, index: number, marks?: WordMarks): void {
  const first = tokens.lineStarts[index]!;
  const last = tokens.lineStarts[index + 1]!;
  // Des suites [début, fin, classe] de jetons de même couleur.
  const runs: (number | string)[] = [];
  let leading = -1;
  let visibleEnd = 0;
  let start = 0;
  for (let t = first; t < last; t++, start = tokens.ends[t - 1]!) {
    const end = tokens.ends[t]!;
    const code = tokens.kinds[t]!;
    const className = CLASS_OF_CODE[code];
    if (className === null) continue;
    visibleEnd = end;
    if (code === WHITESPACE || (code === INDICATOR && line.charCodeAt(start) === 0x20)) {
      if (runs.length > 0) runs[runs.length - 2] = end;
      else if (leading < 0) leading = start;
    } else if (runs.length > 0 && runs[runs.length - 1] === className) {
      runs[runs.length - 2] = end;
    } else {
      runs.push(runs.length === 0 && leading >= 0 ? leading : start, end, className);
    }
  }
  if (runs.length === 0) {
    // Une ligne blanche, ou sans colonne 7.
    if (leading >= 0) cell.textContent = line.slice(leading, visibleEnd);
    return;
  }
  const words = marks?.words ?? [];
  const single = runs.length === 3;
  if (single && runs[2]) cell.classList.add(runs[2] as string);
  if (single && words.length === 0) {
    cell.textContent = line.slice(runs[0] as number, runs[1] as number);
    return;
  }
  // Les suites de même couleur, coupées aux bords des mots changés, qui les regroupent.
  const nodes: (Node | string)[] = [];
  let w = 0;
  // L'élément du mot changé `w`, une fois créé.
  let mark: HTMLElement | null = null;
  let markedWord = -1;
  for (let r = 0; r < runs.length; r += 3) {
    const className = single ? '' : (runs[r + 2] as string);
    const end = runs[r + 1] as number;
    for (let start = runs[r] as number; start < end; ) {
      while (w < words.length && words[w]!.end <= start) w++;
      const word = words[w];
      const inWord = word !== undefined && word.start <= start;
      const stop = word === undefined ? end : Math.min(end, inWord ? word.end : word.start);
      const piece = coloured(line.slice(start, stop), className);
      if (!inWord) {
        nodes.push(piece);
      } else {
        if (markedWord !== w) {
          mark = document.createElement(marks!.tag);
          mark.dataset.pair = String(marks!.pair);
          mark.dataset.group = String(word.group);
          nodes.push(mark);
          markedWord = w;
        }
        mark!.append(piece);
      }
      start = stop;
    }
  }
  cell.append(...nodes);
}

/** Un morceau de texte de la couleur de sa catégorie : un nœud texte pour la couleur du code, un `<span>` sinon. */
function coloured(text: string, className: string): Node | string {
  if (!className) return text;
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}
