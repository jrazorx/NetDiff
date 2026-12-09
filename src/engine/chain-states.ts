// Les états collés d'une chaîne (Avant 1, Après 1, Avant 2…), chacun préparé une seule fois par la table
// de clés du calcul, et la taille des diffs déjà calculés de l'un à l'autre : le diff net, les écarts
// tiers et les contrôles de saisie s'en servent sans rien découper ni comparer deux fois.
//
// Un état est désigné par son rang dans la chaîne, à partir de 0 : l'Avant du change set c (à partir
// de 1) a le rang 2c − 2, son Après le rang 2c − 1.

import type { KeyTable, PreparedText } from './diff-side';
import type { Chain, ChainState, ChangeSet, StateOrigin } from './index';
import { diffPrepared, type LineChanges } from './line-diff';

export class ChainStates {
  readonly #texts: readonly (string | undefined)[];
  readonly #origins: readonly StateOrigin[];
  readonly #prepared: (PreparedText | undefined)[];
  readonly #sizes = new Map<number, number>();
  /** Le nombre de lignes de chaque clé, pour `sizeAtLeast` : toujours à zéro entre deux appels. */
  #counts = new Int32Array(0);
  readonly table: KeyTable;

  constructor(chain: Chain, table: KeyTable) {
    this.#texts = chain.changeSets.flatMap(({ before, after }) => [before, after]);
    this.#origins = stateOrigins(chain);
    this.#prepared = new Array<PreparedText | undefined>(this.#texts.length);
    this.table = table;
  }

  /**
   * Vrai si aucun de ces états n'est collé : leur place dans la chaîne vient des noms d'un dossier importé
   * (ou d'un état vide voulu). Les alertes qui les concernent prennent leur variante d'import.
   */
  nonePasted(...states: number[]): boolean {
    return states.every((state) => this.#origins[state] !== 'pasted');
  }

  /** Le nombre de change sets de la chaîne, incomplets compris. */
  get changeSets(): number {
    return this.#texts.length / 2;
  }

  /** Le texte collé d'un état, undefined s'il n'est pas encore collé. */
  text(state: number): string | undefined {
    return this.#texts[state];
  }

  /** Vrai si le texte de l'état est le même que celui de l'état précédent : il n'est gardé et préparé qu'une fois. */
  sameAsPrevious(state: number): boolean {
    return state > 0 && this.#texts[state] !== undefined && this.#texts[state] === this.#texts[state - 1];
  }

  /** Retient la préparation d'un état, faite par le calcul du diff net. */
  remember(state: number, prepared: PreparedText): void {
    this.#prepared[state] = prepared;
  }

  /** Le texte préparé d'un état collé ; celui d'un texte identique à l'état précédent est le même. */
  prepared(state: number): PreparedText {
    let prepared = this.#prepared[state];
    if (prepared) return prepared;
    const text = this.#texts[state];
    if (text === undefined) throw new Error(`État ${state} pas encore collé`);
    prepared = this.sameAsPrevious(state) ? this.prepared(state - 1) : this.table.prepare(splitLines(text));
    this.#prepared[state] = prepared;
    return prepared;
  }

  /** Retient la taille (lignes supprimées et ajoutées) d'un diff déjà calculé de l'état `from` vers l'état `to`. */
  rememberSize(from: number, to: number, changes: LineChanges): void {
    this.#sizes.set(this.#key(from, to), countOnes(changes.removed) + countOnes(changes.added));
  }

  /** Le diff de l'état `from` vers l'état `to`, dont la taille est retenue. */
  diff(from: number, to: number): LineChanges {
    const changes = diffPrepared(this.prepared(from), this.prepared(to), this.table.size);
    this.rememberSize(from, to, changes);
    return changes;
  }

  /** La taille du diff de l'état `from` vers l'état `to` : ses lignes supprimées et ajoutées. */
  size(from: number, to: number): number {
    const size = this.#sizes.get(this.#key(from, to));
    if (size !== undefined) return size;
    if (this.#texts[from] === this.#texts[to]) return 0;
    this.diff(from, to);
    return this.#sizes.get(this.#key(from, to))!;
  }

  /**
   * Une borne inférieure de la taille du diff de `from` vers `to`, en temps linéaire et sans diff : l'écart
   * entre leurs multiensembles de clés (une ligne commune aux deux textes n'est appariée qu'à une ligne de
   * même clé). Exacte quand aucune ligne n'a changé de place, comme l'estimation de similarité de git
   * pour les renommages.
   */
  sizeAtLeast(from: number, to: number): number {
    const size = this.#sizes.get(this.#key(from, to));
    if (size !== undefined) return size;
    const a = this.prepared(from).ids;
    const b = this.prepared(to).ids;
    if (a === b) return 0;
    if (this.#counts.length < this.table.size) this.#counts = new Int32Array(this.table.size);
    const counts = this.#counts;
    for (let i = 0; i < a.length; i++) counts[a[i]!]!++;
    for (let i = 0; i < b.length; i++) counts[b[i]!]!--;
    let distance = 0;
    // Chaque clé ne compte qu'une fois : remise à zéro dès qu'elle est comptée.
    for (let i = 0; i < a.length; i++) {
      distance += Math.abs(counts[a[i]!]!);
      counts[a[i]!] = 0;
    }
    for (let i = 0; i < b.length; i++) {
      distance += Math.abs(counts[b[i]!]!);
      counts[b[i]!] = 0;
    }
    return distance;
  }

  /** Le nombre de lignes d'un état collé. */
  length(state: number): number {
    return this.prepared(state).ids.length;
  }

  /** Vrai si deux états ont les mêmes clés de comparaison : leur diff est vide. */
  same(a: number, b: number): boolean {
    const size = this.#sizes.get(this.#key(a, b));
    if (size !== undefined) return size === 0;
    const x = this.prepared(a).ids;
    const y = this.prepared(b).ids;
    if (x === y) return true;
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  #key(from: number, to: number): number {
    return from * this.#texts.length + to;
  }
}

/** L'origine du texte d'un côté d'un change set : collé si rien ne la dit. */
export function originOf({ origins }: ChangeSet, side: ChainState['side']): StateOrigin {
  return origins?.[side] ?? 'pasted';
}

/** L'origine de chaque état d'une chaîne, dans l'ordre de ses textes : Avant 1, Après 1, Avant 2… */
export function stateOrigins({ changeSets }: Chain): StateOrigin[] {
  return changeSets.flatMap((changeSet) => [originOf(changeSet, 'before'), originOf(changeSet, 'after')]);
}

/** Le nom d'un côté d'un change set dans les textes : « Avant » ou « Après ». */
export function sideName(side: ChainState['side']): 'Avant' | 'Après' {
  return side === 'before' ? 'Avant' : 'Après';
}

/** Le rang d'un état dans la chaîne. */
export function stateIndex({ changeSet, side }: ChainState): number {
  return 2 * (changeSet - 1) + (side === 'after' ? 1 : 0);
}

/** L'état d'un rang de la chaîne. */
export function stateAt(index: number): ChainState {
  return { changeSet: (index >> 1) + 1, side: index % 2 === 0 ? 'before' : 'after' };
}

export function countOnes(flags: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < flags.length; i++) count += flags[i]!;
  return count;
}

/** Les lignes d'un texte collé, sans leurs fins de ligne CRLF ou LF ; une fin de ligne finale n'ajoute pas de ligne. */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
