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
  /** D'où viennent ses deux textes, pour les contrôles de saisie : collés si rien ne le dit. */
  readonly origins?: { readonly before?: StateOrigin | undefined; readonly after?: StateOrigin | undefined } | undefined;
}

/**
 * D'où vient le texte d'un état, pour les contrôles de saisie, qui ne disent pas la même chose selon elle :
 * - `pasted` : collé par le relecteur, ou déposé dans une zone ; il a pu l'être au mauvais endroit ;
 * - `imported` : lu d'un dossier importé (ADR-0007), dont les noms de fichiers donnent la place dans la chaîne ;
 * - `empty` : un état vide voulu, comme l'Avant 1 d'une source créée par le Work Item, que rien n'a mis de travers.
 * Une alerte prend sa variante d'import quand aucun des états qu'elle concerne n'est collé : un état importé
 * puis remplacé par un collage rend aux alertes qui le concernent leur texte d'un texte collé.
 */
export type StateOrigin = 'pasted' | 'imported' | 'empty';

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

/**
 * Un côté du diff net : la base reconstituée (`base`), ou l'Après du dernier change set (`after`). Ce que le
 * diff net tient pour chacun est rangé sous `reconstructedBase` et `after` : `ofSide` le lit par son côté.
 */
export type SideKind = 'base' | 'after';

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
  /**
   * Les alertes sur la chaîne, toutes non bloquantes : les alertes de saisie, sur toute la chaîne (partie
   * incomplète comprise), et l'alerte de code déplacé. Dans l'ordre de la chaîne, celui de leur premier état.
   */
  readonly alerts: readonly Alert[];
  /**
   * Les notes sur la chaîne : ce qu'il faut savoir d'elle sans que ce soit une erreur probable, donc sans point
   * orange. Dans l'ordre de la chaîne.
   */
  readonly notes: readonly IdenticalChangeSetNote[];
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
   * L'appariement ne coupe jamais une différence : il ne change que sa présentation. Comme la clé de comparaison,
   * l'appariement et les mots changés lisent les lignes `D` comme du code des deux côtés, même quand la clause
   * `WITH DEBUGGING MODE` n'est que d'un côté ; les jetons de coloration, eux, suivent la clause de chaque côté.
   */
  readonly pairs: readonly (readonly LinePair[])[];
  /**
   * L'outline de chaque côté (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses paragraphes,
   * dans l'ordre du texte, lus dans les jetons de ce côté.
   */
  readonly outlines: { readonly reconstructedBase: Outline; readonly after: Outline };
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

/**
 * L'outline d'un côté du diff net : ses nœuds dans l'ordre du texte, chacun après son parent. Une liste plate
 * d'objets simples, qui passe du Worker à la page par clonage structuré : ce qu'on en lit passe par des fonctions.
 * Des objets, et non les tableaux typés que recommande docs/research/stack-technique.md (§3.3) pour les échanges
 * avec le Worker : quelques milliers de nœuds, dont le calcul et le clonage tiennent dans le budget du diff net
 * (mesuré sur 50 000 lignes par tests/e2e/outline-performance.spec.ts).
 */
export type Outline = readonly OutlineNode[];

/**
 * Le genre d'un nœud de l'outline : une division ; les DECLARATIVES, nœud de la PROCEDURE DIVISION qui contient
 * leurs sections ; une section, de n'importe quelle division ; un paragraphe de la PROCEDURE DIVISION, ou d'une
 * copy sans division.
 */
export type OutlineNodeKind = 'division' | 'declaratives' | 'section' | 'paragraph';

/**
 * Un nœud de l'outline. Il s'étend de son en-tête jusqu'à l'en-tête suivant de même niveau ou de niveau
 * supérieur, ou jusqu'à la fin de la source : les commentaires placés au-dessus de cet en-tête lui appartiennent
 * (glossaire, Paragraphe). Les DECLARATIVES, elles, finissent avec leur ligne `END DECLARATIVES`.
 */
export interface OutlineNode {
  readonly kind: OutlineNodeKind;
  /**
   * Le libellé, écrit comme dans la source (casse et blancs compris), jusqu'au mot `DIVISION` ou `SECTION`, sans
   * le point : `PROCEDURE DIVISION` même suivi de `USING`, `WORKING-STORAGE SECTION`, `2000-TRAITER`.
   */
  readonly label: string;
  /** La ligne de son en-tête, en indice à partir de 0. */
  readonly line: number;
  /** La fin de sa portée, exclue : la ligne de l'en-tête qui le ferme, ou le nombre de lignes du côté. */
  readonly end: number;
  /** Son parent, par son rang dans l'outline, ou null au premier niveau. */
  readonly parent: number | null;
  /** Son repère du diff net, ou null : aucune ligne de sa portée n'est touchée de ce côté. */
  readonly mark: OutlineMark | null;
  /** Vrai s'il contient un chevauchement, bandeaux compris : à sa place de ce côté, ou dans un descendant. */
  readonly overlap: boolean;
}

/**
 * Le repère du diff net d'un nœud de l'outline (ADR-0008). Un nœud est reconnu d'un côté à l'autre par son
 * genre, son libellé en majuscules, le chemin de ses parents et son rang parmi les homonymes du même parent,
 * comme dans le comparateur d'Eclipse :
 * - `added` (ajouté) : il n'existe que dans l'Après ;
 * - `deleted` (supprimé) : il n'existe que dans la base reconstituée ;
 * - `modified` (modifié) : il existe des deux côtés, et le diff net touche sa portée de ce côté.
 * Un paragraphe renommé est donc supprimé sous son ancien nom et ajouté sous le nouveau. Chaque parent d'un
 * nœud marqué est modifié, sauf s'il est lui-même ajouté ou supprimé.
 */
export type OutlineMark = 'added' | 'deleted' | 'modified';

/** Les différences et les chevauchements du diff net : ce d'où se tirent leurs places d'un côté, et les repères de l'outline. */
export type DifferencesAndOverlaps = Pick<NetDiff, 'differences' | 'overlaps'>;

/** Une différence ou un chevauchement du diff net, par rang : ce dont `placeOn` donne la place d'un côté. */
export type NetDiffTarget =
  | { readonly difference: number; readonly overlap?: undefined }
  | { readonly overlap: number; readonly difference?: undefined };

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
 * Ce que l'écran montre d'un écart tiers quand le relecteur ouvre son diff : les lignes de l'Après du change
 * set qui l'ouvre (côté `base`) et de l'Avant du suivant (côté `after`), telles que collées, sans fin de
 * ligne, avec leurs jetons de coloration, chaque côté analysé sur son propre texte. Les plages de lignes de
 * `ThirdPartyGap.differences` y renvoient.
 */
export interface ThirdPartyGapLines {
  readonly base: readonly string[];
  readonly after: readonly string[];
  readonly tokens: { readonly base: SourceTokens; readonly after: SourceTokens };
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
  readonly side: SideKind;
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

/** Un état de la chaîne : l'Avant ou l'Après d'un change set, numéroté à partir de 1. */
export interface ChainState {
  readonly changeSet: number;
  readonly side: 'before' | 'after';
}

/** Une alerte non bloquante sur la chaîne d'une source : l'alerte de code déplacé, ou une alerte de saisie. */
export type Alert = MovedWorkItemCodeAlert | InputAlert;

/** Une alerte de saisie : une erreur de saisie probable, signalée sans jamais bloquer le calcul. */
export type InputAlert =
  | InvertedPairAlert
  | ChangeSetsOutOfOrderAlert
  | EmptyChangeSetAlert
  | LowResemblanceAlert
  | ShiftedCopyAlert
  | BeyondColumn72Alert
  | UnexpectedCharactersAlert;

/**
 * Un Avant qui ressemble trop peu à l'Après précédent : collé dans la mauvaise source, ou un change set
 * oublié ? La page ne la montre pas quand l'un des deux textes porte déjà un autre nom que la source.
 */
export interface LowResemblanceAlert {
  readonly kind: 'low-resemblance';
  /** Le change set de l'Avant en cause, à partir de 2. */
  readonly changeSet: number;
  /** La part des lignes des deux textes qui se correspondent dans leur diff, de 0 à 1. */
  readonly resemblance: number;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/**
 * Un texte collé dont les commentaires ont surtout leur `*` en colonne 1 au lieu de 7 : une copie commencée
 * en colonne 7, dont toutes les colonnes comparées sont décalées.
 */
export interface ShiftedCopyAlert {
  readonly kind: 'shifted-copy';
  readonly state: ChainState;
  /** Les commentaires décalés. */
  readonly comments: TextLines;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/** Des lignes d'un texte collé : leur nombre, et la première, numérotée à partir de 1 (0 s'il n'y en a pas). */
export interface TextLines {
  readonly lines: number;
  readonly firstLine: number;
}

/**
 * Un texte collé qui contient des tabulations ou des espaces insécables (U+00A0) : une copie qui n'est pas
 * celle du comparateur RDz. Ils restent des différences : on ne les normalise pas en silence.
 */
export interface UnexpectedCharactersAlert {
  readonly kind: 'unexpected-characters';
  readonly state: ChainState;
  readonly tabs: TextLines;
  readonly nonBreakingSpaces: TextLines;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/** Un texte collé dont des lignes ont du texte au-delà de la colonne 72, que la comparaison ignore. */
export interface BeyondColumn72Alert {
  readonly kind: 'beyond-column-72';
  /** L'état dont le texte est en cause. */
  readonly state: ChainState;
  /** Le nombre de ces lignes, et la première, numérotée à partir de 1. */
  readonly lines: number;
  readonly firstLine: number;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/**
 * Un change set dont l'Avant et l'Après semblent collés à l'envers : les échanger rendrait les écarts tiers
 * voisins beaucoup plus petits. Ou un change set qui défait un écart tiers. La page propose « Échanger
 * Avant et Après ».
 */
export interface InvertedPairAlert {
  readonly kind: 'inverted-pair';
  readonly changeSet: number;
  /** La taille des écarts tiers voisins (lignes ajoutées et supprimées), telle quelle et après l'échange. */
  readonly gapLines: number;
  readonly swappedGapLines: number;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/**
 * Deux change sets consécutifs qui semblent collés dans le désordre : les échanger rendrait les écarts
 * tiers voisins beaucoup plus petits. La page propose « Échanger les change sets i et j ».
 */
export interface ChangeSetsOutOfOrderAlert {
  readonly kind: 'change-sets-out-of-order';
  readonly changeSets: readonly [number, number];
  readonly gapLines: number;
  readonly swappedGapLines: number;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/**
 * Une note sur la chaîne, qui n'est pas une alerte : un change set importé dont l'Avant et l'Après ont les
 * mêmes clés de comparaison, un changement de propriété ou une source seulement déplacée. Il reste dans la
 * chaîne, et ne change rien au diff net. Collé, il ferait l'alerte de change set vide.
 */
export interface IdenticalChangeSetNote {
  readonly kind: 'identical-change-set';
  readonly changeSet: number;
  readonly states: readonly ChainState[];
  readonly message: string;
}

/** Un change set dont l'Avant et l'Après ont les mêmes clés de comparaison : le même texte collé deux fois ? */
export interface EmptyChangeSetAlert {
  readonly kind: 'empty-change-set';
  readonly changeSet: number;
  /** Les états qu'elle concerne : le point orange de la frise. */
  readonly states: readonly ChainState[];
  readonly message: string;
}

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
  /** L'Avant qui suit l'écart tiers, où le code apparaît déplacé : le point orange de la frise. */
  readonly states: readonly ChainState[];
  readonly message: string;
}

/**
 * `computeNetDiff` : le diff net d'une source, c'est-à-dire la base reconstituée, l'Après du dernier
 * change set et le diff ligne à ligne de l'une vers l'autre, avec les écarts tiers, les alertes et la
 * note de chaîne incomplète, selon les options de comparaison (toggles désactivés si elles sont absentes).
 * `thirdPartyGapLines` : les lignes et les jetons de coloration du diff d'un écart tiers, de l'Après d'un change
 * set vers l'Avant du suivant. Calculés à la demande, quand le relecteur ouvre ce diff, et non avec le diff net :
 * colorer à chaque calcul les deux textes de chaque écart tiers coûterait presque autant que le diff net lui-même.
 * `splitLines` : le découpage d'un texte collé en lignes, auquel renvoient les plages de lignes du résultat.
 * `sideName` : le nom d'un côté d'un change set dans les textes, « Avant » ou « Après », comme dans les alertes.
 * `originOf`, `stateOrigins` : l'origine du texte d'un côté d'un change set, ou de chaque état d'une chaîne,
 * collé si rien ne la dit.
 */
export { computeNetDiff, thirdPartyGapLines } from './chain';
export { originOf, sideName, splitLines, stateOrigins } from './chain-states';
/**
 * Les lectures de l'outline, pour la page et pour les tests : des fonctions sur les objets simples du diff net,
 * qui passent du Worker à la page sans leurs méthodes.
 * `deepestNode` : le nœud le plus profond qui contient une ligne d'un côté, ou aucun (avant le premier en-tête).
 * `placeOn` : la place d'une différence ou d'un chevauchement d'un côté, la ligne de ce côté où l'outline le situe.
 */
export { deepestNode } from './outline';
export { placeOn } from './place';
/**
 * `ofSide` : ce que le diff net tient pour un côté (ses lignes, ses jetons, son outline), lu par le nom du côté.
 * `otherSide` : l'autre côté.
 */
export { ofSide, otherSide } from './sides';
/**
 * `firstIndex` : le rang du premier élément d'un tableau trié qui vérifie un test, par dichotomie ; les lignes du
 * diff net, et ce qui s'y place (différences, nœuds de l'outline, éléments affichés), sont dans l'ordre du texte.
 */
export { firstIndex } from './sorted';
/** `SideText` : un côté du diff net, ses lignes et leurs jetons de l'analyseur lexical. */
export type { SideText } from './line-pairs';
