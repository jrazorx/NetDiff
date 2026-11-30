// Module « moteur du diff net » : TypeScript pur, sans DOM, exécuté dans le Worker.
// C'est le point de test 1 de la spec : on l'appelle directement sous Node avec Vitest.

import type { SourceTokens } from '../cobol-lexer';

/**
 * Un change set, connu par ses états complets Avant et Après, tels que les montre le comparateur RDz.
 * Un texte absent n'est pas encore collé ; une chaîne vide est un texte vide (un Avant 1 vide est
 * accepté : la source est créée par le Work Item).
 */
export interface ChangeSet {
  readonly before?: string | undefined;
  readonly after?: string | undefined;
}

/**
 * La chaîne d'une source : ses change sets, dans l'ordre chronologique. Elle peut être incomplète : le
 * diff net s'arrête alors au dernier change set complet qui précède le premier texte manquant.
 */
export interface Chain {
  readonly changeSets: readonly ChangeSet[];
}

/**
 * Les options de comparaison, les deux toggles de la barre d'outils : elles valent pour tout le calcul
 * (ADR-0003), et n'agissent que hors des littéraux. Toutes deux désactivées par défaut.
 */
export interface ComparisonOptions {
  /**
   * « Ignorer les espaces » : les espaces hors des littéraux n'entrent pas dans la clé de comparaison. Une
   * tabulation ou un espace insécable reste une différence (on ne normalise pas en silence).
   */
  readonly ignoreWhitespace: boolean;
  /** « Ignorer la casse » : la casse hors des littéraux n'entre pas dans la clé de comparaison. */
  readonly ignoreCase: boolean;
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
  /**
   * Les lignes de l'Après du dernier change set (du dernier change set complet si la chaîne est
   * incomplète), telles que collées, sans fin de ligne.
   */
  readonly after: readonly string[];
  /**
   * Les différences du diff ligne à ligne (histogram, compaction), calculé sur la clé de comparaison de
   * chaque ligne : ses colonnes 7 à 72, sans blancs de fin, puis selon les toggles, hors des littéraux,
   * sans espaces ou en minuscules. Hors des différences, les lignes se correspondent une à une.
   */
  readonly differences: readonly Difference[];
  /**
   * Les écarts tiers de la chaîne : celui d'indice i suit le change set i + 1. Un écart dont l'Après ou
   * l'Avant suivant n'est pas encore collé vaut null.
   */
  readonly thirdPartyGaps: readonly (ThirdPartyGap | null)[];
  /**
   * Les chevauchements, dans l'ordre du document : les endroits du diff net où le Work Item et un écart
   * tiers ont touché les mêmes lignes. Leur nombre est celui de la source.
   */
  readonly overlaps: readonly Overlap[];
  /** Les alertes sur la chaîne, dans l'ordre de la chaîne. */
  readonly alerts: readonly Alert[];
  /** La note de chaîne incomplète, null si la chaîne est complète. */
  readonly incomplete: IncompleteChain | null;
  /**
   * Les jetons de coloration de chaque ligne affichée, des deux côtés (analyseur lexical COBOL). Chaque côté
   * est analysé sur son propre texte : ses lignes `D` sont du code seulement s'il a la clause `WITH DEBUGGING MODE`.
   */
  readonly tokens: { readonly reconstructedBase: SourceTokens; readonly after: SourceTokens };
  /**
   * Les paires de lignes de chaque différence, par rang (ADR-0005) : dans une modification, les lignes qui se
   * correspondent d'un côté à l'autre, dans l'ordre, avec les mots qui changent de l'une à l'autre. Aucune
   * paire pour un ajout ou une suppression. Une modification sans paire est montrée entière, sans surlignage.
   * L'appariement ne coupe jamais une différence : il ne change que sa présentation.
   */
  readonly pairs: readonly (readonly LinePair[])[];
  /**
   * Le nom détecté de chaque texte collé, par change set, dans l'ordre de la chaîne entière (partie
   * incomplète comprise). C'est sur eux que la page tire le nom de la source et l'avertissement d'un texte
   * qui porte un autre nom.
   */
  readonly names: readonly DetectedNames[];
}

/**
 * Le nom détecté de l'Avant et de l'Après d'un change set, en sautant les commentaires : le nom qui suit
 * `PROGRAM-ID.` pour un programme ; pour une copy, celui de sa première entrée de données (niveau 01 à 49
 * ou 77), sur 7 caractères, dont les premiers valent `?` quand le programme appelant les fournit (marqueurs
 * `:XXXXXX:`). En majuscules. null pour un texte sans nom détecté, ou pas encore collé.
 */
export interface DetectedNames {
  readonly before: string | null;
  readonly after: string | null;
}

/** Deux lignes qui se correspondent dans une modification, et les mots qui changent de l'une à l'autre. */
export interface LinePair {
  /** La ligne de la base reconstituée, en indice à partir de 0. */
  readonly base: number;
  /** La ligne de l'Après qui lui correspond. */
  readonly after: number;
  /** Les mots retirés de la ligne de la base, dans l'ordre. */
  readonly removed: readonly ChangedWords[];
  /** Les mots ajoutés dans la ligne de l'Après, dans l'ordre. */
  readonly added: readonly ChangedWords[];
}

/**
 * Des mots changés, consécutifs dans leur ligne : ses caractères `start` (inclus) à `end` (exclu), en indices
 * de la chaîne JavaScript, comme les jetons de l'analyseur lexical. Un mot COBOL n'y est jamais coupé.
 * Les mots retirés et les mots ajoutés d'un même groupe se remplacent l'un l'autre : ils sont entre les
 * deux mêmes mots communs de la paire.
 */
export interface ChangedWords {
  readonly start: number;
  readonly end: number;
  readonly group: number;
}

/** Une chaîne incomplète : un change set auquel il manque un texte, le plus souvent son Après. */
export interface IncompleteChain {
  /** Le premier change set incomplet, à partir de 1. */
  readonly changeSet: number;
  /** Le change set dont l'Après termine le diff net, 0 s'il n'y a pas encore de diff net. */
  readonly lastCompleteChangeSet: number;
  /** « Change set 3 incomplet : ce diff net s'arrête à l'Après 2 ». */
  readonly message: string;
}

/** Un écart tiers : les modifications apparues entre l'Après d'un change set et l'Avant du suivant. */
export interface ThirdPartyGap {
  /** Le change set dont l'Après ouvre l'écart, à partir de 1 ; l'écart va jusqu'à l'Avant du change set suivant. */
  readonly afterChangeSet: number;
  /** Les lignes ajoutées et supprimées par l'écart, d'après son diff. */
  readonly added: number;
  readonly removed: number;
  /** Vrai si l'écart est vide : les deux change sets sont connectés. */
  readonly connected: boolean;
  /** Le résumé de l'écart pour son badge : « +12 / −3 », ou « connectés » s'il est vide. */
  readonly summary: string;
  /**
   * Le diff de l'écart, en lignes de l'Après du change set (côté `base`) et de l'Avant du suivant (côté
   * `after`), ces textes étant découpés par `splitLines`.
   */
  readonly differences: readonly Difference[];
}

/**
 * La nature d'un chevauchement, qui donne la lettre de son marqueur : écrasement probable (`É`),
 * réintroduction (`R`), chevauchement ambigu (`?`) ou autre chevauchement (`!`).
 */
export type OverlapNature = 'probable-overwrite' | 'reintroduction' | 'ambiguous' | 'other';

/**
 * Un chevauchement : un endroit du diff net où le Work Item et un écart tiers ont touché les mêmes
 * lignes. Ce qui s'y est passé le long de la chaîne y est regroupé, en une ou plusieurs modifications.
 */
export interface Overlap {
  /** La nature la plus forte de ses modifications : ambigu, puis écrasement probable, puis réintroduction. */
  readonly nature: OverlapNature;
  readonly place: OverlapPlace;
  /** La différence où il se trouve, par rang, ou null pour une ligne de contexte ou un bandeau. */
  readonly difference: number | null;
  /** Ce qui s'est passé à cet endroit, dans l'ordre de la chaîne. */
  readonly events: readonly OverlapEvent[];
}

export type OverlapPlace = OverlapOnLines | OverlapBanner;

/**
 * Des lignes affichées d'un côté du diff net : `base` pour la base reconstituée (lignes de contexte
 * comprises), `after` pour les lignes de l'Après qui sont dans une différence. Le marqueur se pose sur
 * la première.
 */
export interface OverlapOnLines {
  readonly kind: 'lines';
  readonly side: 'base' | 'after';
  readonly lines: LineRange;
}

/**
 * Un bandeau, pour des lignes absentes de la base comme de l'Après, le plus souvent des lignes du Work
 * Item supprimées par un tiers. Il se place entre deux rangées du diff net, jamais dans une différence :
 * juste avant la ligne `base` de la base reconstituée et la ligne `after` de l'Après (indices à partir de 0,
 * qui valent la longueur de chaque côté en fin de document).
 */
export interface OverlapBanner {
  readonly kind: 'banner';
  readonly base: number;
  readonly after: number;
  /** Les lignes du bandeau, telles que collées. */
  readonly lines: readonly string[];
}

/**
 * Les cas de chevauchement : un tiers modifie une ligne apportée par le Work Item, un tiers en supprime
 * une, le Work Item modifie ou supprime une ligne apportée par un tiers. Et la réintroduction : le Work
 * Item rajoute une ligne que l'écart tiers précédent venait de supprimer au même endroit.
 */
export type OverlapEventKind =
  | 'third-party-modification'
  | 'third-party-deletion'
  | 'work-item-modification'
  | 'work-item-deletion'
  | 'reintroduction';

/** Une modification d'une transition de la chaîne (un change set, ou un écart tiers) qui fait chevauchement. */
export interface OverlapEvent {
  readonly kind: OverlapEventKind;
  readonly nature: OverlapNature;
  /** Le change set du Work Item, à partir de 1 ; pour un écart tiers, le change set qui le précède. */
  readonly changeSet: number;
  /**
   * Les lignes de l'autre que la modification touche, telles que collées : celles du Work Item pour un
   * tiers, celles d'un tiers pour le Work Item ; pour une réintroduction, les lignes rajoutées.
   */
  readonly lines: readonly string[];
  /** Les lignes que la même modification écrit à leur place, telles que collées. */
  readonly replacement: readonly string[];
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
 * `computeNetDiff` : le diff net d'une source, c'est-à-dire la base reconstituée, l'Après du dernier
 * change set et le diff ligne à ligne de l'une vers l'autre, avec les écarts tiers, les alertes et la
 * note de chaîne incomplète, selon les options de comparaison (toggles désactivés si elles sont absentes).
 * `splitLines` : le découpage d'un texte collé en lignes, auquel renvoient les plages de lignes du résultat.
 */
export { computeNetDiff, splitLines } from './chain';
