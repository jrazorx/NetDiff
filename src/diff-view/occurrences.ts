// Les occurrences d'un mot COBOL dans le diff net, pour la mise en évidence au clic (spec, stories 53 à 60),
// sans DOM. Les mots sont ceux du surlignage des mots changés (forEachWord), lus dans les jetons de
// coloration de chaque côté :
// - un mot réservé COBOL, SQL ou CICS, ou un nom (donnée, paragraphe, section), marqueurs :XXXXXX: compris,
//   est un mot ; sa clé est son texte en majuscules ;
// - une variable hôte `:WS-X` est le nom `WS-X`, et une variable qualifiée `:WS-REC.WS-ID` deux noms ;
// - un littéral, un commentaire, une directive, un pseudo-texte, une ponctuation, un niveau, un motif de
//   `PIC` ou un nombre n'est jamais un mot.
// L'index des mots ne se construit qu'au premier clic, pour toute la source.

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
