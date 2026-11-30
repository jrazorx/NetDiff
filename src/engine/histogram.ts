// Le diff histogram : une extension du diff patience de Bram Cohen, qui accepte aussi comme ancres
// des lignes peu fréquentes, et non seulement des lignes uniques.
//
// Écrit d'après la description de JGit (`HistogramDiff`, `HistogramDiffIndex`) et la sémantique de
// git (`xdiff/xhistogram.c`), tous deux sous Eclipse Distribution License 1.0 (BSD-3-Clause) :
//   Copyright (C) 2010, Google Inc. and others
// Le début et la fin communs des deux textes sont mis de côté avant histogram, comme le font JGit
// (`DiffAlgorithm.diff`) et imara-diff, et contrairement à git : histogram choisit d'abord la plus longue
// suite commune de lignes rares, et un début commun plus long (un paragraphe inchangé en tête de chaque
// texte) pourrait sinon lui faire choisir une autre ancre, et changer les différences du reste du texte.
//
// Pour une région de la base et une région de l'Après :
// - on compte les occurrences de chaque ligne dans la région de la base ;
// - on cherche la suite commune de lignes consécutives dont la ligne la moins fréquente l'est le
//   moins possible, et à fréquence égale la plus longue (à égalité, la première trouvée dans l'Après) ;
// - on découpe autour d'elle et on recommence de part et d'autre, avec une pile explicite : aucune
//   récursion, donc aucun débordement de pile, quelle que soit l'entrée ;
// - sans ligne commune, toute la région est remplacée ;
// - si toutes les lignes communes apparaissent plus de 64 fois, on passe la région à Myers.
//
// Garde-fou propre à NetDiff : histogram devient quadratique quand chaque ancre ne retire que
// quelques lignes de la région (git met près de 9 s sur 50 000 paires de lignes échangées). Sur de
// vraies sources, il fait de 6 à 26 opérations par ligne ; au-delà de WORK_PER_LINE, les régions qui
// restent passent à Myers, dont le coût est borné.

import type { DiffSide } from './diff-side';
import { myersDiff } from './myers';

/** Une ligne présente plus souvent que cela dans la région de la base ne sert jamais d'ancre. */
const MAX_CHAIN_LENGTH = 64;

/** Le travail permis à histogram, en opérations par ligne des deux textes. */
const WORK_PER_LINE = 50;

/**
 * Marque les lignes supprimées de `base` et ajoutées de `after`, hors de leur début et de leur fin
 * communs. Leurs `changed` doivent être à 0.
 */
export function histogramDiff(base: DiffSide, after: DiffSide, idCount: number): void {
  const a = base.ids;
  const b = after.ids;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let baseEnd = a.length;
  let afterEnd = b.length;
  while (baseEnd > start && afterEnd > start && a[baseEnd - 1] === b[afterEnd - 1]) {
    baseEnd--;
    afterEnd--;
  }
  if (start === baseEnd && start === afterEnd) return;

  const index = new OccurrenceIndex(a, idCount);
  const budget = WORK_PER_LINE * (a.length + b.length);
  // Les régions à traiter, par quadruplets (début et fin dans la base, début et fin dans l'Après).
  const stack: number[] = [start, baseEnd, start, afterEnd];

  while (stack.length > 0) {
    const afterEnd = stack.pop()!;
    const afterStart = stack.pop()!;
    const baseEnd = stack.pop()!;
    const baseStart = stack.pop()!;

    if (baseStart === baseEnd) {
      after.changed.fill(1, afterStart, afterEnd);
      continue;
    }
    if (afterStart === afterEnd) {
      base.changed.fill(1, baseStart, baseEnd);
      continue;
    }
    if (index.work > budget) {
      myersDiff(base, after, baseStart, baseEnd, afterStart, afterEnd);
      continue;
    }

    index.build(baseStart, baseEnd);
    const lcs = index.longestCommonSequence(after.ids, afterStart, afterEnd);
    index.clear(baseStart, baseEnd);

    if (lcs === TOO_FREQUENT) {
      myersDiff(base, after, baseStart, baseEnd, afterStart, afterEnd);
    } else if (lcs.length === 0) {
      base.changed.fill(1, baseStart, baseEnd);
      after.changed.fill(1, afterStart, afterEnd);
    } else {
      // La région d'après la suite commune, puis celle d'avant, traitée en premier.
      stack.push(lcs.baseStart + lcs.length, baseEnd, lcs.afterStart + lcs.length, afterEnd);
      stack.push(baseStart, lcs.baseStart, afterStart, lcs.afterStart);
    }
  }
}

interface CommonSequence {
  baseStart: number;
  afterStart: number;
  length: number;
}

/** Les lignes communes sont toutes trop fréquentes pour servir d'ancre. */
const TOO_FREQUENT = Symbol('trop fréquent');

/** Les occurrences de chaque ligne dans une région de la base, en tableaux typés réutilisés d'une région à l'autre. */
class OccurrenceIndex {
  readonly #base: Int32Array;
  /** Pour chaque identifiant de ligne : sa première position dans la région, ou -1. */
  readonly #first: Int32Array;
  /** Pour chaque identifiant de ligne : son nombre d'occurrences dans la région. */
  readonly #count: Int32Array;
  /** Pour chaque position de la base : la position suivante de la même ligne dans la région, ou -1. */
  readonly #next: Int32Array;
  #start = 0;
  #end = 0;
  /** Les opérations faites jusqu'ici : lignes indexées, lignes parcourues, lignes comparées en étendant une suite. */
  work = 0;

  constructor(base: Int32Array, idCount: number) {
    this.#base = base;
    this.#first = new Int32Array(idCount).fill(-1);
    this.#count = new Int32Array(idCount);
    this.#next = new Int32Array(base.length);
  }

  build(start: number, end: number): void {
    this.#start = start;
    this.#end = end;
    this.work += 2 * (end - start);
    const base = this.#base;
    // À rebours, pour que chaque chaîne d'occurrences soit dans l'ordre de la base.
    for (let i = end - 1; i >= start; i--) {
      const id = base[i];
      this.#next[i] = this.#first[id];
      this.#first[id] = i;
      this.#count[id]++;
    }
  }

  /** Remet à zéro ce que `build` a rempli, en ne parcourant que la région. */
  clear(start: number, end: number): void {
    const base = this.#base;
    for (let i = start; i < end; i++) {
      this.#first[base[i]] = -1;
      this.#count[base[i]] = 0;
    }
  }

  longestCommonSequence(after: Int32Array, afterStart: number, afterEnd: number): CommonSequence | typeof TOO_FREQUENT {
    const base = this.#base;
    const count = this.#count;
    const next = this.#next;
    const baseStart = this.#start;
    const baseEnd = this.#end;
    const best: CommonSequence = { baseStart: 0, afterStart: 0, length: 0 };
    // La fréquence de la meilleure suite trouvée : seules les lignes au plus aussi fréquentes sont essayées.
    let bestCount = MAX_CHAIN_LENGTH + 1;
    let hasCommon = false;
    this.work += afterEnd - afterStart;

    for (let j = afterStart; j < afterEnd; ) {
      let nextJ = j + 1;
      const id = after[j];
      const occurrences = count[id];
      if (occurrences > 0) hasCommon = true;
      if (occurrences === 0 || occurrences > bestCount) {
        j = nextJ;
        continue;
      }

      // Chaque occurrence de la ligne dans la base, étendue vers le haut et vers le bas.
      let i = this.#first[id];
      while (i !== -1) {
        const following = next[i];
        let s = i;
        let t = j;
        let e = i + 1;
        let f = j + 1;
        let rarest = occurrences;
        while (s > baseStart && t > afterStart && base[s - 1] === after[t - 1]) {
          s--;
          t--;
          if (rarest > 1) rarest = Math.min(rarest, count[base[s]]);
        }
        while (e < baseEnd && f < afterEnd && base[e] === after[f]) {
          if (rarest > 1) rarest = Math.min(rarest, count[base[e]]);
          e++;
          f++;
        }
        if (f > nextJ) nextJ = f;
        this.work += e - s;
        if (e - s > best.length || rarest < bestCount) {
          best.baseStart = s;
          best.afterStart = t;
          best.length = e - s;
          bestCount = rarest;
        }
        // Les occurrences comprises dans la suite qu'on vient d'étendre n'apporteraient rien de plus.
        i = following;
        while (i !== -1 && i < e) i = next[i];
      }
      j = nextJ;
    }

    if (hasCommon && bestCount > MAX_CHAIN_LENGTH) return TOO_FREQUENT;
    return best;
  }
}
