// Un côté du diff ligne à ligne, en tableaux typés : une source de 50 000 lignes y tient en
// quelques centaines de Kio, quel que soit le nombre de change sets.

import type { ComparisonOptions } from './index';
import { changesKeys, comparisonKey, lineKey, NO_OPTIONS } from './line-key';

/** Un texte préparé une fois pour toutes les comparaisons où il entre : une ligne n'y est qu'un entier. */
export interface PreparedText {
  /** L'identifiant de la clé de chaque ligne : deux lignes ont le même identifiant si leurs clés sont égales. */
  readonly ids: Int32Array;
  /**
   * L'indentation de la clé de chaque ligne (une tabulation va au multiple de 8 suivant), -1 si elle est
   * blanche. Avec un toggle, celle de la première ligne vue qui a la même clé de comparaison.
   */
  readonly indents: Int16Array;
}

export interface DiffSide extends PreparedText {
  /** 1 pour une ligne supprimée (côté base) ou ajoutée (côté Après), 0 pour une ligne inchangée. */
  readonly changed: Uint8Array;
}

/** Au-delà, l'indentation ne départage plus rien. */
const MAX_INDENT = 200;

/**
 * La table des clés de ligne d'une chaîne : chaque clé distincte y reçoit un identifiant, de 0 à
 * `size - 1`, le même dans tous les textes préparés par la table. Chaque état de la chaîne n'est
 * ainsi préparé qu'une fois, et ses identifiants servent aux deux diffs où il entre.
 */
export class KeyTable {
  readonly #ids = new Map<string, number>();
  readonly #indents: number[] = [];
  readonly #options: ComparisonOptions;
  /**
   * Avec un toggle actif, l'identifiant de chaque clé de ligne déjà vue : sa clé de comparaison n'est
   * calculée qu'une fois pour toute la chaîne.
   */
  readonly #compared: Map<string, number> | null;

  /** La table d'une chaîne, dont les lignes se comparent selon les toggles `options`. */
  constructor(options: ComparisonOptions = NO_OPTIONS) {
    this.#options = options;
    this.#compared = changesKeys(options) ? new Map() : null;
  }

  /** Le nombre de clés distinctes vues jusqu'ici. */
  get size(): number {
    return this.#indents.length;
  }

  prepare(lines: readonly string[]): PreparedText {
    const ids = new Int32Array(lines.length);
    for (let index = 0; index < lines.length; index++) ids[index] = this.#idOfLine(lineKey(lines[index]!));
    return { ids, indents: this.indentsOf(ids) };
  }

  /** L'identifiant de la clé de comparaison d'une ligne dont la clé est `key`. */
  #idOfLine(key: string): number {
    const compared = this.#compared;
    if (!compared) return this.idOf(key);
    let id = compared.get(key);
    if (id === undefined) {
      id = this.#intern(comparisonKey(key, this.#options), key);
      compared.set(key, id);
    }
    return id;
  }

  /** Les indentations des lignes dont les clés ont ces identifiants. */
  indentsOf(ids: Int32Array): Int16Array {
    const indents = new Int16Array(ids.length);
    for (let index = 0; index < ids.length; index++) indents[index] = this.#indents[ids[index]!]!;
    return indents;
  }

  /** L'identifiant de la clé blanche (ligne vide, ou blanche dans les colonnes 7 à 72), -1 si aucune ligne ne l'a. */
  get blankId(): number {
    return this.#ids.get('') ?? -1;
  }

  idOf(key: string): number {
    return this.#intern(key, key);
  }

  /**
   * L'identifiant de la clé de comparaison `compared`, celle d'une ligne de clé `key`. Une clé de
   * comparaison nouvelle prend l'indentation de cette ligne : comme dans git diff -w, l'indentation qui
   * départage les placements d'une différence reste celle des lignes, même quand les espaces sont ignorés.
   */
  #intern(compared: string, key: string): number {
    let id = this.#ids.get(compared);
    if (id === undefined) {
      id = this.#indents.length;
      this.#ids.set(compared, id);
      this.#indents.push(indentOf(key));
    }
    return id;
  }
}

/** Un côté de diff neuf, sans aucune ligne marquée. */
export function sideOf(text: PreparedText): DiffSide {
  return { ids: text.ids, indents: text.indents, changed: new Uint8Array(text.ids.length) };
}

/** Prépare les deux côtés d'un diff : les clés égales reçoivent le même identifiant, de 0 à `idCount - 1`. */
export function prepareSides(
  baseLines: readonly string[],
  afterLines: readonly string[],
): { base: DiffSide; after: DiffSide; idCount: number } {
  const table = new KeyTable();
  const base = sideOf(table.prepare(baseLines));
  const after = sideOf(table.prepare(afterLines));
  return { base, after, idCount: table.size };
}

function indentOf(key: string): number {
  let indent = 0;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    if (c === 0x20) indent += 1;
    else if (c === 0x09) indent += 8 - (indent % 8);
    else if (c !== 0x0b && c !== 0x0c && c !== 0x0d) return indent;
    if (indent >= MAX_INDENT) return MAX_INDENT;
  }
  return -1;
}
