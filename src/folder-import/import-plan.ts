// La lecture des noms d'un dossier de sources numérotées, au format de NetDiff (ADR-0007) : chaque
// sous-dossier direct est une source, qui lui donne son nom, et ses fichiers `<n>-avant.<ext>` et
// `<n>-apres.<ext>` sont les états de sa chaîne, rangés par leur numéro. Les autres fichiers sont ignorés et
// comptés ; un sous-dossier sans état, ou de même nom qu'un autre à la casse près, est écarté et nommé ; un
// dossier qui ne donne aucune source est refusé. Un module pur : il ne reçoit que les chemins relatifs des
// fichiers, sans le nom du dossier déposé, ne lit aucun texte et ne dépend d'aucun navigateur.

/** Un côté d'un change set du plan : le fichier de son état, ou un état vide. */
export type PlannedState = PlannedFile | EmptyState;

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

/** Ce que le dossier donne à importer. */
export interface ImportPlan {
  readonly sources: readonly PlannedSource[];
  /**
   * Le nombre de fichiers hors format, que l'import ignore : un autre nom qu'un état, un fichier dans un
   * dossier plus profond, ou à la racine du dossier.
   */
  readonly ignored: number;
  /** Les sous-dossiers qui ne donnent pas de source, dans l'ordre alphabétique. */
  readonly discarded: readonly DiscardedFolder[];
  /**
   * Le message du refus d'un dossier qui ne donne aucune source, avec la disposition attendue ; null si le
   * dossier s'importe. Un refus ne touche pas à la session.
   */
  readonly refusal: string | null;
}

/** Un sous-dossier écarté, sous son nom tel qu'il est écrit dans le dossier, et pourquoi. */
export interface DiscardedFolder {
  readonly folder: string;
  /**
   * `no-state` : il ne contient aucun état. `same-name` : son nom ne diffère que par la casse de celui d'un
   * sous-dossier qui le précède dans l'ordre alphabétique, et qui donne la source.
   */
  readonly reason: 'no-state' | 'same-name';
}

/** Un état lu dans un nom de fichier : son numéro et son côté. */
interface NumberedState extends PlannedFile {
  readonly number: number;
  readonly side: 'before' | 'after';
}

const STATE_NAME = /^(\d+)-(avant|apres)\.[^.]+$/i;

/** Le refus d'un dossier sans source : par exemple celui qui contient le dossier des sources, déposé par erreur. */
const REFUSAL = "Aucune source dans ce dossier : il n'est pas importé. NetDiff attend un sous-dossier par source, avec ses états 1-avant.ext, 2-apres.ext…";

/** Le plan d'import d'un dossier, d'après les chemins relatifs de ses fichiers. */
export function planImport(paths: readonly string[]): ImportPlan {
  // Chaque sous-dossier direct, avec ses états : aucun s'il ne contient que des fichiers hors format.
  const folders = new Map<string, NumberedState[]>();
  let ignored = 0;
  for (const path of paths) {
    const [folder = '', name, ...deeper] = path.split('/');
    if (name === undefined) {
      ignored++;
      continue;
    }
    const states = folders.get(folder) ?? [];
    folders.set(folder, states);
    const match = deeper.length === 0 ? STATE_NAME.exec(name) : null;
    if (!match) {
      ignored++;
      continue;
    }
    states.push({ kind: 'file', path, name, number: Number(match[1]), side: match[2]!.toLowerCase() === 'avant' ? 'before' : 'after' });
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
    else if (sources.at(-1)?.name === name) discarded.push({ folder, reason: 'same-name' });
    else sources.push({ name, changeSets: pairs(states) });
  }
  return { sources, ignored, discarded, refusal: sources.length === 0 ? REFUSAL : null };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const EMPTY: EmptyState = { kind: 'empty' };

/**
 * La chaîne d'une source : chaque Avant suivi de l'Après du numéro suivant forme un change set. Un Après
 * seul est un change set à Avant vide (une source créée), un Avant seul un change set à Après vide (une
 * source supprimée).
 */
function pairs(states: readonly NumberedState[]): PlannedChangeSet[] {
  // Deux états de même numéro (`2-avant.cbl` et `2-apres.cbl`) se rangent par leur chemin : le plan ne
  // dépend pas de l'ordre où le navigateur énumère les fichiers.
  const ordered = states.toSorted((a, b) => a.number - b.number || compare(a.path, b.path));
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

function planned({ path, name }: NumberedState): PlannedFile {
  return { kind: 'file', path, name };
}
