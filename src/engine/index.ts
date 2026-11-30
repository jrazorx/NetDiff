// Module « moteur du diff net » : TypeScript pur, sans DOM, exécuté dans le Worker.
// C'est le point de test 1 de la spec : on l'appelle directement sous Node avec Vitest.

import { diffLines } from './line-diff';

/** Un change set, connu par ses états complets Avant et Après, tels que les montre le comparateur RDz. */
export interface ChangeSet {
  readonly before: string;
  readonly after: string;
}

/** La chaîne d'une source : ses change sets, dans l'ordre chronologique. */
export interface Chain {
  readonly changeSets: readonly ChangeSet[];
}

/** Une plage de lignes, en indices à partir de 0, fin exclue : `{ start: 3, end: 5 }` désigne les lignes 4 et 5. */
export interface LineRange {
  readonly start: number;
  readonly end: number;
}

export type DifferenceKind = 'addition' | 'deletion' | 'modification';

/** Un bloc du diff net : des lignes consécutives de la base reconstituée remplacées par des lignes consécutives de l'Après. */
export interface Difference {
  readonly kind: DifferenceKind;
  readonly base: LineRange;
  readonly after: LineRange;
}

export interface NetDiff {
  /**
   * Les lignes de la base reconstituée, telles que collées (colonnes 1-6 et 73-80 comprises), sans fin
   * de ligne : la ligne d'indice i est la ligne i + 1 du texte, son vrai numéro.
   */
  readonly reconstructedBase: readonly string[];
  /** Les lignes de l'Après du dernier change set, telles que collées, sans fin de ligne. */
  readonly after: readonly string[];
  /**
   * Les différences du diff ligne à ligne (histogram, compaction), calculé sur la clé de chaque ligne :
   * ses colonnes 7 à 72, sans blancs de fin. Hors des différences, les lignes se correspondent une à une.
   */
  readonly differences: readonly Difference[];
}

/**
 * Le diff net d'une source. Pour l'instant, seul le premier change set de la chaîne compte :
 * la base reconstituée est son Avant, comparé à son Après. L'attribution des lignes sur toute
 * la chaîne (ADR-0003) viendra s'insérer ici, sans changer cette interface.
 */
export function computeNetDiff(chain: Chain): NetDiff {
  const changeSet = chain.changeSets[0];
  if (!changeSet) return { reconstructedBase: [], after: [], differences: [] };
  const reconstructedBase = splitLines(changeSet.before);
  const after = splitLines(changeSet.after);
  return { reconstructedBase, after, differences: diffLines(reconstructedBase, after) };
}

function splitLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
