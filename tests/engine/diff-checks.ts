// Vérifications indépendantes de l'algorithme : ce qu'est un diff valide, et la plus petite taille
// possible d'un diff, calculée par programmation dynamique.

import { expect } from 'vitest';
import type { Difference } from '../../src/engine/index.ts';

/**
 * Vérifie que les différences décrivent un diff valide de `base` vers `after` : dans l'ordre, sans
 * chevauchement, et chaque ligne hors des différences égale sa vis-à-vis. Renvoie le nombre de lignes
 * changées (supprimées et ajoutées). Les lignes comparées doivent être leurs propres clés : colonnes
 * 1-6 à blanc, rien au-delà de la colonne 72, aucun espace de fin.
 */
export function expectValidDiff(base: readonly string[], after: readonly string[], differences: readonly Difference[]): number {
  let i = 0;
  let j = 0;
  let changed = 0;
  const expectContext = (baseStop: number, afterStop: number) => {
    expect(baseStop - i, 'autant de lignes de contexte des deux côtés').toBe(afterStop - j);
    for (; i < baseStop; i++, j++) {
      if (base[i] !== after[j]) expect.fail(`ligne de contexte ${i + 1} ≠ ligne ${j + 1} de l'Après`);
    }
  };
  for (const difference of differences) {
    expect(difference.base.start).toBeGreaterThanOrEqual(i);
    expect(difference.after.start).toBeGreaterThanOrEqual(j);
    expectContext(difference.base.start, difference.after.start);
    const removed = difference.base.end - difference.base.start;
    const added = difference.after.end - difference.after.start;
    expect(removed + added).toBeGreaterThan(0);
    expect(difference.kind).toBe(removed === 0 ? 'addition' : added === 0 ? 'deletion' : 'modification');
    changed += removed + added;
    i = difference.base.end;
    j = difference.after.end;
  }
  expectContext(base.length, after.length);
  expect(j).toBe(after.length);
  return changed;
}

/** Le plus petit nombre de lignes à supprimer et à ajouter pour passer de `a` à `b`. */
export function minimalChangeCount(a: readonly string[], b: readonly string[]): number {
  let previous = new Int32Array(b.length + 1);
  let current = new Int32Array(b.length + 1);
  for (let x = 1; x <= a.length; x++) {
    for (let y = 1; y <= b.length; y++) {
      current[y] = a[x - 1] === b[y - 1] ? previous[y - 1] + 1 : Math.max(previous[y], current[y - 1]);
    }
    [previous, current] = [current, previous];
  }
  return a.length + b.length - 2 * previous[b.length];
}
