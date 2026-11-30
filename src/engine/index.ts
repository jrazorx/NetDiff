// Module « moteur du diff net » : TypeScript pur, sans DOM, exécuté dans le Worker.
// C'est le point de test 1 de la spec : on l'appelle directement sous Node avec Vitest.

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
  /** Les alertes sur la chaîne, dans l'ordre de la chaîne. */
  readonly alerts: readonly Alert[];
}

/** Une alerte non bloquante sur la chaîne d'une source. */
export type Alert = MovedWorkItemCodeAlert;

/**
 * Un écart tiers a supprimé des lignes du Work Item et réinséré à l'identique ailleurs : « code du
 * Work Item déplacé par un tiers ». Les lignes qui n'apparaissent qu'une fois dans la source restent
 * attribuées au Work Item ; les autres deviennent du contexte tiers.
 */
export interface MovedWorkItemCodeAlert {
  readonly kind: 'moved-work-item-code';
  /** L'écart tiers en cause, numéroté comme le change set qui le précède (à partir de 1). */
  readonly gap: number;
  /** Les lignes du Work Item déplacées. */
  readonly lines: number;
  /** Celles qui restent attribuées au Work Item. */
  readonly reattributed: number;
  readonly message: string;
}

/**
 * Le diff net d'une source : la base reconstituée, l'Après du dernier change set, et le diff ligne à
 * ligne de l'une vers l'autre.
 */
export { computeNetDiff } from './chain';
