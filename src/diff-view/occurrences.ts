// Les occurrences d'un mot COBOL dans le diff net, pour la mise en évidence au clic (spec, stories 53 à 60),
// sans DOM. Les mots sont ceux du surlignage des mots changés (forEachWord), lus dans les jetons de
// coloration de chaque côté :
// - un mot réservé COBOL, SQL ou CICS, ou un nom (donnée, paragraphe, section), marqueurs :XXXXXX: compris,
//   est un mot ; sa clé est son texte en majuscules ;
// - une variable hôte `:WS-X` est le nom `WS-X`, et une variable qualifiée `:WS-REC.WS-ID` deux noms ;
// - un littéral, un commentaire, une directive, un pseudo-texte (marqueur `==:PFX:==` compris), une
//   ponctuation, un niveau, un motif de `PIC` ou un nombre n'est jamais un mot.
// L'index des mots ne se construit qu'au premier clic, pour toute la source.
//
// Une sélection de texte cherche, elle, une sous-chaîne quelconque (TextIndex), et le double-clic choisit le
// mot à sélectionner : le mot d'un clic, ou, hors des mots, une suite de lettres, de chiffres et de tirets
// (wordAround).

import { forEachWord, isNameKind, isReservedKind, type SourceTokens } from '../cobol-lexer';
import type { TextRange } from './syntax';

/** Les deux côtés du diff net : la base reconstituée et l'Après. */
export type SideKind = 'base' | 'after';

/** Une occurrence : les caractères `start` à `end` (exclu) de la ligne `line`, à partir de 0, d'un côté. */
export interface Occurrence extends TextRange {
  readonly side: SideKind;
  readonly line: number;
}

/**
 * Ce que montre une mise en évidence : son nom dans la ligne d'état (`WS-CPT`), et ses occurrences de
 * chaque côté, rangées par ligne puis par position. Un clic en fabrique une ; une autre source (une
 * sélection de texte) peut en fabriquer d'autres.
 */
export interface Search {
  readonly label: string;
  readonly base: readonly Occurrence[];
  readonly after: readonly Occurrence[];
}

/** Un côté du diff net : ses lignes et leurs jetons de coloration. */
interface SideText {
  readonly lines: readonly string[];
  readonly tokens: SourceTokens;
}

/** Un mot qu'un clic met en évidence : ses caractères, et sa clé. */
export interface Word extends TextRange {
  readonly key: string;
}

/** Passe à `visit` les mots de la ligne `index` qu'un clic met en évidence, avec leur clé. */
function forEachKeyWord({ lines, tokens }: SideText, index: number, visit: (start: number, end: number, key: string) => void): void {
  const line = lines[index]!;
  forEachWord(line, tokens, index, (start, end, kind) => {
    if (kind === 'host-variable') {
      // Sans son deux-points ; qualifiée (`:WS-REC.WS-ID`), chacun de ses deux noms.
      for (let from = start + 1; from < end; ) {
        const dot = line.indexOf('.', from);
        const to = dot < 0 || dot >= end ? end : dot;
        if (to > from) visit(from, to, line.slice(from, to).toUpperCase());
        from = to + 1;
      }
    } else if (isReservedKind(kind) || isNameKind(kind)) {
      visit(start, end, line.slice(start, end).toUpperCase());
    }
  });
}

export class WordIndex {
  readonly #sides: Readonly<Record<SideKind, SideText>>;
  /** Pour chaque côté et chaque clé : ses occurrences, par triplets (ligne, début, fin). */
  #index: Record<SideKind, Map<string, number[]>> | null = null;

  constructor(base: SideText, after: SideText) {
    this.#sides = { base, after };
  }

  /** Le mot qui contient le caractère `offset` de la ligne `line` d'un côté, ou null s'il n'y en a pas. */
  wordAt(side: SideKind, line: number, offset: number): Word | null {
    let found: Word | null = null;
    forEachKeyWord(this.#sides[side], line, (start, end, key) => {
      if (start <= offset && offset < end) found = { start, end, key };
    });
    return found;
  }

  /** La mise en évidence du mot de clé `key` : toutes ses occurrences, des deux côtés. */
  search(key: string): Search {
    this.#index ??= { base: this.#build(this.#sides.base), after: this.#build(this.#sides.after) };
    const occurrences = (side: SideKind): Occurrence[] => {
      const found = this.#index![side].get(key) ?? [];
      const list: Occurrence[] = [];
      for (let k = 0; k < found.length; k += 3) list.push({ side, line: found[k]!, start: found[k + 1]!, end: found[k + 2]! });
      return list;
    };
    return { label: key, base: occurrences('base'), after: occurrences('after') };
  }

  #build(side: SideText): Map<string, number[]> {
    const index = new Map<string, number[]>();
    for (let line = 0; line < side.lines.length; line++) {
      forEachKeyWord(side, line, (start, end, key) => {
        const found = index.get(key);
        if (found) found.push(line, start, end);
        else index.set(key, [line, start, end]);
      });
    }
    return index;
  }
}

/** Un caractère d'un mot hors des mots d'un clic : une lettre, un chiffre, un tiret ou un souligné. */
const WORD_PART = /[\p{L}\p{N}_-]/u;

/**
 * Le mot qu'un double-clic sélectionne autour du caractère `offset` d'un texte, hors des mots d'un clic (dans
 * un littéral, un commentaire) : la suite de lettres, de chiffres, de tirets et de soulignés qui le contient,
 * sans tiret à ses bords, comme un mot COBOL. Null si le caractère n'en fait pas partie.
 */
export function wordAround(text: string, offset: number): TextRange | null {
  const isPart = (index: number) => WORD_PART.test(text[index] ?? '');
  if (!isPart(offset)) return null;
  let start = offset;
  while (start > 0 && isPart(start - 1)) start--;
  let end = offset + 1;
  while (end < text.length && isPart(end)) end++;
  while (start < end && text[start] === '-') start++;
  while (end > start && text[end - 1] === '-') end--;
  return start <= offset && offset < end ? { start, end } : null;
}

/** Un côté du diff net prêt pour la recherche d'un texte : le texte affiché de ses lignes, sans la casse. */
interface FoldedSide {
  /** Les colonnes 7 à 72 de chaque ligne, sans la casse, séparées par des fins de ligne. */
  readonly text: string;
  /** Par ligne : le rang de son texte affiché dans `text`, puis la fin de `text`. */
  readonly starts: Int32Array;
  /** Par ligne : le rang, dans la ligne, du premier caractère affiché, celui de la colonne 7. */
  readonly shown: Int32Array;
}

/**
 * La recherche d'un texte sélectionné (spec, stories 68 à 70) : une sous-chaîne, sans la casse, dans le
 * texte affiché (colonnes 7 à 72) de toutes les lignes des deux côtés, même à l'intérieur d'un mot plus long,
 * d'un littéral ou d'un commentaire. Les occurrences d'une même ligne ne se chevauchent pas, comme dans
 * VS Code : « AA » n'est trouvé qu'une fois dans « AAA ». Le texte des lignes ne se prépare qu'à la première
 * recherche.
 */
export class TextIndex {
  readonly #lines: Readonly<Record<SideKind, readonly string[]>>;
  #folded: Record<SideKind, FoldedSide> | null = null;

  constructor(base: readonly string[], after: readonly string[]) {
    this.#lines = { base, after };
  }

  /** La mise en évidence du texte `text`, nommée « « text » » dans la ligne d'état. */
  search(text: string): Search {
    this.#folded ??= { base: foldSide(this.#lines.base), after: foldSide(this.#lines.after) };
    const needle = fold(text);
    const occurrences = (side: SideKind): Occurrence[] => {
      const { text: haystack, starts, shown } = this.#folded![side];
      const list: Occurrence[] = [];
      let line = 0;
      for (let at = needle ? haystack.indexOf(needle) : -1; at >= 0; at = haystack.indexOf(needle, at + needle.length)) {
        while (starts[line + 1]! <= at) line++;
        const start = shown[line]! + at - starts[line]!;
        list.push({ side, line, start, end: start + needle.length });
      }
      return list;
    };
    return { label: `« ${text} »`, base: occurrences('base'), after: occurrences('after') };
  }
}

function foldSide(lines: readonly string[]): FoldedSide {
  const starts = new Int32Array(lines.length + 1);
  const shown = new Int32Array(lines.length);
  const texts: string[] = [];
  let length = 0;
  lines.forEach((line, index) => {
    const { start, end } = shownRange(line);
    const text = fold(line.slice(start, end));
    starts[index] = length;
    shown[index] = start;
    texts.push(text);
    length += text.length + 1;
  });
  starts[lines.length] = length;
  return { text: texts.join('\n'), starts, shown };
}

/**
 * Le texte sans la casse, caractère pour caractère : en majuscules, sauf les rares caractères que les
 * majuscules allongeraient (« ß » donne « SS »), gardés tels quels pour que les rangs ne bougent pas.
 */
function fold(text: string): string {
  const upper = text.toUpperCase();
  if (upper.length === text.length) return upper;
  let folded = '';
  for (const character of text) {
    const capital = character.toUpperCase();
    folded += capital.length === character.length ? capital : character;
  }
  return folded;
}

/** Les caractères affichés d'une ligne, colonnes 7 à 72, comptées en caractères : une paire de substitution UTF-16 n'en fait qu'un. */
function shownRange(line: string): TextRange {
  if (!/[\uD800-\uDFFF]/.test(line)) return { start: Math.min(6, line.length), end: Math.min(72, line.length) };
  let start = line.length;
  let index = 0;
  for (let column = 0; column < 72 && index < line.length; column++) {
    if (column === 6) start = index;
    index += /[\uD800-\uDBFF]/.test(line[index]!) && /[\uDC00-\uDFFF]/.test(line[index + 1] ?? '') ? 2 : 1;
  }
  return { start: Math.min(start, index), end: index };
}
