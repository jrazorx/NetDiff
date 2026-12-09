// La lecture des noms d'un dossier de sources numérotées, au format de NetDiff (ADR-0007) : chaque
// sous-dossier direct est une source, qui lui donne son nom, et ses fichiers `<n>-avant.<ext>` et
// `<n>-apres.<ext>` sont les états de sa chaîne, rangés par leur numéro, de 1 à 999. Les autres fichiers sont
// ignorés et comptés ; un sous-dossier sans état, ou de même nom qu'un autre à la casse près, est écarté et
// nommé ; un dossier qui ne donne aucune source est refusé. Un module pur : il ne reçoit que les chemins
// relatifs des fichiers, sans le nom du dossier déposé, et ses sous-dossiers vides, ne lit aucun texte et ne
// dépend d'aucun navigateur.

/** Un côté d'un change set du plan : le fichier de son état, un état vide, ou un état manquant. */
export type PlannedState = PlannedFile | EmptyState | MissingState;

/** Le fichier d'un état. */
export interface PlannedFile {
  readonly kind: 'file';
  /** Son chemin relatif dans le dossier : `PGMTST1/3-avant.cbl`. */
  readonly path: string;
  /** Le nom de son fichier, que l'état affiche : `3-avant.cbl`. */
  readonly name: string;
}

/** L'Avant 1 vide d'une source créée par le Work Item, ou l'Après vide d'une source supprimée. */
export interface EmptyState {
  readonly kind: 'empty';
}

/** Un état que le dossier n'a pas : un trou dans la numérotation, que le relecteur colle depuis la frise. */
export interface MissingState {
  readonly kind: 'missing';
  /** Le numéro qui manque. */
  readonly number: number;
}

export interface PlannedChangeSet {
  readonly before: PlannedState;
  readonly after: PlannedState;
}

export interface PlannedSource {
  /** Le nom de la source : celui de son sous-dossier, en majuscules. */
  readonly name: string;
  /** Sa chaîne, dans l'ordre des numéros. */
  readonly changeSets: readonly PlannedChangeSet[];
}

/** Un état manquant du dossier, que le résumé de l'import nomme : sa source et son numéro. */
export interface MissingNote {
  readonly source: string;
  readonly number: number;
}

/** Ce que le dossier donne à importer. */
export interface ImportPlan {
  readonly sources: readonly PlannedSource[];
  /**
   * Le nombre de fichiers hors format, que l'import ignore : un autre nom qu'un état (dont un numéro hors de 1
   * à 999), un fichier dans un dossier plus profond, ou à la racine du dossier.
   */
  readonly ignored: number;
  /** Les sous-dossiers qui ne donnent pas de source, dans l'ordre alphabétique. */
  readonly discarded: readonly DiscardedFolder[];
  /**
   * Le message du refus d'un dossier qui ne donne aucune source, avec la disposition attendue ; null si le
   * dossier s'importe. Un refus ne touche pas à la session.
   */
  readonly refusal: string | null;
  /** Les états manquants, source après source dans l'ordre du plan, chacune dans l'ordre de ses numéros. */
  readonly missing: readonly MissingNote[];
}

/** Un sous-dossier écarté, sous son nom tel qu'il est écrit dans le dossier (`folder`), et pourquoi. */
export type DiscardedFolder =
  /** Il ne contient aucun état. */
  | { readonly folder: string; readonly reason: 'no-state' }
  /**
   * Son nom ne diffère que par la casse de celui d'un sous-dossier qui le précède dans l'ordre alphabétique,
   * et qui donne la source `source`.
   */
  | { readonly folder: string; readonly reason: 'same-name'; readonly source: string };

/** Un état de la chaîne d'une source : son numéro et son côté. */
type NumberedState = (PlannedFile | MissingState) & { readonly number: number; readonly side: 'before' | 'after' };

/** Un état lu dans un nom de fichier. */
type FileState = PlannedFile & NumberedState;

const STATE_NAME = /^(\d+)-(avant|apres)\.[^.]+$/i;
/**
 * Le dernier numéro d'un état. Au-delà, une date par exemple (`20261209-avant.cbl`), le nom est hors format :
 * sinon, il creuserait des millions d'états manquants.
 */
const LAST_NUMBER = 999;

/** Le refus d'un dossier sans source : par exemple celui qui contient le dossier des sources, déposé par erreur. */
const REFUSAL = "Aucune source dans ce dossier : il n'est pas importé. NetDiff attend un sous-dossier par source, avec ses états 1-avant.ext, 2-apres.ext…";

/**
 * Le plan d'import d'un dossier, d'après les chemins relatifs de ses fichiers et ses sous-dossiers directs
 * vides (`emptyFolders`), qu'aucun chemin de fichier ne montre.
 */
export function planImport(paths: readonly string[], emptyFolders: readonly string[] = []): ImportPlan {
  // Chaque sous-dossier direct, avec ses états : aucun s'il ne contient que des fichiers hors format, ou rien.
  const folders = new Map<string, FileState[]>(emptyFolders.map((folder) => [folder, []]));
  let ignored = 0;
  for (const path of paths) {
    const [folder = '', name, ...deeper] = path.split('/');
    if (name === undefined) {
      ignored++;
      continue;
    }
    const states = folders.get(folder) ?? [];
    folders.set(folder, states);
    const state = deeper.length === 0 ? stateNamed(name) : null;
    if (!state) {
      ignored++;
      continue;
    }
    states.push({ kind: 'file', path, name, ...state });
  }
  // L'ordre alphabétique des noms en majuscules, caractère par caractère : le même sur tous les postes,
  // quelle que soit la langue du navigateur. Une source a toujours au moins un change set. De deux
  // sous-dossiers de même nom à la casse près, le premier donne la source : ils se suivent dans cet ordre.
  const sources: PlannedSource[] = [];
  const discarded: DiscardedFolder[] = [];
  const ordered = [...folders]
    .map(([folder, states]) => ({ folder, name: folder.toUpperCase(), states }))
    .toSorted((a, b) => compare(a.name, b.name) || compare(a.folder, b.folder));
  for (const { folder, name, states } of ordered) {
    if (states.length === 0) discarded.push({ folder, reason: 'no-state' });
    else if (sources.at(-1)?.name === name) discarded.push({ folder, reason: 'same-name', source: name });
    else sources.push({ name, changeSets: pairs(states) });
  }
  return { sources, missing: missingStates(sources), ignored, discarded, refusal: sources.length === 0 ? REFUSAL : null };
}

/** Le numéro et le côté de l'état qu'un nom de fichier désigne, ou null pour un nom hors format. */
function stateNamed(name: string): Pick<NumberedState, 'number' | 'side'> | null {
  const match = STATE_NAME.exec(name);
  // Le numéro se lit comme un nombre : `007-avant` est l'état 7.
  const number = Number(match?.[1]);
  if (!match || number < 1 || number > LAST_NUMBER) return null;
  return { number, side: match[2]!.toLowerCase() === 'avant' ? 'before' : 'after' };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const EMPTY: EmptyState = { kind: 'empty' };

/**
 * La chaîne d'une source : chaque Avant suivi de l'Après du numéro suivant forme un change set. Un Après
 * seul est un change set à Avant vide (une source créée), un Avant seul un change set à Après vide (une
 * source supprimée). Un état manquant prend sa place dans la chaîne comme si son fichier était là.
 */
function pairs(states: readonly FileState[]): PlannedChangeSet[] {
  // Deux états de même numéro (`2-avant.cbl` et `2-apres.cbl`) se rangent par leur chemin : le plan ne
  // dépend pas de l'ordre où le navigateur énumère les fichiers.
  const ordered = withMissing(states.toSorted((a, b) => a.number - b.number || compare(a.path, b.path)));
  const changeSets: PlannedChangeSet[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const state = ordered[i]!;
    const next = ordered[i + 1];
    if (state.side === 'before' && next?.side === 'after' && next.number === state.number + 1) {
      changeSets.push({ before: planned(state), after: planned(next) });
      i++;
    } else if (state.side === 'after') {
      changeSets.push({ before: EMPTY, after: planned(state) });
    } else {
      changeSets.push({ before: planned(state), after: EMPTY });
    }
  }
  return changeSets;
}

/**
 * Les états rangés d'une source, et à leur place ceux qui manquent : chaque numéro absent, à partir de 1, est
 * un état manquant. Il prend le côté qui suit celui de l'état précédent (un Après après un Avant, un Avant
 * après un Après), et un Avant s'il n'y en a pas.
 */
function withMissing(ordered: readonly FileState[]): NumberedState[] {
  const states: NumberedState[] = [];
  let expected = 1;
  for (const state of ordered) {
    for (; expected < state.number; expected++) {
      states.push({ kind: 'missing', number: expected, side: states.at(-1)?.side === 'before' ? 'after' : 'before' });
    }
    states.push(state);
    expected = Math.max(expected, state.number + 1);
  }
  return states;
}

function planned(state: NumberedState): PlannedFile | MissingState {
  return state.kind === 'file' ? { kind: 'file', path: state.path, name: state.name } : { kind: 'missing', number: state.number };
}

/** Les états d'une source du plan, dans l'ordre de sa chaîne : Avant 1, Après 1, Avant 2… */
export function statesOf({ changeSets }: PlannedSource): PlannedState[] {
  return changeSets.flatMap(({ before, after }) => [before, after]);
}

/** Les états manquants des sources, dans l'ordre de leurs chaînes. */
function missingStates(sources: readonly PlannedSource[]): MissingNote[] {
  return sources.flatMap((source) => statesOf(source).flatMap((state) => (state.kind === 'missing' ? [{ source: source.name, number: state.number }] : [])));
}
