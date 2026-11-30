// La ressemblance de deux lignes, qui décide de leur appariement dans un bloc déséquilibré (ADR-0005).
//
// Elle se calcule sur ce qui identifie une ligne : ses noms de données, ses littéraux et ses nombres,
// jamais ses mots réservés COBOL, SQL ou CICS, qui reviennent d'une ligne à l'autre (`MOVE … TO …`).
// Chaque mot pèse sa longueur, comme dans delta : un nom de quinze caractères compte plus que `TO`.
// C'est la similarité 2 × commun / total, la mesure de delta et de difflib, sur des mots plutôt que des
// caractères. Un nom prolongé (`WS-CPT` → `WS-CPT-T0007`) compte pour sa partie commune.
//
// Elle ignore les colonnes 1-6 et 73-80, la casse et les espaces, et la colonne 7 : une ligne mise en
// commentaire ressemble toujours au code qu'elle était. Ignorant toujours la casse et les espaces,
// littéraux compris, elle ne dépend pas des toggles : seul le surlignage dans une paire les suit.

import { INITIAL_STATE, isReservedKind, lexLine, lineTokens, type Token, type TokenKind } from '../cobol-lexer';
import type { SideText } from './line-pairs';

/** Ce que la ressemblance retient d'une ligne. */
export interface LineWords {
  /** Ses noms, littéraux et nombres, en majuscules, dans l'ordre. */
  readonly words: readonly string[];
  /** La somme de leurs longueurs. */
  readonly weight: number;
  /** Ses colonnes 8 à 72, en majuscules et sans blancs : ce qui compare deux lignes qui n'ont aucun mot qui compte. */
  readonly text: string;
}

/** Les morceaux d'un nom : un nom qui porte des marqueurs est une suite de ces jetons, sans blanc entre eux. */
const NAME_PARTS: ReadonlySet<TokenKind> = new Set(['word', 'paragraph-name', 'section-name', 'copy-tag']);

/** Les jetons qui n'identifient pas une ligne : la structure du code, et les commentaires flottants. */
const IGNORED: ReadonlySet<TokenKind> = new Set([
  'sequence',
  'indicator',
  'debug-indicator',
  'identification',
  'comment',
  'whitespace',
  'level',
  'picture',
  'directive',
  'punctuation',
]);

/** Les mots du texte d'un littéral : des suites de lettres, de chiffres et de tirets. */
const TEXT_WORD = /[\p{L}\p{N}_$#@-]+/gu;
const ALPHANUMERIC = /[\p{L}\p{N}]/u;

/** Ce que la ressemblance retient de la ligne `index` d'un côté. */
export function lineWords({ lines, tokens }: SideText, index: number): LineWords {
  let line = lines[index]!;
  let tokensOfLine = lineTokens(tokens, index);
  // Une ligne de commentaire se lit comme le code qu'elle contient : la colonne 7 ne compte pas.
  let indicator = tokensOfLine.find((token) => token.kind !== 'sequence');
  if (indicator?.kind === 'comment') {
    line = `${line.slice(0, indicator.start)} ${line.slice(indicator.end)}`;
    tokensOfLine = lexLine(line, INITIAL_STATE).tokens;
    indicator = tokensOfLine.find((token) => token.kind !== 'sequence');
  }
  const words: string[] = [];
  let previous: Token | null = null;
  let text = '';
  for (const token of tokensOfLine) {
    const { kind, start, end } = token;
    if (kind !== 'sequence' && kind !== 'identification' && token !== indicator) text += line.slice(start, end);
    if (IGNORED.has(kind) || isReservedKind(kind)) {
      previous = null;
      continue;
    }
    // Une variable hôte `:WS-ID` est le nom de donnée COBOL `WS-ID`.
    const word = line.slice(kind === 'host-variable' ? start + 1 : start, end).toUpperCase();
    if (kind === 'string') {
      for (const [match] of word.matchAll(TEXT_WORD)) if (ALPHANUMERIC.test(match)) words.push(match);
    } else if (previous && NAME_PARTS.has(previous.kind) && NAME_PARTS.has(kind)) {
      words[words.length - 1] += word;
    } else if (ALPHANUMERIC.test(word)) {
      words.push(word);
    }
    previous = token;
  }
  let weight = 0;
  for (const word of words) weight += word.length;
  return { words, weight, text: text.replace(/\s+/g, '').toUpperCase() };
}

/** La ressemblance de deux lignes, de 0 (rien en commun) à 1 (les mêmes mots). */
export function resemblance(a: LineWords, b: LineWords): number {
  if (a.words.length === 0 || b.words.length === 0) {
    return a.words.length === 0 && b.words.length === 0 && a.text === b.text ? 1 : 0;
  }
  // Plus longue sous-suite commune, pondérée par la longueur des mots communs.
  const m = b.words.length;
  let previous = new Int32Array(m + 1);
  let current = new Int32Array(m + 1);
  for (const wordA of a.words) {
    for (let j = 1; j <= m; j++) {
      const common = commonLength(wordA, b.words[j - 1]!);
      current[j] = Math.max(previous[j]!, current[j - 1]!, common > 0 ? previous[j - 1]! + common : 0);
    }
    [previous, current] = [current, previous];
  }
  return (2 * previous[m]!) / (a.weight + b.weight);
}

/** La longueur commune de deux mots : la leur s'ils sont égaux, celle du plus court si l'autre le prolonge. */
function commonLength(a: string, b: string): number {
  if (a === b) return a.length;
  if (b.length > a.length) return prolongs(b, a) ? a.length : 0;
  return prolongs(a, b) ? b.length : 0;
}

/** `long` prolonge `short` : il commence par lui, suivi d'un tiret (nom COBOL) ou d'un souligné (nom SQL). */
function prolongs(long: string, short: string): boolean {
  const next = long.charCodeAt(short.length);
  return (next === 0x2d || next === 0x5f) && long.startsWith(short);
}
