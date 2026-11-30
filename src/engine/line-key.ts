// La clé de comparaison d'une ligne COBOL en format fixe : ses colonnes 7 à 72, sans blancs de fin.
// Les colonnes 1-6 (zone de séquence) et 73-80 (zone d'identification) sont hors du format de
// référence d'IBM : elles ne doivent jamais créer de différence.
// Les toggles « Ignorer les espaces » et « Ignorer la casse » changent ensuite cette clé, hors des
// littéraux, repérés par l'analyseur lexical : les espaces et la casse d'un littéral changent ce que le
// programme affiche ou écrit (ADR-0003).

import { INITIAL_STATE, lexLineInto, type LexState } from '../cobol-lexer';
import type { ComparisonOptions } from './index';

const FIRST_COLUMN = 7;
const LAST_COLUMN = 72;

/** Une paire de substitution UTF-16 : un caractère hors du plan de base, écrit sur deux unités. */
const SURROGATE = /[\uD800-\uDFFF]/;

/**
 * Les colonnes 7 à 72 de la ligne, comptées en caractères (une lettre accentuée occupe une colonne),
 * sans les espaces de fin. Une ligne vide, ou blanche dans ces colonnes, a pour clé la chaîne vide.
 */
export function lineKey(line: string): string {
  const columns = SURROGATE.test(line)
    ? Array.from(line).slice(FIRST_COLUMN - 1, LAST_COLUMN).join('')
    : line.slice(FIRST_COLUMN - 1, LAST_COLUMN);
  return trimTrailingSpaces(columns);
}

/** Seuls les espaces sont des blancs : une tabulation ou un espace insécable reste visible. */
function trimTrailingSpaces(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0x20) end--;
  return end === text.length ? text : text.slice(0, end);
}

/** Les toggles désactivés : la clé de comparaison est la clé de la ligne. */
export const NO_TOGGLES: ComparisonOptions = Object.freeze({ ignoreWhitespace: false, ignoreCase: false });

/** Vrai si au moins un toggle est actif. */
export function changesKeys(options: ComparisonOptions): boolean {
  return options.ignoreWhitespace || options.ignoreCase;
}

/** Les colonnes 1 à 6, à blanc : une clé commence en colonne 7. */
const SEQUENCE_AREA = '      ';

/**
 * L'état de l'analyseur pour une ligne lue seule. Ses lignes `D` sont du code : leurs littéraux comptent
 * toujours, que la clause `WITH DEBUGGING MODE` soit dans la source, dans le programme qui inclut la
 * copy, ou nulle part.
 */
const LONE_LINE: LexState = Object.freeze({ ...INITIAL_STATE, debuggingMode: true });

/**
 * Le début de chaque littéral dans une clé de comparaison : sans les espaces qui les séparent, deux
 * littéraux `'A' 'B'` se confondraient sinon avec le littéral `'A''B'`.
 */
const LITERAL_START = '\u0000';

/**
 * La clé de comparaison d'une ligne, d'après sa clé `key` (celle de `lineKey`) et les toggles actifs :
 * hors des littéraux, sans espaces (« Ignorer les espaces ») et en minuscules (« Ignorer la casse »).
 *
 * La ligne est analysée seule, sans les lignes qui la précèdent : la clé ne dépend que de la ligne, si
 * bien qu'une ligne a la même clé dans tous les textes de la chaîne (un toggle ne crée jamais de
 * différence), et qu'elle n'est analysée qu'une fois pour toute la chaîne. Le contexte ne change les
 * littéraux d'une ligne que pour une ligne `D` (code ou commentaire selon la source : on la lit comme du
 * code) et une ligne de suite (voir `loneLineState`) ; ailleurs, il ne peut que faire d'un littéral un
 * commentaire (entrée de commentaire, commentaire SQL d'un bloc `EXEC`) : lu seul, il compte donc plus
 * de littéraux, jamais moins.
 */
export function comparisonKey(key: string, options: ComparisonOptions): string {
  if (!key.includes("'") && !key.includes('"')) return outsideLiterals(key, options);
  const line = SEQUENCE_AREA + key;
  let compared = '';
  lexLineInto(line, loneLineState(key), (start, end, kind) => {
    if (kind === 'sequence') return;
    const text = line.slice(start, end);
    compared += kind === 'string' ? LITERAL_START + text : outsideLiterals(text, options);
  });
  return compared;
}

/**
 * L'état dans lequel analyser seule la ligne de clé `key`. Une ligne de suite (`-` en colonne 7) dont le
 * premier caractère non blanc est un délimiteur poursuit un littéral : on la lit comme après un littéral
 * fermé par ce délimiteur en colonne 72. Elle commence alors soit par un seul délimiteur, qui ouvre le
 * reste du littéral, soit par deux, la seconde moitié d'un délimiteur doublé, et le littéral continue
 * après eux (LR, Continuation lines) ; lue depuis l'état initial, elle y verrait un littéral vide suivi
 * de code.
 */
function loneLineState(key: string): LexState {
  if (key[0] !== '-') return LONE_LINE;
  // Seuls les espaces sont sautés, comme le fait l'analyseur.
  const first = /^- *(.?)/.exec(key)![1];
  return first === "'" || first === '"' ? Object.freeze({ ...LONE_LINE, quoteInColumn72: first }) : LONE_LINE;
}

/** Du texte hors des littéraux, selon les toggles. Seuls les espaces sont des blancs (spec, M5). */
function outsideLiterals(text: string, options: ComparisonOptions): string {
  let compared = options.ignoreWhitespace ? text.replaceAll(' ', '') : text;
  if (options.ignoreCase) compared = compared.toLowerCase();
  return compared;
}
