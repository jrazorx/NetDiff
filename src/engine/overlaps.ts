// Les chevauchements (ADR-0003) : les endroits où le Work Item et un écart tiers ont touché les mêmes
// lignes. Le weave dit, pour chaque ligne, qui l'a apportée et quelle modification l'a supprimée ; on
// en tire, transition par transition, les modifications qui touchent les lignes de l'autre :
// - un écart tiers qui supprime des lignes du Work Item : il les modifie (cas i) s'il écrit d'autres
//   lignes à leur place, il les supprime (cas ii) sinon ;
// - un change set qui supprime des lignes apportées par un tiers : il les modifie ou les supprime (cas iii).
// Une ligne du Work Item qu'un tiers déplace sans la changer, et qui garde son origine, ne compte pas.
//
// Chaque modification est ensuite posée sur le diff net affiché, à l'endroit de ses lignes : les lignes
// tierces qu'un tiers a écrites sur du code du Work Item (cas i), les lignes tierces que le Work Item a
// touchées (cas iii). Une ligne absente du diff net (une ligne du Work Item supprimée par un tiers, une
// ligne tierce écartée de la base par R10) est représentée par les lignes qui l'ont remplacée, de proche
// en proche, et à défaut par un bandeau à sa place dans le weave. Les modifications posées au même
// endroit forment un seul chevauchement.

import type { Difference, LineRange, Overlap, OverlapEvent, OverlapEventKind, OverlapNature, OverlapPlace } from './index';
import type { LineChanges } from './line-diff';
import { ALIVE, BEFORE_1, changeSetOf, isWorkItem, type Weave } from './weave';

/** Une modification qui fait chevauchement, en lignes du weave. */
interface RecordedEvent {
  readonly kind: OverlapEventKind;
  readonly transition: number;
  readonly lines: readonly number[];
  readonly replacement: readonly number[];
  /** Les lignes du weave sur lesquelles la poser. */
  readonly anchors: readonly number[];
  /** Le Work Item remet une ligne tierce dans l'état où elle était avant que le tiers ne la modifie. */
  readonly overwrite?: boolean;
  /** Une autre lecture des modifications, aussi plausible, changerait ce chevauchement. */
  readonly ambiguous?: boolean;
}

export class OverlapDetector {
  readonly #weave: Weave;
  readonly #events: RecordedEvent[] = [];
  /** Les lignes supprimées par le dernier écart tiers relevé, par clé : leurs places dans l'Avant suivant. */
  #gapDeletions: { readonly transition: number; readonly slots: Map<number, number[]> } | null = null;
  /** Pour chaque modification d'un écart tiers qui remplace des lignes, les clés des lignes remplacées. */
  readonly #replacedKeys = new Map<number, Int32Array>();

  constructor(weave: Weave) {
    this.#weave = weave;
  }

  /**
   * Relève les chevauchements d'une transition, juste après que le weave l'a appliquée : `before` et
   * `after` sont les lignes du weave de l'état courant et de l'état suivant, `changes` leur diff.
   */
  observe(transition: number, before: Int32Array, { removed, added }: LineChanges, after: Int32Array): void {
    const weave = this.#weave;
    const gap = !isWorkItem(transition);
    // Les lignes du Work Item qu'un tiers déplace sans les changer : elles continuent dans l'état suivant.
    const movedAway = new Set<number>();
    if (gap) {
      for (let j = 0; j < added.length; j++) {
        if (added[j] && weave.movedFromOf(after[j]!) !== -1) movedAway.add(weave.movedFromOf(after[j]!));
      }
    }
    const isOthers = (line: number) =>
      gap ? isWorkItem(weave.originOf(line)) && !movedAway.has(line) : isThirdParty(weave.originOf(line));
    const deletions = this.#gapDeletions?.transition === transition - 1 ? this.#gapDeletions.slots : null;
    if (gap) this.#gapDeletions = { transition, slots: new Map() };

    const hunks = hunksOf(removed, added);
    const alternatives = new Alternatives(weave, before, after, hunks, isOthers);
    hunks.forEach(({ start, end, at, until }, index) => {
      const killed = before.subarray(start, end);
      const touched = Array.from(killed).filter(isOthers);
      const replacement = Array.from(after.subarray(at, until)).filter((line) => weave.movedFromOf(line) === -1);
      if (gap && replacement.length === 0) this.#recordDeletions(killed, movedAway, at);
      if (gap && replacement.length > 0 && killed.length > 0) {
        this.#replacedKeys.set(
          weave.bornInOf(replacement[0]!),
          killed.map((line) => weave.keyOf(line)),
        );
      }
      if (deletions && replacement.length > 0) this.#recordReintroductions(transition, replacement, deletions, start, end);
      if (touched.length === 0) return;
      const modification = replacement.length > 0;
      const kind: OverlapEventKind = gap
        ? modification
          ? 'third-party-modification'
          : 'third-party-deletion'
        : modification
          ? 'work-item-modification'
          : 'work-item-deletion';
      // Un tiers qui réécrit du code du Work Item : ses lignes, en contexte. Sinon, les lignes touchées.
      const anchors = gap && modification ? replacement : touched;
      const overwrite = !gap && modification && this.#restores(touched, replacement);
      // Ambigu si une autre lecture, pour chacune des lignes touchées, ferait disparaître le chevauchement.
      const ambiguous = touched.every((line) => alternatives.mayKeep(index, line));
      this.#events.push({ kind, transition, lines: touched, replacement, anchors, overwrite, ambiguous });
    });
    // Les lignes de l'autre qu'une autre lecture aussi plausible supprimerait : un chevauchement possible.
    for (const line of alternatives.mayKill()) {
      const kind = gap ? 'third-party-deletion' : 'work-item-deletion';
      this.#events.push({ kind, transition, lines: [line], replacement: [], anchors: [line], ambiguous: true });
    }
  }

  /** Vrai si le Work Item écrit, à la place de lignes tierces, une des lignes que ces lignes tierces avaient remplacées. */
  #restores(touched: readonly number[], replacement: readonly number[]): boolean {
    const weave = this.#weave;
    return touched.some((line) => {
      const replaced = this.#replacedKeys.get(weave.bornInOf(line));
      return replaced !== undefined && replacement.some((written) => replaced.includes(weave.keyOf(written)));
    });
  }

  /**
   * Les lignes qu'un écart tiers supprime sans rien écrire à leur place, avec leur place dans l'état
   * suivant (l'Avant du change set qui suit) : le Work Item pourrait les y réintroduire.
   */
  #recordDeletions(killed: Int32Array, movedAway: ReadonlySet<number>, at: number): void {
    const slots = this.#gapDeletions!.slots;
    for (const line of killed) {
      if (movedAway.has(line)) continue;
      const key = this.#weave.keyOf(line);
      const known = slots.get(key);
      if (known) known.push(at);
      else slots.set(key, [at]);
    }
  }

  /**
   * Les lignes que le change set ajoute (dans une modification qui va des lignes `start` à `end` de son
   * Avant) et que l'écart tiers précédent venait de supprimer au même endroit.
   */
  #recordReintroductions(
    transition: number,
    replacement: readonly number[],
    deletions: ReadonlyMap<number, readonly number[]>,
    start: number,
    end: number,
  ): void {
    const lines = replacement.filter((line) => deletions.get(this.#weave.keyOf(line))?.some((at) => at >= start && at <= end));
    if (lines.length > 0) this.#events.push({ kind: 'reintroduction', transition, lines, replacement: [], anchors: lines });
  }

  /**
   * Les chevauchements, posés sur le diff net affiché : `base` donne les lignes du weave de la base
   * reconstituée, dans l'ordre, et `differences` le diff de la base vers l'Après (les lignes vivantes du weave).
   */
  overlaps(base: Int32Array, differences: readonly Difference[]): Overlap[] {
    const places = new Places(this.#weave, base, differences);
    const placed = this.#events.flatMap((event) => {
      // Une réintroduction que le Work Item a lui-même retirée ensuite n'a pas laissé de trace.
      if (event.kind !== 'reintroduction') return [{ event, place: places.of(event) }];
      const lines = event.lines.filter((line) => this.#weave.killerOf(line) === ALIVE);
      if (lines.length === 0) return [];
      const kept = { ...event, lines, anchors: lines };
      return [{ event: kept, place: places.of(kept) }];
    });
    const orders = new Map(placed.map((entry) => [entry, places.order(entry.place)]));
    placed.sort((a, b) => compareOrders(orders.get(a)!, orders.get(b)!));

    const overlaps: { place: OverlapPlace; events: RecordedEvent[] }[] = [];
    for (const { event, place } of placed) {
      const last = overlaps.at(-1);
      const merged = last && mergedPlace(last.place, place);
      if (merged) {
        last.place = merged;
        last.events.push(event);
      } else {
        overlaps.push({ place, events: [event] });
      }
    }
    return overlaps.map(({ place, events }) => {
      const published = events.sort((a, b) => a.transition - b.transition).map((event) => this.#published(event));
      // Les lignes d'un bandeau : celles que ses modifications touchent, chacune une fois.
      const touched = [...new Set(events.flatMap((event) => event.lines))];
      return {
        nature: strongest(published.map((event) => event.nature)),
        place: place.kind === 'banner' ? { ...place, lines: touched.map((line) => this.#weave.rawOf(line)) } : place,
        difference: places.differenceOf(place),
        events: published,
      };
    });
  }

  #published(event: RecordedEvent): OverlapEvent {
    const raw = (lines: readonly number[]) => lines.map((line) => this.#weave.rawOf(line));
    const changeSet = isWorkItem(event.transition) ? changeSetOf(event.transition) : event.transition / 2;
    const nature: OverlapNature = event.ambiguous
      ? 'ambiguous'
      : event.overwrite
        ? 'probable-overwrite'
        : event.kind === 'reintroduction'
          ? 'reintroduction'
          : 'other';
    return { kind: event.kind, nature, changeSet, lines: raw(event.lines), replacement: raw(event.replacement) };
  }
}

/** Une modification d'un diff : les lignes `start` à `end` de l'état courant, remplacées par les lignes `at` à `until` de l'état suivant. */
interface Hunk {
  readonly start: number;
  readonly end: number;
  readonly at: number;
  readonly until: number;
}

/** Les modifications d'un diff, dans l'ordre, comme les découpe le weave : deux modifications sont séparées par au moins une ligne inchangée. */
function hunksOf(removed: Uint8Array, added: Uint8Array): Hunk[] {
  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < removed.length || j < added.length) {
    if (i < removed.length && j < added.length && !removed[i] && !added[j]) {
      i++;
      j++;
      continue;
    }
    const start = i;
    const at = j;
    while (i < removed.length && removed[i]) i++;
    while (j < added.length && added[j]) j++;
    hunks.push({ start, end: i, at, until: j });
  }
  return hunks;
}

/**
 * Les autres lectures d'un diff, aussi plausibles que la sienne, quand des lignes identiques se côtoient
 * (`END-IF`, `.`, `PERFORM 9000-ERREUR`). Pour une ligne supprimée par une modification :
 * - glissement : une ligne inchangée identique borde la modification ; le diff pouvait supprimer
 *   celle-ci et garder l'autre (le *slider* de git) ;
 * - ligne identique ajoutée dans la même modification : le diff pouvait la garder ;
 * - ligne identique ajoutée dans une modification voisine, de l'autre côté d'une seule ligne inchangée :
 *   le diff pouvait garder la ligne supprimée et supprimer, puis rajouter, la ligne inchangée. Les deux
 *   lectures coûtent autant (une ligne supprimée, une ligne ajoutée).
 * Seules comptent celles qui changent le statut de chevauchement d'une modification : toutes les lignes
 * de l'autre qu'elle supprime pourraient être gardées, ou, si elle n'en supprime aucune, une ligne de
 * l'autre pourrait l'être à la place d'une des siennes.
 */
class Alternatives {
  readonly #weave: Weave;
  readonly #before: Int32Array;
  readonly #after: Int32Array;
  readonly #hunks: readonly Hunk[];
  readonly #isOthers: (line: number) => boolean;
  readonly #mayKill = new Set<number>();

  constructor(weave: Weave, before: Int32Array, after: Int32Array, hunks: readonly Hunk[], isOthers: (line: number) => boolean) {
    this.#weave = weave;
    this.#before = before;
    this.#after = after;
    this.#hunks = hunks;
    this.#isOthers = isOthers;
    for (let index = 0; index < hunks.length; index++) this.#scan(index);
  }

  /** Vrai si une autre lecture garderait la ligne `line`, que la modification `index` supprime, sans rien supprimer à l'autre. */
  mayKeep(index: number, line: number): boolean {
    const key = this.#weave.keyOf(line);
    if (this.#bornIn(index, key)) return true;
    const previous = this.#previous(index);
    if (previous !== -1 && !this.#isOthers(previous) && this.#mayKillPrevious(index, key)) return true;
    const next = this.#next(index);
    return next !== -1 && !this.#isOthers(next) && this.#mayKillNext(index, key);
  }

  /** Les lignes de l'autre que le diff garde, mais qu'une autre lecture supprimerait à la place d'une ligne qui n'est pas à lui. */
  mayKill(): ReadonlySet<number> {
    return this.#mayKill;
  }

  /** Une modification qui ne touche rien de l'autre : une autre lecture supprimerait-elle, à la place, une ligne de l'autre qui la borde ? */
  #scan(index: number): void {
    const previous = this.#previous(index);
    const next = this.#next(index);
    const othersPrevious = previous !== -1 && this.#isOthers(previous);
    const othersNext = next !== -1 && this.#isOthers(next);
    if (!othersPrevious && !othersNext) return;
    const { start, end } = this.#hunks[index]!;
    for (let i = start; i < end; i++) if (this.#isOthers(this.#before[i]!)) return;
    for (let i = start; i < end; i++) {
      const key = this.#weave.keyOf(this.#before[i]!);
      if (othersPrevious && this.#mayKillPrevious(index, key)) this.#mayKill.add(previous);
      if (othersNext && this.#mayKillNext(index, key)) this.#mayKill.add(next);
    }
  }

  /** La ligne inchangée juste avant la modification, -1 en tête. */
  #previous(index: number): number {
    const { start } = this.#hunks[index]!;
    return start > 0 ? this.#before[start - 1]! : -1;
  }

  /** La ligne inchangée juste après la modification, -1 en fin. */
  #next(index: number): number {
    const { end } = this.#hunks[index]!;
    return end < this.#before.length ? this.#before[end]! : -1;
  }

  /**
   * Vrai si une autre lecture garderait une ligne de clé `key` que la modification supprime, et
   * supprimerait la ligne inchangée qui la précède : par glissement, ou parce qu'une ligne identique est
   * ajoutée par la modification précédente, de l'autre côté de cette seule ligne inchangée.
   */
  #mayKillPrevious(index: number, key: number): boolean {
    if (this.#weave.keyOf(this.#previous(index)) === key) return true;
    return index > 0 && this.#hunks[index - 1]!.end + 1 === this.#hunks[index]!.start && this.#bornIn(index - 1, key);
  }

  /** Comme `#mayKillPrevious`, avec la ligne inchangée qui suit la modification, et la modification suivante. */
  #mayKillNext(index: number, key: number): boolean {
    if (this.#weave.keyOf(this.#next(index)) === key) return true;
    const hunks = this.#hunks;
    return index + 1 < hunks.length && hunks[index]!.end + 1 === hunks[index + 1]!.start && this.#bornIn(index + 1, key);
  }

  /** Vrai si la modification `index` ajoute une ligne de clé `key`. */
  #bornIn(index: number, key: number): boolean {
    const { at, until } = this.#hunks[index]!;
    for (let j = at; j < until; j++) if (this.#weave.keyOf(this.#after[j]!) === key) return true;
    return false;
  }
}

function isThirdParty(origin: number): boolean {
  return origin !== BEFORE_1 && !isWorkItem(origin);
}

const STRENGTH: readonly OverlapNature[] = ['other', 'reintroduction', 'probable-overwrite', 'ambiguous'];

function strongest(natures: readonly OverlapNature[]): OverlapNature {
  return natures.reduce((a, b) => (STRENGTH.indexOf(b) > STRENGTH.indexOf(a) ? b : a), 'other');
}

/** Deux places qui se recouvrent (mêmes lignes d'un même côté, ou même bandeau) n'en font qu'une. */
function mergedPlace(a: OverlapPlace, b: OverlapPlace): OverlapPlace | null {
  if (a.kind === 'banner' || b.kind === 'banner') {
    return a.kind === 'banner' && b.kind === 'banner' && a.base === b.base && a.after === b.after ? a : null;
  }
  if (a.side !== b.side || b.lines.start >= a.lines.end || a.lines.start >= b.lines.end) return null;
  return { ...a, lines: { start: Math.min(a.lines.start, b.lines.start), end: Math.max(a.lines.end, b.lines.end) } };
}

/** Un rang dans l'ordre du document, comparé terme à terme. */
type Order = readonly [number, number, number];

function compareOrders(a: Order, b: Order): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Où une ligne du weave se trouve dans le diff net : une ligne de la base, une ligne de l'Après, ou entre deux rangées. */
type Location =
  | { readonly kind: 'base'; readonly line: number }
  | { readonly kind: 'after'; readonly line: number }
  | { readonly kind: 'between'; readonly base: number; readonly after: number };

/** Les places des modifications sur le diff net affiché. */
class Places {
  readonly #weave: Weave;
  readonly #differences: readonly Difference[];
  readonly #baseIndex: Int32Array;
  readonly #afterIndex: Int32Array;
  /** Pour chaque ligne de l'Après, la ligne de la base qui lui correspond, -1 si elle est dans une différence. */
  readonly #afterToBase: Int32Array;
  readonly #baseLength: number;
  readonly #afterLength: number;
  readonly #located = new Map<number, Location>();
  /** Pour chaque ligne du weave, le nombre de lignes de la base et de l'Après qui la précèdent dans le weave. */
  #basesBefore: Int32Array | null = null;
  #aftersBefore: Int32Array | null = null;

  constructor(weave: Weave, base: Int32Array, differences: readonly Difference[]) {
    this.#weave = weave;
    this.#differences = differences;
    this.#baseIndex = new Int32Array(weave.lineCount).fill(-1);
    base.forEach((line, index) => (this.#baseIndex[line] = index));
    this.#afterIndex = new Int32Array(weave.lineCount).fill(-1);
    weave.alive.forEach((line, index) => (this.#afterIndex[line] = index));
    this.#baseLength = base.length;
    this.#afterLength = weave.alive.length;
    this.#afterToBase = new Int32Array(this.#afterLength);
    let b = 0;
    let a = 0;
    for (const difference of [...differences, null]) {
      const end = difference ? difference.after.start : this.#afterLength;
      for (; a < end; a++, b++) this.#afterToBase[a] = b;
      if (!difference) break;
      for (; a < difference.after.end; a++) this.#afterToBase[a] = -1;
      b = difference.base.end;
    }
  }

  /** La place d'une modification : ses lignes affichées, de préférence côté base, ou à défaut un bandeau. */
  of(event: RecordedEvent): OverlapPlace {
    const locations = event.anchors.map((line) => this.#locate(line));
    for (const side of ['base', 'after'] as const) {
      let start = Infinity;
      let end = -Infinity;
      for (const location of locations) {
        if (location.kind !== side) continue;
        start = Math.min(start, location.line);
        end = Math.max(end, location.line + 1);
      }
      if (start < end) return { kind: 'lines', side, lines: { start, end } };
    }
    const between = locations[0] as Extract<Location, { kind: 'between' }>;
    return { kind: 'banner', ...this.#outsideDifferences(between.base, between.after), lines: [] };
  }

  /** Le rang d'une place dans l'ordre du document, comme dans la vue unifiée : dans une différence, ses lignes de la base, puis celles de l'Après. */
  order(place: OverlapPlace): Order {
    if (place.kind === 'banner') return [place.base, 0, place.after - 0.5];
    if (place.side === 'base') return [place.lines.start, 1, 0];
    return [this.#differences[this.#differenceOfAfter(place.lines.start)]!.base.end, 0, place.lines.start];
  }

  differenceOf(place: OverlapPlace): number | null {
    if (place.kind === 'banner') return null;
    if (place.side === 'after') return this.#differenceOfAfter(place.lines.start);
    const index = firstEndingAfter(this.#differences, place.lines.start, (d) => d.base);
    const difference = this.#differences[index];
    return difference && difference.base.start <= place.lines.start ? index : null;
  }

  #differenceOfAfter(line: number): number {
    return firstEndingAfter(this.#differences, line, (d) => d.after);
  }

  #locate(line: number): Location {
    let location = this.#located.get(line);
    if (!location) {
      location = this.#find(line);
      this.#located.set(line, location);
    }
    return location;
  }

  /**
   * Une ligne de la base ; une ligne de l'Après (une ligne de contexte se compte côté base) ; sinon, la
   * première place affichée des lignes qui l'ont remplacée, de proche en proche ; à défaut, sa place
   * dans le weave, entre deux rangées.
   */
  #find(line: number): Location {
    const weave = this.#weave;
    const base = this.#baseIndex[line]!;
    if (base !== -1) return { kind: 'base', line: base };
    const after = this.#afterIndex[line]!;
    if (after !== -1) {
      const counterpart = this.#afterToBase[after]!;
      return counterpart === -1 ? { kind: 'after', line: after } : { kind: 'base', line: counterpart };
    }
    const hunk = weave.killedInOf(line);
    if (hunk !== -1) {
      const { start, end } = weave.bornInHunk(hunk);
      for (let born = start; born < end; born++) {
        if (weave.movedFromOf(born) !== -1) continue;
        const location = this.#locate(born);
        if (location.kind !== 'between') return location;
      }
    }
    const [basesBefore, aftersBefore] = this.#countsBefore();
    return { kind: 'between', base: basesBefore[line]!, after: aftersBefore[line]! };
  }

  #countsBefore(): [Int32Array, Int32Array] {
    if (!this.#basesBefore || !this.#aftersBefore) {
      const count = this.#weave.lineCount;
      this.#basesBefore = new Int32Array(count);
      this.#aftersBefore = new Int32Array(count);
      let bases = 0;
      let afters = 0;
      for (const line of this.#weave.order) {
        this.#basesBefore[line] = bases;
        this.#aftersBefore[line] = afters;
        if (this.#baseIndex[line] !== -1) bases++;
        if (this.#afterIndex[line] !== -1) afters++;
      }
    }
    return [this.#basesBefore, this.#aftersBefore];
  }

  /**
   * La place entre deux rangées du diff net la plus proche de (`base`, `after`), hors des différences :
   * une différence n'est jamais coupée, une place qui y tombe passe juste après elle.
   */
  #outsideDifferences(base: number, after: number): { base: number; after: number } {
    const index = firstEndingAfter(this.#differences, base - 1, (d) => d.base);
    const difference = this.#differences[index];
    if (!difference) return { base, after: base - this.#baseLength + this.#afterLength };
    if (base < difference.base.start || (base === difference.base.start && after <= difference.after.start)) {
      return { base, after: base - difference.base.start + difference.after.start };
    }
    return { base: difference.base.end, after: difference.after.end };
  }
}

/**
 * Le rang de la première différence dont la plage (`range`) finit après la ligne `line`, c'est-à-dire
 * la contient ou la suit ; `differences.length` s'il n'y en a pas. Les plages se suivent dans l'ordre.
 */
function firstEndingAfter(differences: readonly Difference[], line: number, range: (difference: Difference) => LineRange): number {
  let low = 0;
  let high = differences.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (range(differences[middle]!).end > line) high = middle;
    else low = middle + 1;
  }
  return low;
}
