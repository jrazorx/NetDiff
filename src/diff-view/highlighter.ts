// La mise en évidence active du diff (spec, stories 53 à 77) : son état, ses sources et sa navigation, à part
// du reste de l'affichage (diff-view.ts), qui lui transmet les gestes du relecteur.
//
// Une seule mise en évidence est active à la fois : celle du mot cliqué, ou celle qu'une autre source lui
// confie par `highlight()`. Elle reste au défilement, à la navigation, à « Tout déplier » et au passage d'une
// vue à l'autre ; un clic hors de tout mot ou Échap l'efface.
//
// Une sélection de texte dans une seule cellule de code, sur une ligne, de 2 à 200 caractères et pas faite
// que de blancs, met en évidence, après un court délai, toutes les occurrences de son texte (spec, stories
// 68 à 73). Elle remplace la mise en évidence du clic tant qu'elle est active : une sélection vide, ou qui
// ne déclenche plus rien, rend la main à celle du clic, qui revient. Redessiner les lignes d'une mise en
// évidence garde la sélection sur les mêmes caractères. Le double-clic sélectionne le mot COBOL entier,
// tirets et marqueurs compris, et non le mot du navigateur.
//
// Ses occurrences ont leur voie sur le ruban et leur compte dans la ligne d'état. F7 et ⇧F7 passent de
// l'une à l'autre, par la navigation des différences, depuis le mot cliqué ou le texte sélectionné.

import type { NetDiff } from '../engine';
import { characterAt, domPoint, type CellLine, type CodeCells } from './code-cells';
import { visibleRange } from './columns';
import type { DisplayItem } from './display-items';
import { ROW_HEIGHT, type Side } from './document';
import { countedRank, drawSearch, placeSearch, type PlacedOccurrences } from './highlight';
import type { Layout } from './layout';
import { step, type Screen } from './navigation';
import { TextIndex, WordIndex, wordAround, type Occurrence, type Search, type SideKind, type Word } from './occurrences';
import type { OccurrenceLane, Ribbon } from './ribbon';
import { occurrenceMarkerTitle, type HighlightSummary, type SideNames } from './texts';

/** Le court délai après lequel une sélection de texte met ses occurrences en évidence, en millisecondes, comme dans VS Code. */
const SELECTION_DELAY = 300;

/** Les bornes, en caractères, d'une sélection qui déclenche la recherche de son texte. */
const SELECTION_LENGTH = { min: 2, max: 200 };

/** Le caractère d'une cellule de code sous la souris, au clic ou au double-clic. */
interface PointedCharacter {
  readonly cell: Element;
  /** La ligne que montre la cellule ; null pour une ligne de bandeau. */
  readonly line: CellLine | null;
  /** Le rang du caractère dans le texte de la cellule. */
  readonly character: number;
  /** Le rang, dans la ligne, du premier caractère de la cellule : celui de la colonne 7. */
  readonly first: number;
  /** Le mot d'un clic qui contient le caractère, rangé dans la ligne ; null hors des mots et dans un bandeau. */
  readonly word: Word | null;
}

/** Ce que la mise en évidence lit du document de la vue affichée, qui change au passage d'une vue à l'autre. */
export interface DisplayedDocument {
  readonly sides: Readonly<Record<SideKind, Side>>;
  readonly items: readonly DisplayItem[];
  /** Les positions verticales de ce qui est affiché, selon les zones repliées. */
  readonly layout: Layout;
}

/** Ce que la mise en évidence demande à l'affichage du diff. */
export interface HighlightHost {
  /** Le document de la vue affichée. */
  document(): DisplayedDocument;
  /** Ses cellules de code, et la sélection de texte qui y a un bout. */
  readonly cells: CodeCells;
  readonly ribbon: Ribbon;
  /** Le nom des deux côtés, dans les infobulles des repères. */
  readonly names: SideNames;
  /** Les rangées visibles à l'écran. */
  screen(): Screen;
  /** Amène la rangée `row` au milieu de l'écran. */
  center(row: number): void;
  /** Déplie la zone repliée qu'est l'élément affiché de rang `item`. */
  unfold(item: number): void;
  /** Un avis passager, quand F7 fait le tour. */
  notice(message: string): void;
  /** Appelé à chaque changement de la mise en évidence ou de son compte, avec ce qu'en dit la ligne d'état (null : plus rien). */
  report(summary: HighlightSummary | null): void;
}

export class Highlighter {
  readonly #netDiff: NetDiff;
  readonly #host: HighlightHost;
  /** La mise en évidence affichée, et ses occurrences comptées, à leur place dans la vue affichée. */
  #active: { readonly search: Search; readonly placed: PlacedOccurrences } | null = null;
  /** La mise en évidence du clic, ou celle confiée par `highlight()`. */
  #clicked: Search | null = null;
  /** La clé du mot cliqué dont les occurrences sont celles du clic. */
  #clickedKey: string | null = null;
  /** La mise en évidence de la sélection de texte active, qui remplace celle du clic. */
  #selected: Search | null = null;
  /** Le texte de la dernière sélection examinée ; null pour une sélection vide ou qui ne déclenche rien. */
  #examined: string | null = null;
  /** L'attente du court délai d'une sélection. */
  #selectionTimer: ReturnType<typeof setTimeout> | undefined;
  /** L'index des mots de la source, construit au premier clic sur un mot, ou au premier double-clic. */
  #words: WordIndex | null = null;
  /** Le texte affiché de la source, préparé à la première sélection. */
  #texts: TextIndex | null = null;
  /**
   * L'occurrence d'où partent F7 et ⇧F7, par son rang dans les occurrences comptées de la mise en évidence
   * affichée : celle du mot cliqué ou du texte sélectionné, puis celle où ils ont mené. Null sans mise en
   * évidence, ou pour une mise en évidence venue d'ailleurs : ils partent alors de l'écran.
   */
  #current: number | null = null;
  /** Vrai quand F7 ou ⇧F7 a mené à l'occurrence `#current` : la ligne d'état dit alors « 4 sur 12 ». */
  #reached = false;
  /** Ce que la ligne d'état dit de la mise en évidence, tel que transmis la dernière fois. */
  #reported = '';

  constructor(netDiff: NetDiff, host: HighlightHost) {
    this.#netDiff = netDiff;
    this.#host = host;
    document.addEventListener('selectionchange', this.#onSelectionChange);
  }

  /** Vrai si une mise en évidence est affichée. */
  get active(): boolean {
    return this.#active !== null;
  }

  /**
   * Les occurrences de la mise en évidence active que compte la ligne d'état, dans l'ordre du document de la
   * vue affichée : une ligne inchangée y compte une fois. Vide sans mise en évidence.
   */
  get occurrences(): readonly Occurrence[] {
    return this.#active?.placed.occurrences ?? [];
  }

  /**
   * Met en évidence les occurrences d'une recherche, à la place de la mise en évidence active ; null l'efface.
   * Comme celle d'un clic, une sélection de texte la remplace tant qu'elle est active.
   */
  highlight(search: Search | null): void {
    this.#clicked = search;
    this.#clickedKey = null;
    this.#selected = null;
    this.#show(search);
  }

  /**
   * Amène au milieu de l'écran l'occurrence de rang `index` de `occurrences`, en dépliant au besoin sa zone
   * repliée. F7 et ⇧F7 repartent d'elle.
   */
  reveal(index: number): void {
    const place = this.#active?.placed.places[index];
    if (!place) return;
    const { layout } = this.#host.document();
    if (layout.isCollapsed(place.item)) this.#host.unfold(place.item);
    this.#host.center(layout.rowOf(place));
    this.#current = index;
    this.#report();
  }

  /**
   * Passe à l'occurrence suivante (1) ou précédente (-1) de la mise en évidence active, par la même
   * navigation que les différences, bouclage et avis compris : depuis l'occurrence courante, sinon depuis
   * l'écran. Sans mise en évidence, rien.
   */
  next(direction: 1 | -1): void {
    if (!this.#active) return;
    const { places } = this.#active.placed;
    const { layout } = this.#host.document();
    const next = step(places.length, (index) => layout.rowOf(places[index]!), this.#current, direction, this.#host.screen());
    if (!next) return;
    if (next.wrapped) this.#host.notice(`Retour à la ${direction > 0 ? 'première' : 'dernière'} occurrence.`);
    this.#reached = true;
    this.reveal(next.index);
  }

  /** Échap : efface la mise en évidence, et la sélection de texte qui l'allume ou allait l'allumer. */
  clear(): void {
    clearTimeout(this.#selectionTimer);
    if (this.#selectionText() !== null) document.getSelection()!.removeAllRanges();
    this.#examined = null;
    this.highlight(null);
  }

  /**
   * Un clic dans le document : met en évidence les occurrences du mot cliqué, ou efface la mise en évidence
   * si le clic ne tombe sur aucun mot. Une sélection de texte faite à la souris n'est pas un clic sur un mot.
   * F7 et ⇧F7 partent ensuite du mot cliqué, même s'il était déjà en évidence.
   */
  click(event: MouseEvent): void {
    if (document.getSelection()?.isCollapsed === false) return;
    const pointed = this.#pointedCharacter(event);
    const word = pointed?.word;
    if (!word) return this.highlight(null);
    if (word.key !== this.#clickedKey) {
      this.highlight(this.#wordIndex().search(word.key));
      this.#clickedKey = word.key;
    } else if (this.#selected) {
      // Le clic a vidé la sélection : le mot cliqué reprend la main.
      this.#selected = null;
      this.#show(this.#clicked);
    }
    const { side, line } = pointed.line!;
    const { search, placed } = this.#active!;
    this.#current = countedRank(this.#host.document().items, search, placed, { side, line, start: word.start, end: word.end });
    // La ligne d'état redonne le compte, jusqu'au prochain F7.
    this.#reached = false;
    this.#report();
  }

  /**
   * Un double-clic dans une cellule de code : sélectionne le mot COBOL entier, tirets et marqueurs compris,
   * au lieu du mot du navigateur, qui s'arrête aux tirets : le mot d'un clic (une variable hôte sans son
   * deux-points), ou, hors des mots (un littéral, un commentaire), la suite de lettres, de chiffres et de
   * tirets autour du caractère double-cliqué.
   */
  doubleClick(event: MouseEvent): void {
    const pointed = this.#pointedCharacter(event);
    if (!pointed) return;
    const { cell, character, first, word } = pointed;
    const range = word ? { start: word.start - first, end: word.end - first } : wordAround(cell.textContent ?? '', character);
    if (range) document.getSelection()?.setBaseAndExtent(...domPoint(cell, range.start), ...domPoint(cell, range.end));
  }

  /**
   * Le document a été reconstruit, au passage d'une vue à l'autre : la mise en évidence s'y redessine, avec les
   * mêmes occurrences comptées, parfois dans un autre ordre au sein d'une différence. F7 repart de la même.
   */
  documentReplaced(): void {
    const active = this.#active;
    if (!active) return;
    const { sides, items } = this.#host.document();
    this.#host.cells.keepSelection(() => drawSearch(sides, active.search, true));
    const from = this.#current === null ? undefined : active.placed.occurrences[this.#current];
    this.#active = { search: active.search, placed: placeSearch(items, active.search) };
    this.#current = from ? this.#active.placed.occurrences.indexOf(from) : null;
    this.#host.ribbon.setOccurrences(this.#lane());
  }

  /** Des zones se sont repliées ou dépliées : la ligne d'état recompte les occurrences repliées. */
  layoutChanged(): void {
    this.#report();
  }

  destroy(): void {
    document.removeEventListener('selectionchange', this.#onSelectionChange);
    clearTimeout(this.#selectionTimer);
  }

  /** Affiche une mise en évidence à la place de celle qui l'est, ou plus rien (null) : F7 part alors de l'écran. */
  #show(search: Search | null): void {
    const { sides, items } = this.#host.document();
    this.#host.cells.keepSelection(() => {
      if (this.#active) drawSearch(sides, this.#active.search, false);
      this.#active = search && { search, placed: placeSearch(items, search) };
      if (this.#active) drawSearch(sides, this.#active.search, true);
    });
    this.#current = null;
    this.#reached = false;
    this.#host.ribbon.setOccurrences(this.#lane());
    this.#report();
  }

  /** La voie des occurrences de la mise en évidence active, sur le ruban. */
  #lane(): OccurrenceLane | null {
    if (!this.#active) return null;
    const { search, placed } = this.#active;
    const { layout } = this.#host.document();
    const total = placed.places.length;
    return {
      count: total,
      height: ROW_HEIGHT,
      top: (index) => layout.rowOf(placed.places[index]!) * ROW_HEIGHT,
      title: (first, last) => occurrenceMarkerTitle(search.label, first, last, total, placed.occurrences[first]!, this.#host.names),
    };
  }

  /** Transmet ce que la ligne d'état dit de la mise en évidence, s'il a changé. */
  #report(): void {
    const active = this.#active;
    const { layout } = this.#host.document();
    const summary: HighlightSummary | null = active && {
      label: active.search.label,
      count: active.placed.places.length,
      folded: active.placed.places.reduce((folded, place) => folded + (layout.isCollapsed(place.item) ? 1 : 0), 0),
      position: this.#reached ? this.#current : null,
    };
    const key = summary ? `${summary.label}\n${summary.count}\n${summary.folded}\n${summary.position}` : '';
    if (key === this.#reported) return;
    this.#reported = key;
    this.#host.report(summary);
  }

  /**
   * Le texte de la sélection, s'il déclenche une recherche : dans une seule cellule de code, de 2 à 200
   * caractères, pas fait que de blancs ; null sinon.
   */
  #selectionText(): string | null {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!this.#host.cells.around(range.commonAncestorContainer)) return null;
    const text = range.toString();
    const length = Array.from(text).length;
    return length >= SELECTION_LENGTH.min && length <= SELECTION_LENGTH.max && /\S/.test(text) ? text : null;
  }

  readonly #onSelectionChange = () => {
    clearTimeout(this.#selectionTimer);
    this.#selectionTimer = setTimeout(() => this.#examineSelection(), SELECTION_DELAY);
  };

  /** Met en évidence le texte sélectionné, ou rend la main à la mise en évidence du clic si la sélection ne déclenche rien. */
  #examineSelection(): void {
    const text = this.#selectionText();
    if (text === this.#examined) return;
    this.#examined = text;
    if (text === null) {
      if (!this.#selected) return;
      this.#selected = null;
      return this.#show(this.#clicked);
    }
    this.#texts ??= new TextIndex(this.#netDiff.reconstructedBase, this.#netDiff.after);
    this.#selected = this.#texts.search(text);
    this.#show(this.#selected);
    this.#current = this.#selectedOccurrence();
  }

  /** Le rang, parmi les occurrences comptées de la mise en évidence affichée, de celle où commence la sélection de texte. */
  #selectedOccurrence(): number | null {
    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const start = range && this.#host.cells.point(range.startContainer, range.startOffset);
    const active = this.#active;
    if (!active || !start?.line) return null;
    const { side, line } = start.line;
    const at = this.#firstVisible(start.line) + start.offset;
    const occurrence = active.search[side].find((other) => other.line === line && other.start <= at && at < other.end);
    return occurrence ? countedRank(this.#host.document().items, active.search, active.placed, occurrence) : null;
  }

  /**
   * Le caractère d'une cellule de code sous la souris, et le mot d'un clic qui le contient ; null hors des
   * caractères d'une cellule (un blanc après la fin de la ligne, la marge).
   */
  #pointedCharacter(event: MouseEvent): PointedCharacter | null {
    const cell = this.#host.cells.around(event.target as Node);
    const character = cell && characterAt(cell, event.clientX, event.clientY);
    if (!cell || character === null) return null;
    const line = this.#host.cells.lineOf(cell);
    const first = line ? this.#firstVisible(line) : 0;
    const word = line && this.#wordIndex().wordAt(line.side, line.line, first + character);
    return { cell, line, character, first, word };
  }

  /** Le rang, dans sa ligne, du premier caractère affiché d'une ligne d'un côté : celui de sa colonne 7. */
  #firstVisible({ side, line }: CellLine): number {
    return visibleRange(this.#host.document().sides[side].lines[line]!).start;
  }

  /** L'index des mots de la source, construit au premier besoin. */
  #wordIndex(): WordIndex {
    return (this.#words ??= new WordIndex(
      { lines: this.#netDiff.reconstructedBase, tokens: this.#netDiff.tokens.reconstructedBase },
      { lines: this.#netDiff.after, tokens: this.#netDiff.tokens.after },
    ));
  }
}
