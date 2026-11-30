// Le surlignage dans une paire de lignes (ADR-0005) : les deux lignes sont comparées par mots COBOL,
// d'après les jetons de l'analyseur lexical. Un nom de donnée, tirets et marqueurs :XXXXXX: compris,
// est un seul mot ; dans les littéraux et les commentaires, ce sont les mots du texte. Jamais de
// surlignage par caractère ni par fragment de nom, contrairement au comparateur Eclipse de RDz.
//
// La comparaison est une plus longue sous-suite commune de mots, comme le diff de mots de git ou de
// delta : les mots hors de la sous-suite sont surlignés. Seules les colonnes 7 à 72 comptent. Elle suit
// les toggles, hors des littéraux : « Ignorer la casse » compare les mots sans leur casse, « Ignorer les
// espaces » ne surligne jamais de blancs.

import { TOKEN_KINDS, type TokenKind } from '../cobol-lexer';
import type { ChangedWords, ComparisonOptions } from './index';
import type { SideText } from './line-pairs';

/** Un mot d'une ligne : ses caractères `start` à `end`, et ce qui le compare aux mots de l'autre ligne. */
interface Word {
  readonly start: number;
  end: number;
  key: string;
  /** Un morceau de nom (nom de donnée ou de procédure, marqueur :XXXXXX:), que le mot suivant peut prolonger. */
  readonly namePart: boolean;
}

/** Les morceaux d'un nom : un nom qui porte des marqueurs est une suite de ces jetons, sans blanc entre eux. */
const NAME_PARTS: ReadonlySet<TokenKind> = new Set(['word', 'paragraph-name', 'section-name', 'copy-tag']);

/** Les jetons dont le texte se compare mot à mot : littéraux, commentaires, directives. */
const TEXTS: ReadonlySet<TokenKind> = new Set(['string', 'comment', 'directive']);

/** Les mots d'un texte : les suites de lettres, de chiffres et de tirets, les blancs, et chaque autre caractère. */
const TEXT_WORD = /\s+|[\p{L}\p{N}_$#@-]+|[^\s\p{L}\p{N}_$#@-]/gu;

/** Les mots retirés de la ligne `baseLine` de la base, et ceux ajoutés dans la ligne `afterLine` de l'Après. */
export function changedWords(
  base: SideText,
  baseLine: number,
  after: SideText,
  afterLine: number,
  options: ComparisonOptions,
): { removed: ChangedWords[]; added: ChangedWords[] } {
  const a = wordsOf(base, baseLine, options);
  const b = wordsOf(after, afterLine, options);
  const n = a.length;
  const m = b.length;
  // common[i * (m + 1) + j] : la longueur de la plus longue sous-suite commune de a[i..] et b[j..].
  const width = m + 1;
  const common = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      common[i * width + j] =
        a[i]!.key === b[j]!.key
          ? common[(i + 1) * width + j + 1]! + 1
          : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
    }
  }
  const removed: ChangedWords[] = [];
  const added: ChangedWords[] = [];
  const baseText = base.lines[baseLine]!;
  const afterText = after.lines[afterLine]!;
  // Un groupe par intervalle entre deux mots communs ; à égalité, les mots retirés passent avant les ajoutés.
  let group = 0;
  let inGap = false;
  for (let i = 0, j = 0; i < n || j < m; ) {
    if (i < n && j < m && a[i]!.key === b[j]!.key) {
      if (inGap) group++;
      inGap = false;
      i++;
      j++;
    } else if (i < n && (j >= m || common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) {
      push(removed, baseText, a[i++]!, group);
      inGap = true;
    } else {
      push(added, afterText, b[j++]!, group);
      inGap = true;
    }
  }
  return { removed: removed.map((words) => trimmed(baseText, words)), added: added.map((words) => trimmed(afterText, words)) };
}

/**
 * Des mots changés sans les blancs qui les bordent : quand un nom s'allonge, les blancs d'alignement qui
 * le suivent changent aussi, mais seul le mot compte. Des blancs qui changent seuls restent surlignés.
 */
function trimmed(line: string, words: ChangedWords): ChangedWords {
  let { start, end } = words;
  while (start < end && line.charCodeAt(start) === 0x20) start++;
  while (end > start && line.charCodeAt(end - 1) === 0x20) end--;
  return start === end ? words : { start, end, group: words.group };
}

/** Ajoute un mot changé, collé au précédent du même groupe s'il n'en est séparé que par des blancs. */
function push(words: ChangedWords[], line: string, word: Word, group: number): void {
  const last = words.at(-1);
  if (last && last.group === group && line.slice(last.end, word.start).trim() === '') {
    words[words.length - 1] = { start: last.start, end: word.end, group };
  } else {
    words.push({ start: word.start, end: word.end, group });
  }
}

/** Les mots de la ligne `index`, colonnes 7 à 72, selon les toggles. */
function wordsOf({ lines, tokens }: SideText, index: number, options: ComparisonOptions): Word[] {
  const line = lines[index]!;
  const words: Word[] = [];
  const keyOf = (text: string, literal: boolean) => (options.ignoreCase && !literal ? text.toUpperCase() : text);
  const first = tokens.lineStarts[index]!;
  const last = tokens.lineStarts[index + 1]!;
  for (let t = first, start = 0; t < last; start = tokens.ends[t++]!) {
    const end = tokens.ends[t]!;
    const kind = TOKEN_KINDS[tokens.kinds[t]!]!;
    if (kind === 'sequence' || kind === 'identification') continue;
    if (kind === 'whitespace') {
      if (!options.ignoreWhitespace) words.push({ start, end, key: line.slice(start, end), namePart: false });
      continue;
    }
    if (TEXTS.has(kind)) {
      const literal = kind === 'string';
      for (const match of line.slice(start, end).matchAll(TEXT_WORD)) {
        const text = match[0];
        if (!literal && options.ignoreWhitespace && text.trim() === '') continue;
        const wordStart = start + match.index;
        words.push({ start: wordStart, end: wordStart + text.length, key: keyOf(text, literal), namePart: false });
      }
      continue;
    }
    const text = line.slice(start, end);
    const previous = words.at(-1);
    const namePart = NAME_PARTS.has(kind);
    if (namePart && previous?.namePart && previous.end === start) {
      previous.end = end;
      previous.key += keyOf(text, false);
    } else {
      words.push({ start, end, key: keyOf(text, false), namePart });
    }
  }
  return words;
}
