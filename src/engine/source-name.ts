// La détection du nom d'une source sur un texte collé (spec, « Détection du nom »), lue dans les jetons
// de l'analyseur lexical, qui saute déjà les commentaires : le nom qui suit `PROGRAM-ID.` pour un
// programme ; pour une copy, celui de sa première entrée de données (niveau 01 à 49 ou 77).

import { INITIAL_STATE, lexLineInto, type TokenKind } from '../cobol-lexer';

/**
 * Le nom détecté d'un texte collé, null s'il n'en a pas. La recherche s'arrête à l'en-tête de la PROCEDURE
 * DIVISION, que le nom d'un programme et ses données précèdent toujours : un gros programme n'est pas
 * analysé en entier pour rien.
 */
export function detectName(text: string): string | null {
  const reader = new NameReader();
  let state = INITIAL_STATE;
  for (const line of linesOf(text)) {
    state = lexLineInto(line, state, (start, end, kind) => reader.token(line.slice(start, end), kind));
    reader.endLine();
    if (reader.name !== undefined) return reader.name;
    if (state.division === 'procedure') return null;
  }
  return null;
}

/** Les lignes d'un texte, une à une : le nom est presque toujours dans les premières. */
function* linesOf(text: string): Generator<string> {
  for (let start = 0; start < text.length; ) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    yield text.slice(start, text[end - 1] === '\r' ? end - 1 : end);
    start = end + 1;
  }
}

/** Les jetons qui ne disent rien du nom. */
const SKIPPED: ReadonlySet<TokenKind> = new Set(['sequence', 'indicator', 'identification', 'comment', 'whitespace', 'directive']);

/** Suit les jetons d'un texte jusqu'au nom. */
class NameReader {
  /** Le nom trouvé, null si le texte n'en a pas, undefined tant qu'on cherche. */
  name: string | null | undefined;
  #afterProgramId = false;
  /** Après le niveau de la première entrée de données : les morceaux de son nom lus jusqu'ici. */
  #entryName: string | null = null;

  token(text: string, kind: TokenKind): void {
    if (this.name !== undefined) return;
    if (this.#entryName !== null) {
      // Le nom d'une entrée : des mots et des marqueurs :XXXXXX: collés les uns aux autres.
      if (kind === 'word' || kind === 'copy-tag') this.#entryName += text;
      else if (this.#entryName !== '' || !SKIPPED.has(kind)) this.#endEntry();
      return;
    }
    if (this.#afterProgramId && (kind === 'word' || kind === 'string')) {
      // PROGRAM-ID. 'PGMTST1'. : un littéral alphanumérique, sans ses délimiteurs.
      this.name = (kind === 'string' ? text.slice(1, -1) : text).toUpperCase();
      return;
    }
    if (kind === 'keyword' && text.toUpperCase() === 'PROGRAM-ID') this.#afterProgramId = true;
    else if (kind === 'level' && isDataEntryLevel(Number(text))) this.#entryName = '';
  }

  /** Un nom ne continue pas sur la ligne suivante. */
  endLine(): void {
    if (this.name === undefined && this.#entryName) this.#endEntry();
  }

  #endEntry(): void {
    this.name = this.#entryName ? copyName(this.#entryName) : null;
  }
}

/** Le niveau d'une entrée de données (LR, Level-numbers) : 01 à 49, ou 77 ; ni 66, ni 88. */
function isDataEntryLevel(level: number): boolean {
  return (level >= 1 && level <= 49) || level === 77;
}

/** Un nom de copy fait toujours 7 caractères. */
const COPY_NAME_LENGTH = 7;

/**
 * Le nom d'une copy, tiré du nom de sa première entrée. Avec des marqueurs `:XXXXXX:` : ce qui précède le
 * deuxième `:`, sans les `:`, complété en tête par des `?` jusqu'à 7 caractères (le programme appelant
 * fournit ceux qui manquent). Sans marqueur : ses 7 premiers caractères.
 */
function copyName(entryName: string): string {
  const name = entryName.toUpperCase();
  if (!name.includes(':')) return name.slice(0, COPY_NAME_LENGTH);
  const [head = '', tag = ''] = name.split(':');
  return (head + tag).padStart(COPY_NAME_LENGTH, '?');
}
