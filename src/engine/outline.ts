// L'outline d'un côté du diff net (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses
// paragraphes, dans l'ordre du texte, lus dans les jetons de l'analyseur lexical. Une liste plate d'objets
// simples, pour passer du Worker à la page par clonage structuré.

import { TOKEN_KINDS, type SourceTokens, type TokenKind } from '../cobol-lexer';
import type { Outline, OutlineNode, OutlineNodeKind } from './index';

/** Le rang de chaque genre de nœud : un en-tête ferme les nœuds ouverts de même rang ou de rang plus profond. */
const RANK: Readonly<Record<OutlineNodeKind, number>> = { division: 0, declaratives: 1, section: 2, paragraph: 3 };

/** Les mots qui précèdent `DIVISION` dans un en-tête de division. */
const DIVISION_WORDS: ReadonlySet<string> = new Set(['IDENTIFICATION', 'ID', 'ENVIRONMENT', 'DATA', 'PROCEDURE']);

/** Largeur de la zone A, colonnes 8 à 11 : un en-tête y commence, avant la colonne B. */
const AREA_A_WIDTH = 4;

/** Un en-tête lu sur une ligne, ou la ligne `END DECLARATIVES`, qui ferme les DECLARATIVES. */
type Header = NodeHeader | { readonly kind: 'end-declaratives' };

interface NodeHeader {
  readonly kind: OutlineNodeKind;
  readonly label: string;
  /** Pour une division : le mot qui la nomme, en majuscules. */
  readonly division?: string;
}

/** L'outline d'un côté : `lines` et ses jetons `tokens`, sans repère encore (`markOutlines` les pose). */
export function outlineOf(lines: readonly string[], tokens: SourceTokens): MutableNode[] {
  const nodes: MutableNode[] = [];
  const open: number[] = [];
  const words = new LineWords(tokens);
  let division: string | null = null;
  for (let line = 0; line < lines.length; line++) {
    const header = headerOf(lines[line]!, words.at(line));
    if (!header) continue;
    if (header.kind === 'end-declaratives') {
      // Ses sections finissent avant elle, les DECLARATIVES avec elle : la suite retombe dans la division.
      if (!open.some((node) => nodes[node]!.kind === 'declaratives')) continue;
      close(RANK.section, line);
      nodes[open.pop()!]!.end = line + 1;
      continue;
    }
    if (header.kind === 'paragraph' && division !== null && division !== 'PROCEDURE') continue;
    if (header.division !== undefined) division = header.division;
    close(RANK[header.kind], line);
    nodes.push({ kind: header.kind, label: header.label, line, end: lines.length, parent: open.at(-1) ?? null, mark: null, overlap: false });
    open.push(nodes.length - 1);
  }
  return nodes;

  /** Ferme en `line` les nœuds ouverts de rang `rank` ou plus profond. */
  function close(rank: number, line: number): void {
    while (open.length > 0 && RANK[nodes[open.at(-1)!]!.kind] >= rank) nodes[open.pop()!]!.end = line;
  }
}

/** Un nœud de l'outline en construction : ses repères se posent après coup. */
export type MutableNode = { -readonly [K in keyof OutlineNode]: OutlineNode[K] };

/**
 * Le nœud le plus profond de `outline` qui contient la ligne `line`, par son rang, ou null : aucune ligne, ou
 * une ligne qui précède le premier en-tête. Les portées des nœuds qui contiennent une ligne sont emboîtées :
 * c'est le dernier en-tête qui la précède, ou le premier de ses parents qui s'étend jusqu'à elle.
 */
export function deepestNode(outline: Outline, line: number | null): number | null {
  if (line === null) return null;
  // Le dernier nœud dont l'en-tête n'est pas après la ligne.
  let node = headersUpTo(outline, line) - 1;
  // Fermé avant la ligne (des DECLARATIVES, ou une section qu'elles contiennent) : la ligne est à un parent.
  while (node >= 0 && outline[node]!.end <= line) node = outline[node]!.parent ?? -1;
  return node >= 0 ? node : null;
}

/** Le nombre de nœuds de `outline` dont l'en-tête n'est pas après la ligne `line` : les en-têtes sont dans l'ordre du texte. */
export function headersUpTo(outline: Outline, line: number): number {
  let low = 0;
  let high = outline.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (outline[middle]!.line <= line) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** L'en-tête que porte la ligne `text`, dont `words` lit les mots, ou null : il commence en zone A d'une ligne de code. */
function headerOf(text: string, words: LineWords): Header | null {
  const first = words.first();
  if (!first) return null;
  if (first.kind === 'paragraph-name') return { kind: 'paragraph', label: text.slice(first.start, first.end) };
  const second = words.next();
  const followedBy = second?.kind === 'keyword' ? text.slice(second.start, second.end).toUpperCase() : null;
  // Une section à nom défini par le programmeur, ou à nom réservé : WORKING-STORAGE SECTION, LINKAGE SECTION…
  if ((first.kind === 'section-name' || first.kind === 'keyword') && followedBy === 'SECTION') {
    return { kind: 'section', label: text.slice(first.start, second!.end) };
  }
  if (first.kind !== 'keyword') return null;
  const word = text.slice(first.start, first.end).toUpperCase();
  if (followedBy === 'DIVISION' && DIVISION_WORDS.has(word)) {
    return { kind: 'division', label: text.slice(first.start, second!.end), division: word === 'ID' ? 'IDENTIFICATION' : word };
  }
  if (word === 'DECLARATIVES') return { kind: 'declaratives', label: text.slice(first.start, first.end) };
  if (word === 'END' && followedBy === 'DECLARATIVES') return { kind: 'end-declaratives' };
  return null;
}

/**
 * Un mot d'une ligne : un jeton, ou un nom fait de jetons collés, ses marqueurs :XXXXXX: compris
 * (`:PFX:-INIT`), qui prend la catégorie de ses morceaux qui ne sont pas des marqueurs.
 */
interface Word {
  readonly start: number;
  readonly end: number;
  readonly kind: TokenKind;
}

/** Les morceaux d'un nom défini par le programmeur. */
const NAME_PARTS: ReadonlySet<TokenKind> = new Set(['copy-tag', 'paragraph-name', 'section-name', 'word']);

/** Les mots d'une ligne de code, lus un à un dans les tableaux typés des jetons de la source, sans allouer ses jetons. */
class LineWords {
  readonly #tokens: SourceTokens;
  #last = 0;
  #next = 0;
  #start = 0;

  constructor(tokens: SourceTokens) {
    this.#tokens = tokens;
  }

  /** Se place au début de la ligne `line`. */
  at(line: number): this {
    this.#next = this.#tokens.lineStarts[line]!;
    this.#last = this.#tokens.lineStarts[line + 1]!;
    this.#start = 0;
    return this;
  }

  /** Le premier mot d'une ligne de code, s'il commence en zone A ; null pour une ligne de commentaire. */
  first(): Word | null {
    if (this.#kind() !== 'sequence') return null;
    this.#take();
    const indicator = this.#kind();
    if (indicator !== 'indicator' && indicator !== 'debug-indicator') return null;
    const columnB = this.#take() + AREA_A_WIDTH;
    while (this.#kind() === 'whitespace') this.#take();
    return this.#start < columnB ? this.next() : null;
  }

  /** Le mot suivant, après les blancs. */
  next(): Word | null {
    while (this.#kind() === 'whitespace') this.#take();
    const start = this.#start;
    let kind = this.#kind();
    if (kind === null) return null;
    let end = this.#take();
    if (NAME_PARTS.has(kind)) {
      for (let part = this.#kind(); part !== null && NAME_PARTS.has(part); part = this.#kind()) {
        if (kind === 'copy-tag') kind = part;
        end = this.#take();
      }
    }
    return { start, end, kind };
  }

  /** La catégorie du jeton suivant, null en fin de ligne. */
  #kind(): TokenKind | null {
    return this.#next < this.#last ? TOKEN_KINDS[this.#tokens.kinds[this.#next]!]! : null;
  }

  /** Passe le jeton suivant : rend sa fin. */
  #take(): number {
    this.#start = this.#tokens.ends[this.#next++]!;
    return this.#start;
  }
}
