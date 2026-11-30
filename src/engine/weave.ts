// L'attribution des lignes le long de la chaîne (ADR-0003), à la manière d'un *weave* : SCCS
// (« interleaved deltas », Rochkind 1975), le weave de Bazaar et le linelog de Mercurial.
//
// Le weave garde toutes les lignes qui ont existé dans un des états de la chaîne, mortes comprises,
// dans un seul ordre. On le nourrit transition par transition, du diff de chaque état vers le suivant
// (Avant 1 → Après 1 → Avant 2 → … → Après n) :
// - une ligne supprimée par la transition reçoit son tueur : la transition, et la différence où elle meurt ;
// - une ligne ajoutée naît avec pour origine la transition. Elle s'insère juste avant la ligne vivante
//   suivante, donc après les lignes mortes qui la précèdent, comme dans linelog (`editChunk` insère
//   avant la ligne a1). Pour une modification, la ligne vivante suivante est la première ligne
//   remplacée, encore vivante au moment de l'insertion : une ligne qu'un tiers ajoute juste au-dessus
//   d'une ligne que le Work Item a modifiée reste ainsi au-dessus de la ligne d'origine, dans la base,
//   et la modification du Work Item reste d'un seul tenant dans le diff net. Bazaar, lui, insère
//   après les lignes remplacées.
// Les lignes vivantes du weave, dans l'ordre, sont toujours exactement l'état courant.
//
// Code déplacé par un tiers : une ligne qu'un même écart tiers supprime puis réinsère à l'identique,
// et qui n'apparaît qu'une fois dans la source avant comme après l'écart, garde son origine. La
// ligne réinsérée est une nouvelle ligne du weave, qui continue l'ancienne (`movedFrom`).
//
// Les transitions sont numérotées à partir de 1 : la transition impaire 2k - 1 est le change set k
// du Work Item (Avant k → Après k), la transition paire 2k est l'écart tiers k (Après k → Avant k + 1).
// L'origine 0 désigne Avant 1.
//
// Le weave ne sert qu'à reconstituer la base et à repérer les chevauchements : il n'est pas affiché.
// Pour les chevauchements, chaque ligne garde aussi la différence où elle est née et celle où elle est
// morte : une différence du diff d'une transition regroupe des lignes supprimées et ajoutées, et dit donc
// quelle ligne en a remplacé quelle autre.

import type { KeyTable } from './diff-side';
import type { LineChanges } from './line-diff';

/** L'origine des lignes d'Avant 1. */
export const BEFORE_1 = 0;

/** Le tueur d'une ligne encore vivante. */
export const ALIVE = 0;

/** Vrai pour une transition du Work Item (un change set), faux pour un écart tiers ou pour Avant 1. */
export function isWorkItem(transition: number): boolean {
  return transition % 2 === 1;
}

/** Le numéro, à partir de 1, du change set d'une transition du Work Item. */
export function changeSetOf(transition: number): number {
  return (transition + 1) / 2;
}

/** Ce qu'un écart tiers a fait des lignes du Work Item qu'il a déplacées. */
export interface MovedWorkItemLines {
  /** Les lignes du Work Item que l'écart tiers supprime et dont il réinsère une ligne identique, blanches exceptées. */
  readonly moved: number;
  /** Celles qui gardent leur origine, parce qu'elles n'apparaissent qu'une fois dans la source. */
  readonly reattributed: number;
}

/** Une colonne d'entiers qui s'allonge : un attribut de chaque ligne du weave. */
class Column {
  data = new Int32Array(1024);
  length = 0;

  push(value: number): void {
    if (this.length === this.data.length) {
      const grown = new Int32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.data[this.length++] = value;
  }
}

export class Weave {
  /** L'identifiant de la clé de chaque ligne du weave. */
  readonly #key = new Column();
  /** La transition qui a ajouté la ligne, BEFORE_1 pour une ligne d'Avant 1. */
  readonly #origin = new Column();
  /** La transition qui a supprimé la ligne, ALIVE si elle est vivante. */
  readonly #killer = new Column();
  /** La différence où la ligne est née, -1 pour une ligne d'Avant 1. */
  readonly #bornIn = new Column();
  /** La différence où la ligne est morte, -1 si elle est vivante. */
  readonly #killedIn = new Column();
  /**
   * 1 pour une ligne tierce écrite sur du code du Work Item : née d'une différence d'écart tiers
   * qui supprime au moins une ligne du Work Item.
   */
  readonly #overWorkItem = new Column();
  /** La ligne que celle-ci continue, quand un tiers l'a déplacée sans la changer, -1 sinon. */
  readonly #movedFrom = new Column();
  /** Le texte de la ligne, tel que collé, dans le dernier état où on l'a suivie. */
  readonly #raw: string[] = [];
  /** Pour chaque différence, la première des lignes qu'elle ajoute (consécutives dans le weave) et leur nombre. */
  readonly #differenceBornStart = new Column();
  readonly #differenceBornCount = new Column();
  #differenceCount = 0;

  /** Les lignes du weave, dans son ordre. */
  #order: Int32Array;
  /** Les lignes vivantes, dans l'ordre : la ligne d'indice i est la ligne i de l'état courant. */
  #alive: Int32Array;
  /** Les identifiants des clés des lignes de l'état courant. */
  #aliveIds: Int32Array;
  /** Pour chaque ligne du weave, la différence qui insère ses lignes juste avant elle, -1 sinon. */
  #anchorOf = new Int32Array(0);

  /** Le weave d'Avant 1 : ses lignes, toutes d'origine Avant 1. */
  constructor(ids: Int32Array, lines: readonly string[]) {
    this.#order = new Int32Array(ids.length);
    for (let j = 0; j < ids.length; j++) this.#order[j] = this.#addLine(ids[j]!, BEFORE_1, -1, 0, -1, lines[j]!);
    this.#alive = this.#order.slice();
    this.#aliveIds = ids;
  }

  get lineCount(): number {
    return this.#key.length;
  }

  /** Les lignes du weave, dans son ordre. */
  get order(): Int32Array {
    return this.#order;
  }

  /** Les lignes vivantes de l'état courant, dans l'ordre. */
  get alive(): Int32Array {
    return this.#alive;
  }

  keyOf(line: number): number {
    return this.#key.data[line]!;
  }

  originOf(line: number): number {
    return this.#origin.data[line]!;
  }

  killerOf(line: number): number {
    return this.#killer.data[line]!;
  }

  bornInOf(line: number): number {
    return this.#bornIn.data[line]!;
  }

  killedInOf(line: number): number {
    return this.#killedIn.data[line]!;
  }

  isOverWorkItem(line: number): boolean {
    return this.#overWorkItem.data[line] === 1;
  }

  movedFromOf(line: number): number {
    return this.#movedFrom.data[line]!;
  }

  rawOf(line: number): string {
    return this.#raw[line]!;
  }

  /** Les lignes ajoutées par la différence `difference` : de `start` à `end` (exclue), dans la numérotation des lignes du weave. */
  bornInDifference(difference: number): { readonly start: number; readonly end: number } {
    const start = this.#differenceBornStart.data[difference]!;
    return { start, end: start + this.#differenceBornCount.data[difference]! };
  }

  /**
   * Fait passer le weave de l'état courant à l'état suivant, par la transition `transition`.
   * `changes` est le diff de l'état courant vers l'état suivant, dont les clés viennent de `keys`.
   * Avec `followRaw` à faux, le texte des lignes qui survivent reste celui de l'état courant.
   * Renvoie, pour un écart tiers, ce qu'il a fait des lignes du Work Item qu'il a déplacées.
   */
  apply(
    transition: number,
    changes: LineChanges,
    next: { readonly ids: Int32Array; readonly lines: readonly string[] },
    keys: KeyTable,
    followRaw: boolean,
  ): MovedWorkItemLines {
    const { removed, added } = changes;
    const current = this.#alive;
    const alive = new Int32Array(added.length);
    const gap = !isWorkItem(transition);
    const moves = gap ? findMoves(current, this.#aliveIds, next.ids, changes, keys.size) : NO_MOVES;
    const movedWorkItem = gap ? this.#movedWorkItem(next.ids, changes, moves, keys) : NOTHING_MOVED;
    // Les insertions, par triplets : la ligne avant laquelle insérer (la première ligne de la
    // différence dans l'état courant, -1 en fin de weave), la première ligne insérée et leur nombre.
    // Les lignes insérées par une différence sont consécutives.
    const insertions: number[] = [];

    let i = 0;
    let j = 0;
    while (i < removed.length || j < added.length) {
      if (i < removed.length && j < added.length && !removed[i] && !added[j]) {
        const line = current[i]!;
        alive[j] = line;
        if (followRaw) this.#raw[line] = next.lines[j]!;
        i++;
        j++;
        continue;
      }
      const difference = this.#differenceCount++;
      const a1 = i;
      let overWorkItem = 0;
      for (; i < removed.length && removed[i]; i++) {
        const line = current[i]!;
        this.#killer.data[line] = transition;
        this.#killedIn.data[line] = difference;
        if (gap && isWorkItem(this.originOf(line)) && !moves.movedAway[i]) overWorkItem = 1;
      }
      const first = this.#key.length;
      for (; j < added.length && added[j]; j++) {
        const from = gap ? moves.from[j]! : -1;
        alive[j] =
          from === -1
            ? this.#addLine(next.ids[j]!, transition, difference, overWorkItem, -1, next.lines[j]!)
            : this.#addLine(next.ids[j]!, this.originOf(from), difference, this.#overWorkItem.data[from]!, from, next.lines[j]!);
      }
      const count = this.#key.length - first;
      this.#differenceBornStart.push(first);
      this.#differenceBornCount.push(count);
      if (count > 0) insertions.push(a1 < current.length ? current[a1]! : -1, first, count);
    }

    if (insertions.length > 0) this.#insert(insertions);
    this.#alive = alive;
    this.#aliveIds = next.ids;
    return movedWorkItem;
  }

  #addLine(key: number, origin: number, bornIn: number, overWorkItem: number, movedFrom: number, raw: string): number {
    const line = this.#key.length;
    this.#key.push(key);
    this.#origin.push(origin);
    this.#killer.push(ALIVE);
    this.#bornIn.push(bornIn);
    this.#killedIn.push(-1);
    this.#overWorkItem.push(overWorkItem);
    this.#movedFrom.push(movedFrom);
    this.#raw.push(raw);
    return line;
  }

  /**
   * Les lignes du Work Item que l'écart tiers supprime et dont il réinsère une ligne identique : toutes
   * déclenchent l'alerte, seules celles qui n'apparaissent qu'une fois dans la source sont réattribuées.
   * Les lignes blanches ne comptent pas : en réinsérer une ailleurs ne déplace rien.
   */
  #movedWorkItem(nextIds: Int32Array, { removed, added }: LineChanges, moves: Moves, keys: KeyTable): MovedWorkItemLines {
    const reinserted = new Uint8Array(keys.size);
    for (let j = 0; j < added.length; j++) if (added[j]) reinserted[nextIds[j]!] = 1;
    const blankId = keys.blankId;
    let moved = 0;
    let reattributed = 0;
    for (let i = 0; i < removed.length; i++) {
      if (!removed[i] || !isWorkItem(this.originOf(this.#alive[i]!))) continue;
      const id = this.#aliveIds[i]!;
      if (id === blankId || !reinserted[id]) continue;
      moved++;
      if (moves.movedAway[i]) reattributed++;
    }
    return { moved, reattributed };
  }

  /** Insère les lignes nouvelles dans l'ordre du weave, chaque groupe juste avant sa ligne d'ancrage. */
  #insert(insertions: readonly number[]): void {
    if (this.#anchorOf.length < this.#key.length) {
      this.#anchorOf = new Int32Array(Math.max(this.#key.length, 2 * this.#anchorOf.length)).fill(-1);
    }
    const anchorOf = this.#anchorOf;
    let inserted = 0;
    let atEnd = -1;
    for (let k = 0; k < insertions.length; k += 3) {
      inserted += insertions[k + 2]!;
      if (insertions[k] === -1) atEnd = k;
      else anchorOf[insertions[k]!] = k;
    }

    const order = this.#order;
    const grown = new Int32Array(order.length + inserted);
    let n = 0;
    const emit = (k: number) => {
      const first = insertions[k + 1]!;
      const end = first + insertions[k + 2]!;
      for (let line = first; line < end; line++) grown[n++] = line;
    };
    for (let p = 0; p < order.length; p++) {
      const line = order[p]!;
      const k = anchorOf[line]!;
      if (k !== -1) {
        emit(k);
        anchorOf[line] = -1;
      }
      grown[n++] = line;
    }
    if (atEnd !== -1) emit(atEnd);
    this.#order = grown;
  }
}

const NOTHING_MOVED: MovedWorkItemLines = { moved: 0, reattributed: 0 };

interface Moves {
  /** Pour chaque ligne de l'état suivant, la ligne du weave qu'elle continue, -1 sinon. */
  readonly from: Int32Array;
  /** Pour chaque ligne de l'état courant, 1 si une ligne de l'état suivant la continue. */
  readonly movedAway: Uint8Array;
}

const NO_MOVES: Moves = { from: new Int32Array(0), movedAway: new Uint8Array(0) };

/**
 * Les lignes supprimées puis réinsérées à l'identique par une même transition, quand chacune
 * n'apparaît qu'une fois dans l'état courant et une fois dans l'état suivant.
 */
function findMoves(
  current: Int32Array,
  currentIds: Int32Array,
  nextIds: Int32Array,
  { removed, added }: LineChanges,
  idCount: number,
): Moves {
  const from = new Int32Array(added.length).fill(-1);
  const movedAway = new Uint8Array(removed.length);
  if (!removed.includes(1) || !added.includes(1)) return { from, movedAway };
  const currentCount = new Int32Array(idCount);
  const currentPosition = new Int32Array(idCount);
  const nextCount = new Int32Array(idCount);
  for (let i = 0; i < currentIds.length; i++) {
    currentCount[currentIds[i]!]!++;
    currentPosition[currentIds[i]!] = i;
  }
  for (let j = 0; j < nextIds.length; j++) nextCount[nextIds[j]!]!++;
  for (let j = 0; j < added.length; j++) {
    if (!added[j]) continue;
    const id = nextIds[j]!;
    if (nextCount[id] !== 1 || currentCount[id] !== 1) continue;
    const i = currentPosition[id]!;
    if (!removed[i]) continue;
    from[j] = current[i]!;
    movedAway[i] = 1;
  }
  return { from, movedAway };
}
